import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  HelpCircle,
  Pencil,
  Search,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type { RegisterSnapshot } from '../types/register';

interface MarksGridProps {
  snapshot: RegisterSnapshot;
  onEditCell: (roll: number, sectionId: string, value: number | null) => void;
  onRenameStudent: (roll: number, name: string) => void;
  onImportStudents: (students: Array<{ roll: number; name: string; team?: number }>) => void;
  onConfirm: () => void;
  onUndo: () => void;
  onDiscard: () => void;
  onResolveUnclear: (commandText: string) => void;
}

function parseRosterCsv(text: string): Array<{ roll: number; name: string; team?: number }> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitRow = (row: string) =>
    row
      .split(',')
      .map((cell) => cell.replace(/^"|"$/g, '').trim());

  const firstCells = splitRow(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.some((c) => c.includes('name') || c.includes('roll') || c.includes('student'));

  const rollIdx = hasHeader ? firstCells.findIndex((c) => c.includes('roll')) : -1;
  const nameIdx = hasHeader
    ? firstCells.findIndex((c) => c.includes('name') || c.includes('student'))
    : -1;
  const teamIdx = hasHeader ? firstCells.findIndex((c) => c.includes('team')) : -1;

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const parsed: Array<{ roll: number; name: string; team?: number }> = [];
  let autoRoll = 1;

  for (const line of dataLines) {
    const cells = splitRow(line);
    if (cells.length === 0) continue;

    let roll: number | null = null;
    let name = '';
    let team: number | undefined;

    if (hasHeader) {
      if (rollIdx >= 0 && cells[rollIdx]) {
        const r = parseInt(cells[rollIdx], 10);
        if (!Number.isNaN(r) && r > 0) roll = r;
      }
      if (nameIdx >= 0 && cells[nameIdx]) {
        name = cells[nameIdx];
      } else if (cells.length >= 2 && rollIdx === 0) {
        name = cells[1];
      } else if (cells.length === 1) {
        name = cells[0];
      }
      if (teamIdx >= 0 && cells[teamIdx]) {
        const t = parseInt(cells[teamIdx], 10);
        if (!Number.isNaN(t) && t > 0) team = t;
      }
    } else if (cells.length >= 2 && /^\d+$/.test(cells[0])) {
      roll = parseInt(cells[0], 10);
      name = cells[1];
      if (cells[2] && /^\d+$/.test(cells[2])) {
        team = parseInt(cells[2], 10);
      }
    } else {
      name = cells[0];
    }

    if (!name) continue;
    const assignedRoll = roll ?? autoRoll;
    autoRoll = Math.max(autoRoll + 1, assignedRoll + 1);
    parsed.push({ roll: assignedRoll, name, ...(team ? { team } : {}) });
  }

  return parsed;
}

export function MarksGrid({
  snapshot,
  onEditCell,
  onRenameStudent,
  onImportStudents,
  onConfirm,
  onUndo,
  onDiscard,
  onResolveUnclear,
}: MarksGridProps) {
  const [search, setSearch] = useState('');
  const [editingCell, setEditingCell] = useState<{ roll: number; sectionId: string } | null>(null);
  const [draftInput, setDraftInput] = useState('');
  const [editingNameRoll, setEditingNameRoll] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const { activeClass, activeTemplate, officialMarks, draftMarks, changedMarkCells, unclearCells, conflictRolls } =
    snapshot;

  const maxTotal = activeTemplate.sections.reduce((acc, s) => acc + s.maxMarks, 0);

  const filteredStudents = activeClass.students.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return s.name.toLowerCase().includes(q) || String(s.roll).includes(q);
  });

  const startEditing = (roll: number, sectionId: string, currentVal: number | null | undefined) => {
    setEditingCell({ roll, sectionId });
    setDraftInput(currentVal === null || currentVal === undefined ? '' : String(currentVal));
  };

  const commitEditing = () => {
    if (!editingCell) return;
    const trimmed = draftInput.trim();
    if (trimmed === '') {
      onEditCell(editingCell.roll, editingCell.sectionId, null);
    } else {
      const parsed = Number(trimmed);
      if (!Number.isNaN(parsed)) {
        onEditCell(editingCell.roll, editingCell.sectionId, parsed);
      }
    }
    setEditingCell(null);
  };

  const commitNameEdit = () => {
    if (editingNameRoll === null) return;
    if (draftName.trim()) {
      onRenameStudent(editingNameRoll, draftName.trim());
    }
    setEditingNameRoll(null);
  };

  const handleCsvChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseRosterCsv(text);
    onImportStudents(parsed);
    e.target.value = '';
  };

  return (
    <section aria-label="Marks register grid" className="rounded-xl border border-slate-200 bg-white">
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleCsvChange}
        className="sr-only"
      />

      {/* Grid Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {activeClass.code} Marks Register
            </h2>
            <p className="text-xs text-slate-500">
              {activeClass.subject} · {activeTemplate.name} · Max {maxTotal} marks
            </p>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter roll or name"
              className="w-44 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import CSV Roster</span>
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!snapshot.canUndo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            onClick={onDiscard}
            disabled={!snapshot.hasDrafts}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Discard</span>
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={!snapshot.hasDrafts}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Confirm & Save</span>
          </button>
        </div>
      </div>

      {/* Scrollable Spreadsheet Register Grid with Pinned Roll and Total */}
      <div className="register-scroll overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="sticky left-0 z-20 w-16 bg-slate-50 px-3 py-2.5 font-mono tabular-nums border-r border-slate-200">
                Roll
              </th>
              <th className="sticky left-16 z-20 min-w-[180px] bg-slate-50 px-3 py-2.5 border-r border-slate-200">
                Student
              </th>
              {activeTemplate.sections.map((sec) => (
                <th key={sec.id} className="min-w-[130px] px-3 py-2.5 text-right border-r border-slate-100">
                  <span className="block text-slate-800">{sec.label}</span>
                  <span className="font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                    Max {sec.maxMarks}
                  </span>
                </th>
              ))}
              <th className="sticky right-24 z-20 min-w-[96px] bg-slate-50 px-3 py-2.5 text-right border-l border-slate-200">
                <span className="block text-slate-800">Total</span>
                <span className="font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                  / {maxTotal}
                </span>
              </th>
              <th className="sticky right-0 z-20 w-24 bg-slate-50 px-3 py-2.5 text-right border-l border-slate-100">
                Status
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {activeClass.students.length === 0 ? (
              <tr>
                <td colSpan={activeTemplate.sections.length + 4} className="px-4 py-10 text-center">
                  <p className="text-sm font-medium text-slate-800">
                    No students in {activeClass.code} yet.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Dictate names (&quot;Roll 1 Akhila&quot;, &quot;Add students Aarav, Diya, Kabir&quot;) or upload a CSV roster.
                  </p>
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Import CSV Roster</span>
                  </button>
                </td>
              </tr>
            ) : filteredStudents.length === 0 ? (
              <tr>
                <td
                  colSpan={activeTemplate.sections.length + 4}
                  className="px-4 py-8 text-center text-sm text-slate-500"
                >
                  No students match &quot;{search}&quot;.
                </td>
              </tr>
            ) : (
              filteredStudents.map((student) => {
                const draftRow = draftMarks[student.roll];
                const officialRow = officialMarks[student.roll];
                const activeRow = { ...(officialRow ?? {}), ...(draftRow ?? {}) };
                const hasRowDraft = Boolean(draftRow && Object.keys(draftRow).length > 0);
                const isConflict = conflictRolls.includes(student.roll);
                const isEditingName = editingNameRoll === student.roll;

                let total = 0;
                let hasAnyMark = false;
                for (const sec of activeTemplate.sections) {
                  const v = activeRow[sec.id];
                  if (typeof v === 'number' && !Number.isNaN(v)) {
                    total += v;
                    hasAnyMark = true;
                  }
                }
                total = Math.round(total * 100) / 100;

                const rowUnclear = unclearCells.filter((u) => u.roll === student.roll);

                return (
                  <tr
                    key={student.roll}
                    className={`group transition-colors ${
                      isConflict
                        ? 'bg-red-50/40 hover:bg-red-50/70'
                        : hasRowDraft
                          ? 'bg-amber-50/35 hover:bg-amber-50/60'
                          : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    {/* Sticky Roll */}
                    <td
                      className={`sticky left-0 z-10 w-16 px-3 py-2 font-mono text-xs font-semibold tabular-nums border-r border-slate-200 ${
                        hasRowDraft ? 'bg-amber-50 text-amber-900' : 'bg-white group-hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      {String(student.roll).padStart(2, '0')}
                    </td>

                    {/* Sticky Student Name (tap to rename inline) */}
                    <td
                      className={`sticky left-16 z-10 min-w-[180px] px-3 py-2 border-r border-slate-200 ${
                        hasRowDraft ? 'bg-amber-50' : 'bg-white group-hover:bg-slate-50'
                      }`}
                    >
                      {isEditingName ? (
                        <input
                          type="text"
                          autoFocus
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={commitNameEdit}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitNameEdit();
                            if (e.key === 'Escape') setEditingNameRoll(null);
                          }}
                          className="w-full rounded border border-blue-600 bg-white px-2 py-0.5 text-sm text-slate-900 focus:outline-none"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNameRoll(student.roll);
                              setDraftName(student.name);
                            }}
                            title="Click to rename student"
                            className="inline-flex items-center gap-1.5 truncate text-left font-medium text-slate-900 hover:text-blue-700"
                          >
                            <span className="truncate">{student.name}</span>
                            <Pencil className="h-3 w-3 shrink-0 text-slate-300 group-hover:text-slate-400" aria-hidden="true" />
                          </button>
                          {student.team && (
                            <span className="font-mono text-[11px] text-slate-400 shrink-0">
                              T{student.team}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Section Mark Cells */}
                    {activeTemplate.sections.map((sec) => {
                      const val = activeRow[sec.id];
                      const isEditing =
                        editingCell?.roll === student.roll && editingCell?.sectionId === sec.id;
                      const isChanged = changedMarkCells.includes(`${student.roll}:${sec.id}`);
                      const unclear = unclearCells.find(
                        (u) => u.roll === student.roll && u.sectionId === sec.id
                      );

                      return (
                        <td
                          key={sec.id}
                          onClick={() => {
                            if (!isEditing) startEditing(student.roll, sec.id, val);
                          }}
                          className={`cursor-pointer px-3 py-1.5 text-right font-mono tabular-nums border-r border-slate-100 transition-colors ${
                            unclear
                              ? 'bg-amber-100/80 text-amber-950 ring-1 ring-inset ring-amber-400'
                              : isChanged
                                ? 'bg-blue-50 text-blue-900 ring-1 ring-inset ring-blue-300 font-semibold'
                                : 'hover:bg-slate-100/70'
                          }`}
                        >
                          {isEditing ? (
                            <input
                              type="number"
                              step="0.5"
                              autoFocus
                              value={draftInput}
                              onChange={(e) => setDraftInput(e.target.value)}
                              onBlur={commitEditing}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitEditing();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-20 rounded border border-blue-600 bg-white px-2 py-0.5 text-right font-mono text-sm text-slate-900 focus:outline-none"
                            />
                          ) : (
                            <div className="flex items-center justify-end gap-1.5">
                              {unclear && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onResolveUnclear(
                                      `Change roll ${student.roll} ${sec.label} to ${unclear.suggestedValue}`
                                    );
                                  }}
                                  title={`${unclear.reason} Click to use ${unclear.suggestedValue}`}
                                  className="inline-flex items-center gap-0.5 rounded bg-amber-200 px-1.5 py-0.5 text-[11px] font-sans font-semibold text-amber-950 hover:bg-amber-300"
                                >
                                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                                  <span>?</span>
                                </button>
                              )}
                              {isChanged && !unclear && (
                                <span className="text-[10px] font-sans font-medium text-blue-700">
                                  Edited
                                </span>
                              )}
                              <span
                                className={
                                  val === null || val === undefined
                                    ? 'text-slate-300'
                                    : 'text-slate-900'
                                }
                              >
                                {val === null || val === undefined ? '-' : val}
                              </span>
                            </div>
                          )}
                        </td>
                      );
                    })}

                    {/* Sticky Total */}
                    <td
                      className={`sticky right-24 z-10 min-w-[96px] px-3 py-2 text-right font-mono font-semibold tabular-nums border-l border-slate-200 ${
                        hasRowDraft ? 'bg-amber-50 text-slate-900' : 'bg-white group-hover:bg-slate-50 text-slate-900'
                      }`}
                    >
                      {hasAnyMark ? `${total}` : '-'}
                    </td>

                    {/* Sticky Status */}
                    <td
                      className={`sticky right-0 z-10 w-24 px-3 py-2 text-right text-xs border-l border-slate-100 ${
                        hasRowDraft ? 'bg-amber-50' : 'bg-white group-hover:bg-slate-50'
                      }`}
                    >
                      {isConflict ? (
                        <span className="inline-flex items-center gap-1 font-medium text-red-700">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Absent
                        </span>
                      ) : rowUnclear.length > 0 ? (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                          <HelpCircle className="h-3 w-3" aria-hidden="true" />
                          Check
                        </span>
                      ) : hasRowDraft ? (
                        <span className="font-medium text-amber-800">Draft</span>
                      ) : hasAnyMark ? (
                        <span className="font-medium text-emerald-700">Saved</span>
                      ) : (
                        <span className="text-slate-400">Empty</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
