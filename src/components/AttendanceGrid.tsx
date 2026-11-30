import { Check, Trash2, Undo2, UserCheck, UserX } from 'lucide-react';
import type { AttendanceStatus, RegisterSnapshot } from '../types/register';

interface AttendanceGridProps {
  snapshot: RegisterSnapshot;
  onToggleStatus: (roll: number, status: AttendanceStatus) => void;
  onMarkAll: (status: AttendanceStatus) => void;
  onChangeDatePeriod: (date: string, period: number) => void;
  onConfirm: () => void;
  onUndo: () => void;
  onDiscard: () => void;
}

export function AttendanceGrid({
  snapshot,
  onToggleStatus,
  onMarkAll,
  onChangeDatePeriod,
  onConfirm,
  onUndo,
  onDiscard,
}: AttendanceGridProps) {
  const {
    activeClass,
    activeDate,
    activePeriod,
    officialAttendance,
    draftAttendance,
    changedAttendanceRolls,
    pastAttendanceSummary,
  } = snapshot;

  const hasAttendanceDraft = Object.keys(draftAttendance).length > 0;
  const activeMap = hasAttendanceDraft ? draftAttendance : officialAttendance;

  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let unmarkedCount = 0;

  for (const s of activeClass.students) {
    const st = activeMap[s.roll];
    if (st === 'present') presentCount++;
    else if (st === 'absent') absentCount++;
    else if (st === 'late') lateCount++;
    else unmarkedCount++;
  }

  return (
    <section aria-label="Attendance register" className="rounded-xl border border-slate-200 bg-white">
      {/* Header & Date/Period Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {activeClass.code} Attendance
            </h2>
            <p className="text-xs text-slate-500">
              {activeClass.subject} ·{' '}
              <span className="font-mono tabular-nums text-emerald-700">{presentCount} Present</span> ·{' '}
              <span className="font-mono tabular-nums text-red-700">{absentCount} Absent</span>
              {lateCount > 0 && (
                <>
                  {' '}
                  · <span className="font-mono tabular-nums text-amber-800">{lateCount} Late</span>
                </>
              )}
              {unmarkedCount > 0 && (
                <>
                  {' '}
                  · <span className="font-mono tabular-nums text-slate-500">{unmarkedCount} Unmarked</span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="attendance-date">
              Attendance date
            </label>
            <input
              id="attendance-date"
              type="date"
              value={activeDate}
              onChange={(e) => onChangeDatePeriod(e.target.value, activePeriod)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
            />
            <label className="sr-only" htmlFor="attendance-period">
              Period
            </label>
            <select
              id="attendance-period"
              value={activePeriod}
              onChange={(e) => onChangeDatePeriod(activeDate, Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              {[1, 2, 3, 4, 5, 6].map((p) => (
                <option key={p} value={p}>
                  Period {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onMarkAll('present')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <UserCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>All Present</span>
          </button>

          <button
            type="button"
            onClick={() => onMarkAll('absent')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <UserX className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
            <span>All Absent</span>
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

      {/* Attendance Table */}
      <div className="register-scroll overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="sticky left-0 z-10 w-16 bg-slate-50 px-3 py-2.5 font-mono tabular-nums border-r border-slate-200">
                Roll
              </th>
              <th className="sticky left-16 z-10 min-w-[160px] bg-slate-50 px-3 py-2.5 border-r border-slate-200">
                Student
              </th>
              <th className="min-w-[140px] px-3 py-2.5 border-r border-slate-100">
                Prior Log
              </th>
              <th className="min-w-[260px] px-3 py-2.5">
                Status ({hasAttendanceDraft ? `${changedAttendanceRolls.length} Draft` : 'Saved'})
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {activeClass.students.map((student) => {
              const st = activeMap[student.roll];
              const isChanged = changedAttendanceRolls.includes(student.roll);
              const isSaved = Boolean(officialAttendance[student.roll]);
              const prior = pastAttendanceSummary[student.roll];

              return (
                <tr
                  key={student.roll}
                  className={`transition-colors ${
                    st === 'absent'
                      ? 'bg-red-50/45 hover:bg-red-50/70'
                      : isChanged
                        ? 'bg-amber-50/35 hover:bg-amber-50/60'
                        : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <td className="sticky left-0 z-10 w-16 bg-inherit px-3 py-2 font-mono text-xs font-semibold tabular-nums text-slate-700 border-r border-slate-200">
                    {String(student.roll).padStart(2, '0')}
                  </td>
                  <td className="sticky left-16 z-10 min-w-[160px] bg-inherit px-3 py-2 font-medium text-slate-900 border-r border-slate-200">
                    {student.name}
                  </td>
                  <td className="px-3 py-2 text-xs text-slate-500 border-r border-slate-100">
                    {prior ? (
                      <span className="font-mono text-red-700 tabular-nums">{prior}</span>
                    ) : (
                      <span className="text-slate-400">No recent absence</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
                        {(['present', 'absent', 'late'] as AttendanceStatus[]).map((option) => {
                          const selected = st === option;
                          const activeClasses =
                            option === 'present'
                              ? 'bg-emerald-700 text-white'
                              : option === 'absent'
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-600 text-white';
                          return (
                            <button
                              key={option}
                              type="button"
                              onClick={() => onToggleStatus(student.roll, option)}
                              className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                                selected ? activeClasses : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {option}
                            </button>
                          );
                        })}
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          isChanged
                            ? 'text-amber-800'
                            : isSaved
                              ? 'text-emerald-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {isChanged ? 'Draft' : isSaved ? 'Saved' : ''}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
