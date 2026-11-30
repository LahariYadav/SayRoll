import { useCallback, useEffect, useRef, useState } from 'react';
import { AssistantPanel } from './components/AssistantPanel';
import { AttendanceGrid } from './components/AttendanceGrid';
import { MarksGrid } from './components/MarksGrid';
import { NotesPanel } from './components/NotesPanel';
import { SavedSheetsModal, type SavedSheetItem } from './components/SavedSheetsModal';
import { TemplateEditor } from './components/TemplateEditor';
import { TopBar } from './components/TopBar';
import { VoiceCommandBar } from './components/VoiceCommandBar';
import { useLiveAssistant } from './hooks/useLiveAssistant';
import { RegisterEngine, type PersistedEngineBlob } from './lib/engine';
import { parseUtterance } from './lib/parser';
import type {
  AssessmentTemplate,
  AttendanceStatus,
  RegisterSnapshot,
  VoiceCommand,
  WorkspaceView,
} from './types/register';

const STORAGE_KEY = 'sayroll-register-state-v2';

function loadInitialEngine(): RegisterEngine {
  const engine = new RegisterEngine();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedEngineBlob>;
      engine.restore(parsed);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  return engine;
}

export default function App() {
  const engineRef = useRef<RegisterEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = loadInitialEngine();
  }

  const [snapshot, setSnapshot] = useState<RegisterSnapshot>(() => engineRef.current!.getModel());
  const [lastDataView, setLastDataView] = useState<'marks' | 'attendance' | 'notes'>('marks');
  const [llmAvailable, setLlmAvailable] = useState(false);
  const [aiMode, setAiMode] = useState(false);
  const [isInterpreting, setIsInterpreting] = useState(false);
  const [savedSheetsOpen, setSavedSheetsOpen] = useState(false);
  const [serverSavedAt, setServerSavedAt] = useState<string | null>(null);
  const storeSyncTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  const persistToServer = useCallback((blob: PersistedEngineBlob) => {
    if (storeSyncTimerRef.current) {
      window.clearTimeout(storeSyncTimerRef.current);
    }
    storeSyncTimerRef.current = window.setTimeout(() => {
      fetch('/api/store', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(blob),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { ok?: boolean; savedAt?: string } | null) => {
          if (data?.ok && data.savedAt) {
            setServerSavedAt(new Date(data.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          }
        })
        .catch(() => {
          // Offline or static preview
        });
    }, 350);
  }, []);

  const syncSnapshot = useCallback(
    (next: RegisterSnapshot) => {
      setSnapshot(next);
      if (next.activeView === 'marks' || next.activeView === 'attendance' || next.activeView === 'notes') {
        setLastDataView(next.activeView);
      }
      try {
        if (engineRef.current) {
          const blob = engineRef.current.persist();
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(blob));
          if (hydratedRef.current) {
            persistToServer(blob);
          }
        }
      } catch {
        // Ignore storage quota or privacy-mode errors
      }
      return next;
    },
    [persistToServer]
  );

  const applyCommandsAndSync = useCallback(
    (commands: VoiceCommand[]): RegisterSnapshot => {
      const wasInAssistant = engineRef.current!.getModel().activeView === 'assistant';
      const next = engineRef.current!.applyCommands(commands);
      // Keep the user in the split Assistant+Grid view if they started there, while updating lastDataView
      if (
        wasInAssistant &&
        (next.activeView === 'marks' || next.activeView === 'attendance' || next.activeView === 'notes')
      ) {
        setLastDataView(next.activeView);
        const stayAssistant = engineRef.current!.setView('assistant');
        return syncSnapshot(stayAssistant);
      }
      return syncSnapshot(next);
    },
    [syncSnapshot]
  );

  const handleCommand = useCallback(
    async (
      rawText: string,
      options?: { silentUnmatched?: boolean; localOnly?: boolean }
    ): Promise<RegisterSnapshot | null> => {
      const engine = engineRef.current!;
      const text = rawText.trim();
      if (!text) return null;

      const currentModel = engine.getModel();
      const localCmds = parseUtterance(text, currentModel.activeClass.students, {
        classes: currentModel.classes,
        templates: currentModel.templates,
        activeTemplate: currentModel.activeTemplate,
      });
      const isOnlyFallbackAnswer =
        localCmds.length === 0 || (localCmds.length === 1 && localCmds[0].type === 'answer');

      if (!isOnlyFallbackAnswer && !currentModel.pendingQuestion) {
        return applyCommandsAndSync(localCmds);
      }

      if (currentModel.pendingQuestion && localCmds.length > 0 && !isOnlyFallbackAnswer) {
        return applyCommandsAndSync(localCmds);
      }

      if (!options?.localOnly && llmAvailable && (aiMode || isOnlyFallbackAnswer)) {
        setIsInterpreting(true);
        try {
          const res = await fetch('/api/interpret', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              transcript: text,
              context: {
                activeClass: currentModel.activeClass.displayName,
                availableClasses: currentModel.classes.map((c) => `${c.code} (${c.subject})`),
                availableTemplates: currentModel.templates.map((t) => t.name),
                activeView: currentModel.activeView,
                activeTemplate: currentModel.activeTemplate.name,
                sections: currentModel.activeTemplate.sections.map((s) => s.label),
                students: currentModel.activeClass.students.map((s) => ({
                  roll: s.roll,
                  name: s.name,
                  team: s.team,
                })),
              },
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            commands?: VoiceCommand[];
          };
          if (data?.ok && Array.isArray(data.commands) && data.commands.length > 0) {
            const actionable = data.commands.filter((c) => c.type !== 'answer');
            if (actionable.length > 0) {
              setIsInterpreting(false);
              return applyCommandsAndSync(actionable);
            }
          }
        } catch {
          // Fall through cleanly to local engine
        } finally {
          setIsInterpreting(false);
        }
      }

      if (options?.silentUnmatched && isOnlyFallbackAnswer) {
        return null;
      }

      const handled = engine.handle(text);
      return syncSnapshot(handled);
    },
    [aiMode, applyCommandsAndSync, llmAvailable, syncSnapshot]
  );

  const live = useLiveAssistant({
    getContextSummary: () => engineRef.current!.getContextSummary(),
    onApplyCommands: applyCommandsAndSync,
    onFallbackUtterance: (utterance) =>
      handleCommand(utterance, { silentUnmatched: true, localOnly: true }),
  });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { llm?: boolean } | null) => {
        if (!cancelled && data && typeof data.llm === 'boolean') {
          setLlmAvailable(data.llm);
          if (data.llm) {
            setAiMode(true);
          }
        }
      })
      .catch(() => {
        // Offline or standalone static mode
      });

    fetch('/api/store')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; blob?: Partial<PersistedEngineBlob> | null } | null) => {
        if (cancelled) return;
        hydratedRef.current = true;
        let hasLocal = false;
        try {
          hasLocal = Boolean(window.localStorage.getItem(STORAGE_KEY));
        } catch {
          hasLocal = false;
        }
        if (data?.ok && data.blob && !hasLocal && engineRef.current) {
          const restored = engineRef.current.restore(data.blob);
          setSnapshot(restored);
        } else if (engineRef.current) {
          persistToServer(engineRef.current.persist());
        }
      })
      .catch(() => {
        hydratedRef.current = true;
      });

    return () => {
      cancelled = true;
      if (storeSyncTimerRef.current) {
        window.clearTimeout(storeSyncTimerRef.current);
      }
    };
  }, [persistToServer]);

  const handleExportCsv = () => {
    const engine = engineRef.current!;
    const csv = engine.exportCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = `${snapshot.activeClass.code}-${snapshot.activeView}-${snapshot.activeDate}`
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-');
    link.href = url;
    link.download = `${slug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleResetDemo = () => {
    const engine = engineRef.current!;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    fetch('/api/store', { method: 'DELETE' }).catch(() => {
      // Ignore
    });
    setServerSavedAt(null);
    syncSnapshot(engine.resetDemoData());
  };

  const openSheetFromSummary = (sheet: SavedSheetItem) => {
    const engine = engineRef.current!;
    engine.setClass(sheet.classId);
    if (sheet.kind === 'marks' && sheet.templateId) {
      engine.setTemplate(sheet.templateId);
      syncSnapshot(engine.setView('marks'));
    } else if (sheet.kind === 'attendance') {
      engine.setDateAndPeriod(sheet.date ?? snapshot.activeDate, sheet.period ?? snapshot.activePeriod);
      syncSnapshot(engine.setView('attendance'));
    }
    setSavedSheetsOpen(false);
  };

  const exportSheetFromSummary = (sheet: SavedSheetItem) => {
    const engine = engineRef.current!;
    engine.setClass(sheet.classId);
    if (sheet.kind === 'marks' && sheet.templateId) {
      engine.setTemplate(sheet.templateId);
      engine.setView('marks');
    } else if (sheet.kind === 'attendance') {
      engine.setDateAndPeriod(sheet.date ?? snapshot.activeDate, sheet.period ?? snapshot.activePeriod);
      engine.setView('attendance');
    }
    const snap = syncSnapshot(engine.getModel());
    const csv = engine.exportCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = `${snap.activeClass.code}-${snap.activeView}-${snap.activeDate}`
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-');
    link.href = url;
    link.download = `${slug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadJsonBackup = () => {
    if (!engineRef.current) return;
    const blob = new Blob([JSON.stringify(engineRef.current.persist(), null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `voice-register-backup-${snapshot.activeDate}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderDataGrid = (viewToShow: 'marks' | 'attendance' | 'notes') => {
    if (viewToShow === 'marks') {
      return (
        <MarksGrid
          snapshot={snapshot}
          onEditCell={(roll, sectionId, value) =>
            syncSnapshot(engineRef.current!.setMarkCell(roll, sectionId, value))
          }
          onRenameStudent={(roll, name) =>
            syncSnapshot(engineRef.current!.setStudentName(roll, name))
          }
          onImportStudents={(students) =>
            syncSnapshot(engineRef.current!.importStudents(students))
          }
          onConfirm={() => syncSnapshot(engineRef.current!.confirmAllDrafts())}
          onUndo={() => syncSnapshot(engineRef.current!.undo())}
          onDiscard={() => syncSnapshot(engineRef.current!.discardAllDrafts())}
          onResolveUnclear={(cmdText) => syncSnapshot(engineRef.current!.handle(cmdText))}
        />
      );
    }
    if (viewToShow === 'attendance') {
      return (
        <AttendanceGrid
          snapshot={snapshot}
          onToggleStatus={(roll, status: AttendanceStatus) =>
            syncSnapshot(engineRef.current!.toggleAttendanceCell(roll, status))
          }
          onMarkAll={(status: AttendanceStatus) =>
            syncSnapshot(engineRef.current!.markAllAttendance(status))
          }
          onChangeDatePeriod={(date, period) =>
            syncSnapshot(engineRef.current!.setDateAndPeriod(date, period))
          }
          onConfirm={() => syncSnapshot(engineRef.current!.confirmAllDrafts())}
          onUndo={() => syncSnapshot(engineRef.current!.undo())}
          onDiscard={() => syncSnapshot(engineRef.current!.discardAllDrafts())}
        />
      );
    }
    return (
      <NotesPanel
        snapshot={snapshot}
        onRunQuery={(q) => syncSnapshot(engineRef.current!.runNotesQuery(q))}
        onClearQuery={() => syncSnapshot(engineRef.current!.clearQueryResult())}
        onAddNote={(params) => syncSnapshot(engineRef.current!.addManualNote(params))}
        onGroupStudents={(size) => syncSnapshot(engineRef.current!.groupStudentsBySize(size))}
        onConfirm={() => syncSnapshot(engineRef.current!.confirmAllDrafts())}
        onUndo={() => syncSnapshot(engineRef.current!.undo())}
        onDiscard={() => syncSnapshot(engineRef.current!.discardAllDrafts())}
      />
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar
        activeView={snapshot.activeView}
        onSelectView={(view: WorkspaceView) => syncSnapshot(engineRef.current!.setView(view))}
        onExportCsv={handleExportCsv}
      />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
        <VoiceCommandBar
          snapshot={snapshot}
          llmAvailable={llmAvailable}
          aiMode={aiMode}
          isInterpreting={isInterpreting}
          liveConnected={live.liveConnected}
          liveConnecting={live.liveConnecting}
          liveError={live.liveError}
          liveTranscripts={live.liveTranscripts}
          onStartLive={live.startLiveSession}
          onStopLive={live.stopLiveSession}
          onToggleAiMode={setAiMode}
          onSubmitCommand={(t) => {
            void handleCommand(t);
          }}
          onSelectClass={(id) => syncSnapshot(engineRef.current!.setClass(id))}
          onSelectTemplate={(id) => syncSnapshot(engineRef.current!.setTemplate(id))}
          onOpenAssistant={() => syncSnapshot(engineRef.current!.setView('assistant'))}
          onOpenSavedSheets={() => setSavedSheetsOpen(true)}
        />

        {(snapshot.activeView === 'marks' ||
          snapshot.activeView === 'attendance' ||
          snapshot.activeView === 'notes') &&
          renderDataGrid(snapshot.activeView)}

        {snapshot.activeView === 'templates' && (
          <TemplateEditor
            templates={snapshot.templates}
            activeTemplateId={snapshot.activeTemplateId}
            activeClassName={snapshot.activeClass.code}
            studentCount={snapshot.activeClass.students.length}
            onSelectTemplate={(id) => syncSnapshot(engineRef.current!.setTemplate(id))}
            onSaveTemplate={(tpl: AssessmentTemplate) => {
              syncSnapshot(engineRef.current!.updateTemplate(tpl));
              syncSnapshot(engineRef.current!.setView('marks'));
            }}
            onApplyProjectGroupTemplate={(size) =>
              syncSnapshot(engineRef.current!.groupStudentsBySize(size))
            }
          />
        )}

        {snapshot.activeView === 'assistant' && (
          <div className="space-y-6">
            <AssistantPanel
              snapshot={snapshot}
              llmAvailable={llmAvailable}
              contextSummary={engineRef.current!.getContextSummary()}
              liveConnected={live.liveConnected}
              liveConnecting={live.liveConnecting}
              liveError={live.liveError}
              liveTranscripts={live.liveTranscripts}
              onStartLive={live.startLiveSession}
              onStopLive={live.stopLiveSession}
              onApplyCommands={applyCommandsAndSync}
              onRunTranscriptCommand={(t) => {
                void handleCommand(t);
              }}
            />

            {/* Live Register Grid always visible right below Assistant so every edit is seen immediately */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-slate-700">
                  Live Register Preview
                </h2>
                <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5">
                  {(['marks', 'attendance', 'notes'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setLastDataView(tab)}
                      className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                        lastDataView === tab
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
              {renderDataGrid(lastDataView)}
            </div>
          </div>
        )}
      </main>

      <SavedSheetsModal
        open={savedSheetsOpen}
        sheets={engineRef.current!.getSavedSheetsSummary()}
        classCount={snapshot.classes.length}
        templateCount={snapshot.templates.length}
        notesCount={snapshot.notes.length}
        serverSavedAt={serverSavedAt}
        onClose={() => setSavedSheetsOpen(false)}
        onOpenSheet={openSheetFromSummary}
        onExportSheetCsv={exportSheetFromSummary}
        onDownloadBackup={handleDownloadJsonBackup}
        onResetDemo={handleResetDemo}
      />
    </div>
  );
}
