import { Database, Download, FileSpreadsheet, FolderOpen, HardDrive, RotateCcw, X } from 'lucide-react';

export interface SavedSheetItem {
  key: string;
  kind: 'marks' | 'attendance';
  classId: string;
  className: string;
  title: string;
  detail: string;
  templateId?: string;
  date?: string;
  period?: number;
  hasDraft: boolean;
}

interface SavedSheetsModalProps {
  open: boolean;
  sheets: SavedSheetItem[];
  classCount: number;
  templateCount: number;
  notesCount: number;
  serverSavedAt: string | null;
  onClose: () => void;
  onOpenSheet: (sheet: SavedSheetItem) => void;
  onExportSheetCsv: (sheet: SavedSheetItem) => void;
  onDownloadBackup: () => void;
  onResetDemo: () => void;
}

export function SavedSheetsModal({
  open,
  sheets,
  classCount,
  templateCount,
  notesCount,
  serverSavedAt,
  onClose,
  onOpenSheet,
  onExportSheetCsv,
  onDownloadBackup,
  onResetDemo,
}: SavedSheetsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="saved-sheets-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="saved-sheets-title" className="font-display text-base font-semibold text-slate-900">
              Saved Sheets & Storage
            </h2>
            <p className="text-xs text-slate-500">
              Currently storing {classCount} classes, {templateCount} templates, {sheets.length} sheets, and {notesCount} review notes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Saved Sheets"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-5">
          {/* Storage Locations */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <HardDrive className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                <span>Browser Local Storage</span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-600">
                localStorage: sayroll-register-state-v2
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Saves classes, templates, marks, attendance, and notes automatically in this browser.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Database className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>Server Disk File</span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-600">
                data/register-store.json
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {serverSavedAt
                  ? `Synced to server disk (${serverSavedAt}).`
                  : 'Synced via /api/store. Use JSON Backup for a permanent local file.'}
              </p>
            </div>
          </div>

          {/* Sheets Directory */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recorded Sheets ({sheets.length})
              </h3>
            </div>

            {sheets.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                No recorded mark or attendance sheets yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {sheets.map((sheet) => (
                  <div
                    key={sheet.key}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50"
                  >
                    <div className="flex items-start gap-3">
                      <FileSpreadsheet
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          sheet.kind === 'marks' ? 'text-blue-700' : 'text-emerald-700'
                        }`}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900">{sheet.title}</span>
                          <span
                            className={`text-[11px] font-medium ${
                              sheet.hasDraft ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {sheet.hasDraft ? 'Has Drafts' : 'Saved'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {sheet.className} · {sheet.detail}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenSheet(sheet)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Open</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportSheetCsv(sheet)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>CSV</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 rounded-b-xl">
          <button
            type="button"
            onClick={() => {
              onResetDemo();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Demo Data</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownloadBackup}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download JSON Backup</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
