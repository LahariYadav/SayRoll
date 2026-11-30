import { useRef, useState } from 'react';
import { AlertCircle, Check, Plus, Search, Trash2, Undo2, Users } from 'lucide-react';
import type { RegisterSnapshot, Student } from '../types/register';

interface NotesPanelProps {
  snapshot: RegisterSnapshot;
  onRunQuery: (query: string) => void;
  onClearQuery: () => void;
  onAddNote: (params: {
    teamNumber: number | null;
    reviewNumber: number;
    studentRoll?: number | null;
    text: string;
    nextReviewDate?: string;
  }) => void;
  onGroupStudents: (groupSize: number) => void;
  onConfirm: () => void;
  onUndo: () => void;
  onDiscard: () => void;
}

export function NotesPanel({
  snapshot,
  onRunQuery,
  onClearQuery,
  onAddNote,
  onGroupStudents,
  onConfirm,
  onUndo,
  onDiscard,
}: NotesPanelProps) {
  const [queryText, setQueryText] = useState('What has Sneha contributed across reviews?');
  const [filterTeam, setFilterTeam] = useState<string>('all');
  const [groupSizeInput, setGroupSizeInput] = useState<number>(4);

  const [teamInput, setTeamInput] = useState<string>('7');
  const [reviewInput, setReviewInput] = useState<string>('3');
  const [studentRollInput, setStudentRollInput] = useState<string>('2');
  const [noteBody, setNoteBody] = useState('');
  const [nextDate, setNextDate] = useState('2026-12-15');
  const noteBodyRef = useRef<HTMLTextAreaElement | null>(null);

  const teams = Array.from(
    new Set(
      snapshot.activeClass.students
        .map((s) => s.team)
        .filter((t): t is number => typeof t === 'number')
    )
  ).sort((a, b) => a - b);

  const visibleNotes = snapshot.notes.filter((n) => {
    if (filterTeam === 'all') return true;
    if (filterTeam === 'drafts') return n.status === 'draft';
    return String(n.teamNumber ?? '') === filterTeam;
  });

  const handleQuerySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryText.trim()) return;
    onRunQuery(queryText.trim());
  };

  const teamMembersMap = new Map<number, Student[]>();
  for (const stu of snapshot.activeClass.students) {
    if (typeof stu.team === 'number' && stu.team > 0) {
      const list = teamMembersMap.get(stu.team) ?? [];
      list.push(stu);
      teamMembersMap.set(stu.team, list);
    }
  }

  const startReviewForTeam = (teamNum: number) => {
    const existingForTeam = snapshot.notes.filter((n) => n.teamNumber === teamNum);
    const nextReviewNum = existingForTeam.reduce((max, n) => Math.max(max, n.reviewNumber), 0) + 1;
    setTeamInput(String(teamNum));
    setReviewInput(String(nextReviewNum));
    setStudentRollInput('');
    setFilterTeam(String(teamNum));
    noteBodyRef.current?.focus();
  };

  const handleManualNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteBody.trim()) return;
    onAddNote({
      teamNumber: teamInput ? Number(teamInput) : null,
      reviewNumber: Number(reviewInput) || 1,
      studentRoll: studentRollInput ? Number(studentRollInput) : null,
      text: noteBody.trim(),
      nextReviewDate: nextDate || undefined,
    });
    setNoteBody('');
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Query + Composer */}
      <div className="space-y-6 lg:col-span-5">
        <section aria-label="Query review contributions" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Ask Across Reviews
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Check what a student contributed across reviews and spot missing review records.
          </p>

          <form onSubmit={handleQuerySubmit} className="mt-3 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="What has Sneha contributed across reviews?"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Ask
            </button>
          </form>

          {snapshot.queryResult && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-900">
                  Contributions: {snapshot.queryResult.subjectName}
                </span>
                <button
                  type="button"
                  onClick={onClearQuery}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Clear
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {snapshot.queryResult.entries.map((entry) => (
                  <div
                    key={entry.reviewNumber}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      entry.found
                        ? 'border-slate-200 bg-white text-slate-800'
                        : 'border-amber-200 bg-amber-50 text-amber-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span>Review {entry.reviewNumber}</span>
                      {entry.date && (
                        <span className="font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                          {entry.date}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 flex items-start gap-1.5 leading-relaxed">
                      {!entry.found && (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                      )}
                      <span>{entry.text}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Manual Note Composer */}
        <section aria-label="Add review observation" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Add Observation Draft
          </h2>
          <form onSubmit={handleManualNoteSubmit} className="mt-3 space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="note-team">
                  Team
                </label>
                <input
                  id="note-team"
                  type="number"
                  min={1}
                  value={teamInput}
                  onChange={(e) => setTeamInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="note-review">
                  Review #
                </label>
                <input
                  id="note-review"
                  type="number"
                  min={1}
                  value={reviewInput}
                  onChange={(e) => setReviewInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="note-next-date">
                  Next Review
                </label>
                <input
                  id="note-next-date"
                  type="date"
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="note-student">
                Student
              </label>
              <select
                id="note-student"
                value={studentRollInput}
                onChange={(e) => setStudentRollInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="">General team note</option>
                {snapshot.activeClass.students.map((s) => (
                  <option key={s.roll} value={s.roll}>
                    Roll {s.roll} · {s.name} {s.team ? `(Team ${s.team})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="note-body">
                Observation
              </label>
              <textarea
                ref={noteBodyRef}
                id="note-body"
                rows={3}
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="e.g. Sneha showed the dataset cleanup."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Draft Note</span>
            </button>
          </form>
        </section>
      </div>

      {/* Right Column: Project Groups + Recorded Observations */}
      <div className="space-y-6 lg:col-span-7">
        <section aria-label="Project groups" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Users className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <span>{snapshot.activeClass.code} Project Groups</span>
              </h2>
              <p className="text-xs text-slate-500">
                Group students into teams of a set size and click Add Review on any team.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="notes-group-size" className="text-xs font-medium text-slate-600">
                Students / team
              </label>
              <input
                id="notes-group-size"
                type="number"
                min={2}
                max={20}
                value={groupSizeInput}
                onChange={(e) => setGroupSizeInput(Math.max(2, Math.min(20, Number(e.target.value) || 4)))}
                className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-mono text-xs text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onGroupStudents(groupSizeInput)}
                className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                Create Groups
              </button>
            </div>
          </div>

          {teams.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No project teams assigned in {snapshot.activeClass.code} yet. Choose a group size (e.g. 4) and click Create Groups, or say &quot;Group students into teams of 4&quot;.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {teams.map((t) => {
                const members = teamMembersMap.get(t) ?? [];
                const teamNoteCount = snapshot.notes.filter((n) => n.teamNumber === t).length;
                return (
                  <div
                    key={t}
                    className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Team {t}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {members.length} student{members.length === 1 ? '' : 's'}
                          {teamNoteCount > 0 ? ` · ${teamNoteCount} note${teamNoteCount === 1 ? '' : 's'}` : ''}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                        {members.map((m) => `${String(m.roll).padStart(2, '0')} ${m.name}`).join(', ')}
                      </p>
                    </div>
                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => startReviewForTeam(t)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Add Review</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section aria-label="Recorded observations" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {snapshot.activeClass.code} Review Notes
            </h2>
            <p className="text-xs text-slate-500">
              {visibleNotes.length} observation(s) shown
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter notes by team or status"
              value={filterTeam}
              onChange={(e) => setFilterTeam(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
            >
              <option value="all">All Notes</option>
              <option value="drafts">Drafts Only</option>
              {teams.map((t) => (
                <option key={t} value={String(t)}>
                  Team {t}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onUndo}
              disabled={!snapshot.canUndo}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={onDiscard}
              disabled={!snapshot.hasDrafts}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Discard</span>
            </button>

            <button
              type="button"
              onClick={onConfirm}
              disabled={!snapshot.hasDrafts}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Confirm & Save</span>
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {visibleNotes.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              No notes match the current filter. Speak or type a review note to draft one.
            </div>
          ) : (
            visibleNotes.map((note) => (
              <article
                key={note.id}
                className={`px-4 py-4 sm:px-5 ${
                  note.status === 'draft' ? 'bg-amber-50/40' : 'bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex flex-wrap items-center gap-2 font-medium text-slate-700">
                    {note.teamNumber && <span>Team {note.teamNumber}</span>}
                    {note.teamNumber && <span aria-hidden="true">·</span>}
                    <span>Review {note.reviewNumber}</span>
                    {note.studentNames.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-900">{note.studentNames.join(', ')}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums">{note.date}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        note.status === 'draft' ? 'text-amber-800' : 'text-emerald-700'
                      }`}
                    >
                      {note.status === 'draft' ? 'Draft' : 'Saved'}
                    </span>
                  </div>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-slate-800">{note.text}</p>

                {note.nextReviewDate && (
                  <p className="mt-2 text-xs text-slate-600">
                    Next review scheduled:{' '}
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {note.nextReviewDate}
                    </span>
                  </p>
                )}
              </article>
            ))
          )}
        </div>
        </section>
      </div>
    </div>
  );
}
