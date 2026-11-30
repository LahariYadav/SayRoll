import { matchStudentByName, parseUtterance, parseSpokenNumberToken } from './parser';
import {
  createSeedAttendance,
  createSeedMarks,
  DEFAULT_DATE,
  DEFAULT_PERIOD,
  SEED_CLASSES,
  SEED_NOTES,
  SEED_TEMPLATES,
} from './seed';
import type {
  AssessmentSection,
  AssessmentTemplate,
  AttendanceMap,
  AttendanceStatus,
  ClassGroup,
  EngineFeedback,
  MarksMap,
  NotesQueryResult,
  PendingQuestion,
  QueryContributionEntry,
  RegisterSnapshot,
  ReviewNote,
  UnclearCell,
  VoiceCommand,
  WorkspaceView,
} from '../types/register';

interface EngineUndoFrame {
  activeClassId: string;
  activeView: WorkspaceView;
  activeTemplateId: string;
  activeDate: string;
  activePeriod: number;
  draftMarks: Record<string, MarksMap>;
  draftAttendance: Record<string, AttendanceMap>;
  notes: ReviewNote[];
  changedMarkCells: string[];
  changedAttendanceRolls: number[];
  unclearCells: UnclearCell[];
  lastRoll: number | null;
}

export interface PersistedEngineBlob {
  version: number;
  activeClassId: string;
  activeView: WorkspaceView;
  activeTemplateId: string;
  activeDate: string;
  activePeriod: number;
  classes?: ClassGroup[];
  templates: AssessmentTemplate[];
  officialMarks: Record<string, MarksMap>;
  draftMarks: Record<string, MarksMap>;
  officialAttendance: Record<string, AttendanceMap>;
  draftAttendance: Record<string, AttendanceMap>;
  notes: ReviewNote[];
  changedMarkCells: string[];
  changedAttendanceRolls: number[];
  unclearCells: UnclearCell[];
  lastRoll: number | null;
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

function formatShortDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  return `${d} ${monthNames[m] ?? parts[1]}`;
}

export class RegisterEngine {
  private classes: ClassGroup[] = deepClone(SEED_CLASSES);
  private templates: AssessmentTemplate[] = deepClone(SEED_TEMPLATES);
  private activeClassId = 'cse-b';
  private activeView: WorkspaceView = 'marks';
  private activeTemplateId = 'internal-2';
  private activeDate = DEFAULT_DATE;
  private activePeriod = DEFAULT_PERIOD;

  private officialMarks: Record<string, MarksMap> = createSeedMarks();
  private draftMarks: Record<string, MarksMap> = {};
  private officialAttendance: Record<string, AttendanceMap> = createSeedAttendance();
  private draftAttendance: Record<string, AttendanceMap> = {};
  private notes: ReviewNote[] = deepClone(SEED_NOTES);

  private changedMarkCells: Set<string> = new Set();
  private changedAttendanceRolls: Set<number> = new Set();
  private unclearCells: UnclearCell[] = [];
  private conflictRolls: Set<number> = new Set();

  private undoStack: EngineUndoFrame[] = [];
  private lastRoll: number | null = null;
  private pendingSectionQuery: string | null = null;
  private pendingQuestion: PendingQuestion | null = null;
  private queryResult: NotesQueryResult | null = null;
  private feedback: EngineFeedback = {
    message: 'Ready. Tap the mic, type a command, or click any cell to edit.',
    tone: 'info',
    timestamp: Date.now(),
  };

  private marksKey(classId = this.activeClassId, templateId = this.activeTemplateId): string {
    return `${classId}::${templateId}`;
  }

  private attendanceKey(
    classId = this.activeClassId,
    date = this.activeDate,
    period = this.activePeriod
  ): string {
    return `${classId}::${date}::${period}`;
  }

  private getActiveClass(): ClassGroup {
    return this.classes.find((c) => c.id === this.activeClassId) ?? this.classes[0];
  }

  private getActiveTemplate(): AssessmentTemplate {
    return this.templates.find((t) => t.id === this.activeTemplateId) ?? this.templates[0];
  }

  private pushUndo(): void {
    this.undoStack.push({
      activeClassId: this.activeClassId,
      activeView: this.activeView,
      activeTemplateId: this.activeTemplateId,
      activeDate: this.activeDate,
      activePeriod: this.activePeriod,
      draftMarks: deepClone(this.draftMarks),
      draftAttendance: deepClone(this.draftAttendance),
      notes: deepClone(this.notes),
      changedMarkCells: Array.from(this.changedMarkCells),
      changedAttendanceRolls: Array.from(this.changedAttendanceRolls),
      unclearCells: deepClone(this.unclearCells),
      lastRoll: this.lastRoll,
    });
    if (this.undoStack.length > 30) {
      this.undoStack.shift();
    }
  }

  private setFeedback(message: string, tone: EngineFeedback['tone'] = 'info', speakText?: string): void {
    this.feedback = {
      message,
      speakText: speakText ?? message,
      tone,
      timestamp: Date.now(),
    };
  }

  public setView(view: WorkspaceView): RegisterSnapshot {
    this.activeView = view;
    return this.getModel();
  }

  public setClass(classId: string): RegisterSnapshot {
    const found = this.classes.find((c) => c.id === classId);
    if (found) {
      this.activeClassId = found.id;
      this.activeTemplateId = found.defaultTemplateId;
      this.pendingQuestion = null;
      this.setFeedback(`Opened ${found.displayName}.`, 'info');
    }
    return this.getModel();
  }

  public setTemplate(templateId: string): RegisterSnapshot {
    const found = this.templates.find((t) => t.id === templateId);
    if (found) {
      this.activeTemplateId = found.id;
      this.setFeedback(`Switched assessment to ${found.name}.`, 'info');
    }
    return this.getModel();
  }

  public setDateAndPeriod(date: string, period: number): RegisterSnapshot {
    this.activeDate = date;
    this.activePeriod = period;
    return this.getModel();
  }

  public handle(rawInput: string): RegisterSnapshot {
    const activeClass = this.getActiveClass();
    const cmds = parseUtterance(rawInput, activeClass.students, {
      classes: this.classes,
      templates: this.templates,
      activeTemplate: this.getActiveTemplate(),
    });
    if (cmds.length === 0) {
      this.setFeedback('Nothing recognized. Try speaking a roll number, student name, attendance, or note.', 'warning');
      return this.getModel();
    }
    return this.applyCommands(cmds);
  }

  public applyCommands(commands: VoiceCommand[]): RegisterSnapshot {
    for (const cmd of commands) {
      this.executeSingleCommand(cmd);
    }
    return this.getModel();
  }

  private executeSingleCommand(cmd: VoiceCommand): void {
    // Handle pending question resolution first if applicable
    if (this.pendingQuestion) {
      if (this.pendingQuestion.type === 'class_choice' && (cmd.type === 'answer' || cmd.type === 'open')) {
        const text = cmd.type === 'answer' ? cmd.text : cmd.classQuery ?? '';
        const chosen = this.matchSingleClass(text, (this.pendingQuestion.context?.subjectQuery as string) || undefined);
        if (chosen) {
          const savedCtx = this.pendingQuestion.context ?? {};
          this.pendingQuestion = null;
          this.executeSingleCommand({
            type: 'open',
            classQuery: chosen.code,
            mode: (savedCtx.mode as 'marks' | 'attendance' | 'notes') ?? undefined,
            templateQuery: (savedCtx.templateQuery as string) ?? undefined,
          });
          return;
        }
      }

      if (this.pendingQuestion.type === 'confirm_attendance') {
        if (cmd.type === 'yes' || cmd.type === 'save') {
          this.pendingQuestion = null;
          this.confirmAllDrafts();
          return;
        }
        if (cmd.type === 'no' || cmd.type === 'discard') {
          this.pendingQuestion = null;
          this.discardAllDrafts();
          return;
        }
      }

      if (this.pendingQuestion.type === 'out_of_range') {
        const ctx = this.pendingQuestion.context as { roll: number; sectionId: string; suggestedValue: number } | undefined;
        if (ctx && cmd.type === 'yes') {
          this.pushUndo();
          this.writeDraftMark(ctx.roll, ctx.sectionId, ctx.suggestedValue, true);
          this.unclearCells = this.unclearCells.filter(
            (u) => !(u.roll === ctx.roll && u.sectionId === ctx.sectionId)
          );
          this.pendingQuestion = null;
          this.setFeedback(`Updated Roll ${ctx.roll} to ${ctx.suggestedValue}.`, 'success');
          return;
        }
        if (ctx && cmd.type === 'answer') {
          const parsed = parseSpokenNumberToken(cmd.text);
          if (parsed !== null) {
            this.pushUndo();
            this.writeDraftMark(ctx.roll, ctx.sectionId, parsed, true);
            this.unclearCells = this.unclearCells.filter(
              (u) => !(u.roll === ctx.roll && u.sectionId === ctx.sectionId)
            );
            this.pendingQuestion = null;
            this.setFeedback(`Updated Roll ${ctx.roll} to ${parsed}.`, 'success');
            return;
          }
        }
        if (cmd.type === 'no') {
          this.pendingQuestion = null;
          this.setFeedback('Kept cell marked unclear (?) for manual review.', 'info');
          return;
        }
      }
    }

    switch (cmd.type) {
      case 'open':
        this.handleOpen(cmd);
        break;
      case 'marks':
        this.handleMarks(cmd);
        break;
      case 'correct':
        this.handleCorrect(cmd);
        break;
      case 'attendance':
        this.handleAttendance(cmd);
        break;
      case 'note':
        this.handleNote(cmd);
        break;
      case 'query':
        this.handleQuery(cmd);
        break;
      case 'create_template':
        this.handleCreateTemplate(cmd);
        break;
      case 'create_class':
        this.handleCreateClass(cmd);
        break;
      case 'add_students':
        this.handleAddStudents(cmd);
        break;
      case 'set_student':
        this.handleSetStudent(cmd);
        break;
      case 'set_students':
        this.handleSetStudents(cmd);
        break;
      case 'create_project_groups':
        this.handleCreateProjectGroups(cmd);
        break;
      case 'end_call':
        this.setFeedback('Ended Live Voice call.', 'info', 'Call ended.');
        break;
      case 'undo':
        this.undo();
        break;
      case 'save':
      case 'yes':
        this.confirmAllDrafts();
        break;
      case 'discard':
      case 'no':
        this.discardAllDrafts();
        break;
      case 'answer': {
        if (cmd.text.startsWith('__section__:')) {
          const secQuery = cmd.text.replace('__section__:', '');
          const tpl = this.getActiveTemplate();
          const sec = this.matchSection(secQuery, tpl.sections);
          if (sec) {
            this.pendingSectionQuery = sec.id;
            const rollText = this.lastRoll ? `Roll ${this.lastRoll}, ` : '';
            this.setFeedback(
              `${rollText}${sec.label} selected (max ${sec.maxMarks}). Enter or say the score.`,
              'info'
            );
            break;
          }
        }
        if (cmd.text.startsWith('__number__:')) {
          const numVal = Number(cmd.text.replace('__number__:', ''));
          if (!Number.isNaN(numVal) && this.lastRoll !== null && this.pendingSectionQuery) {
            const secId = this.pendingSectionQuery;
            this.pendingSectionQuery = null;
            this.handleCorrect({
              type: 'correct',
              roll: this.lastRoll,
              sectionQuery: secId,
              value: numVal,
            });
            break;
          }
        }
        this.setFeedback(
          `Could not match "${cmd.text}" to a register action. Try "Roll 2, 10, 23, 50", "Long answers 21", or "Everyone present except 4 and 19".`,
          'warning'
        );
        break;
      }
    }
  }

  public getContextSummary(): string {
    const activeClass = this.getActiveClass();
    const tpl = this.getActiveTemplate();
    const mKey = this.marksKey();
    const aKey = this.attendanceKey();
    const officialMarksMap = this.officialMarks[mKey] ?? {};
    const draftMarksMap = this.draftMarks[mKey] ?? {};
    const marks: MarksMap = {};
    for (const r of new Set([...Object.keys(officialMarksMap), ...Object.keys(draftMarksMap)])) {
      const roll = Number(r);
      marks[roll] = { ...(officialMarksMap[roll] ?? {}), ...(draftMarksMap[roll] ?? {}) };
    }
    const att = this.draftAttendance[aKey] ?? this.officialAttendance[aKey] ?? {};
    const classNotes = this.notes.filter((n) => n.classId === activeClass.id);

    const allStudents = activeClass.students.map(
      (s) => `${s.roll}: ${s.name}${s.team ? ` (T${s.team})` : ''}`
    );

    return JSON.stringify({
      activeClass: activeClass.displayName,
      studentCount: activeClass.students.length,
      availableClasses: this.classes.map((c) => ({
        code: c.code,
        subject: c.subject,
        students: c.students.length,
      })),
      availableTemplates: this.templates.map((t) => ({
        name: t.name,
        sections: t.sections.map((s) => `${s.label} (${s.maxMarks})`),
      })),
      activeView: this.activeView,
      activeDate: this.activeDate,
      activePeriod: this.activePeriod,
      activeTemplate: {
        name: tpl.name,
        sections: tpl.sections.map((s) => ({ id: s.id, label: s.label, maxMarks: s.maxMarks })),
      },
      enteredMarks: marks,
      currentAttendance: att,
      notes: classNotes.map((n) => ({
        team: n.teamNumber,
        review: n.reviewNumber,
        students: n.studentNames,
        text: n.text,
        date: n.date,
        nextReviewDate: n.nextReviewDate,
        status: n.status,
      })),
      students: allStudents,
    });
  }

  private matchSingleClass(classQuery?: string, subjectQuery?: string): ClassGroup | null {
    const matches = this.findMatchingClasses(classQuery, subjectQuery);
    return matches.length === 1 ? matches[0] : null;
  }

  private findMatchingClasses(classQuery?: string, subjectQuery?: string): ClassGroup[] {
    let pool = this.classes;
    if (classQuery) {
      const q = classQuery.toLowerCase().replace(/\s+/g, '');
      pool = pool.filter(
        (c) =>
          c.code.toLowerCase().replace(/\s+/g, '') === q ||
          c.id.toLowerCase().replace(/\s+/g, '') === q ||
          c.displayName.toLowerCase().replace(/\s+/g, '').includes(q)
      );
    }
    if (subjectQuery) {
      const sq = subjectQuery.toLowerCase();
      pool = pool.filter((c) => c.subject.toLowerCase().includes(sq));
    }
    return [...pool].sort((a, b) => a.code.localeCompare(b.code));
  }

  private handleOpen(cmd: Extract<VoiceCommand, { type: 'open' }>): void {
    if (cmd.classQuery || cmd.subjectQuery) {
      const matches = this.findMatchingClasses(cmd.classQuery, cmd.subjectQuery);

      if (matches.length > 1) {
        this.pendingQuestion = {
          id: `q-${Date.now()}`,
          type: 'class_choice',
          prompt: `${matches.map((m) => m.code).join(' or ')}?`,
          options: matches.map((m) => ({
            label: m.code,
            commandText: m.code,
          })),
          context: {
            subjectQuery: cmd.subjectQuery,
            mode: cmd.mode,
            templateQuery: cmd.templateQuery,
          },
        };
        this.setFeedback(
          `Multiple classes match (${matches.map((m) => m.code).join(', ')}). ${this.pendingQuestion.prompt}`,
          'warning',
          this.pendingQuestion.prompt
        );
        return;
      }

      if (matches.length === 1) {
        this.activeClassId = matches[0].id;
        if (!cmd.templateQuery) {
          this.activeTemplateId = matches[0].defaultTemplateId;
        }
      } else {
        this.setFeedback('No matching class found.', 'error');
        return;
      }
    }

    if (cmd.templateQuery) {
      const tq = cmd.templateQuery.toLowerCase();
      const tpl = this.templates.find((t) => t.name.toLowerCase().includes(tq) || t.id.toLowerCase() === tq);
      if (tpl) {
        this.activeTemplateId = tpl.id;
      }
    }

    if (cmd.mode) {
      this.activeView = cmd.mode;
    } else if (cmd.templateQuery || this.activeView === 'templates' || this.activeView === 'assistant') {
      this.activeView = 'marks';
    }

    if (cmd.date) {
      this.activeDate = cmd.date;
    }

    const activeClass = this.getActiveClass();
    const activeTemplate = this.getActiveTemplate();
    this.pendingQuestion = null;

    if (this.activeView === 'attendance') {
      this.setFeedback(`Switched to ${activeClass.code} attendance (${formatShortDate(this.activeDate)}).`, 'info');
    } else if (this.activeView === 'notes') {
      this.setFeedback(`Opened ${activeClass.code} review notes.`, 'info');
    } else {
      this.setFeedback(`Opened ${activeClass.code}, ${activeClass.subject}, ${activeTemplate.name}.`, 'info');
    }
  }

  private writeDraftMark(roll: number, sectionId: string, value: number, isCorrection = false): void {
    const key = this.marksKey();
    if (!this.draftMarks[key]) {
      this.draftMarks[key] = {};
    }
    if (!this.draftMarks[key][roll]) {
      this.draftMarks[key][roll] = {};
    }
    this.draftMarks[key][roll][sectionId] = value;
    if (isCorrection) {
      this.changedMarkCells.add(`${roll}:${sectionId}`);
    }
  }

  private checkAbsentConflict(roll: number): boolean {
    const aKey = this.attendanceKey();
    const att = this.draftAttendance[aKey] ?? this.officialAttendance[aKey];
    if (att && att[roll] === 'absent') {
      this.conflictRolls.add(roll);
      return true;
    }
    this.conflictRolls.delete(roll);
    return false;
  }

  private computeStudentTotal(roll: number): number {
    const key = this.marksKey();
    const tpl = this.getActiveTemplate();
    const row = {
      ...(this.officialMarks[key]?.[roll] ?? {}),
      ...(this.draftMarks[key]?.[roll] ?? {}),
    };
    let total = 0;
    for (const sec of tpl.sections) {
      const val = row[sec.id];
      if (typeof val === 'number' && !Number.isNaN(val)) {
        total += val;
      }
    }
    return Math.round(total * 100) / 100;
  }

  private computeMaxTotal(): number {
    return this.getActiveTemplate().sections.reduce((acc, s) => acc + s.maxMarks, 0);
  }

  private handleMarks(cmd: Extract<VoiceCommand, { type: 'marks' }>): void {
    const activeClass = this.getActiveClass();
    const tpl = this.getActiveTemplate();

    let roll = cmd.roll && cmd.roll > 0 ? cmd.roll : null;
    if (roll === null && cmd.studentName) {
      const found = matchStudentByName(cmd.studentName, activeClass.students);
      if (found) roll = found.roll;
    }

    if (roll === null || !activeClass.students.some((s) => s.roll === roll)) {
      const targetLabel = cmd.studentName ? `Student "${cmd.studentName}"` : `Roll ${roll ?? '?'}`;
      this.setFeedback(`${targetLabel} was not found in ${activeClass.code}.`, 'error');
      return;
    }

    this.activeView = 'marks';
    this.pushUndo();
    this.lastRoll = roll;

    const student = activeClass.students.find((s) => s.roll === roll)!;
    const values = cmd.values ?? [];
    if (values.length === 0 && (!cmd.sectionUpdates || cmd.sectionUpdates.length === 0)) {
      this.pendingSectionQuery = null;
      this.setFeedback(
        `Selected Roll ${roll} (${student.name}). Say marks in order or name a section like "Long answers 20".`,
        'info'
      );
      return;
    }
    const flagged: string[] = [];

    values.forEach((val, idx) => {
      const sec = tpl.sections[idx];
      if (!sec) return;
      if (val < 0 || val > sec.maxMarks) {
        const suggested = Math.min(sec.maxMarks, Math.max(0, val > 10 && val % 10 === 0 ? Math.min(sec.maxMarks, val) : sec.maxMarks));
        this.unclearCells = this.unclearCells.filter((u) => !(u.roll === roll && u.sectionId === sec.id));
        this.unclearCells.push({
          roll: roll!,
          sectionId: sec.id,
          heardValue: val,
          suggestedValue: suggested,
          reason: `Max for ${sec.label} is ${sec.maxMarks} (heard ${val}).`,
        });
        this.writeDraftMark(roll!, sec.id, val, true);
        flagged.push(`${sec.label} max is ${sec.maxMarks}, heard ${val}`);
        this.pendingQuestion = {
          id: `q-${Date.now()}`,
          type: 'out_of_range',
          prompt: `${sec.label} max is ${sec.maxMarks}, heard ${val}. Did you mean ${suggested}?`,
          options: [
            { label: `Use ${suggested}`, commandText: 'yes' },
            { label: 'Keep unclear (?)', commandText: 'no' },
          ],
          context: { roll, sectionId: sec.id, suggestedValue: suggested },
        };
      } else {
        this.unclearCells = this.unclearCells.filter((u) => !(u.roll === roll && u.sectionId === sec.id));
        this.writeDraftMark(roll!, sec.id, val, false);
      }
    });

    if (cmd.sectionUpdates) {
      for (const upd of cmd.sectionUpdates) {
        const sec = this.matchSection(upd.sectionQuery, tpl.sections);
        if (sec) {
          this.writeDraftMark(roll, sec.id, upd.value, true);
        }
      }
    }

    const total = this.computeStudentTotal(roll);
    const maxTotal = this.computeMaxTotal();
    const hasConflict = this.checkAbsentConflict(roll);

    if (flagged.length > 0) {
      this.setFeedback(
        `Drafted Roll ${roll} (${student.name}). Check flagged cell: ${flagged[0]}.`,
        'warning',
        this.pendingQuestion?.prompt
      );
    } else if (hasConflict) {
      this.setFeedback(
        `Roll ${roll} (${student.name}) total ${total}/${maxTotal}. Warning: marked absent in current attendance.`,
        'warning'
      );
    } else {
      this.setFeedback(
        `Drafted Roll ${roll} (${student.name}): Total ${total}/${maxTotal}.`,
        'success',
        `Roll ${roll}, ${student.name}, total ${total} out of ${maxTotal}.`
      );
    }
  }

  private matchSection(query: string, sections: AssessmentSection[]): AssessmentSection | null {
    const q = query.toLowerCase().trim();
    for (const s of sections) {
      if (s.label.toLowerCase() === q || s.id === q) return s;
      if (s.aliases.some((a) => q.includes(a) || a.includes(q))) return s;
      if (s.label.toLowerCase().includes(q)) return s;
    }
    return null;
  }

  private handleCorrect(cmd: Extract<VoiceCommand, { type: 'correct' }>): void {
    const activeClass = this.getActiveClass();
    const tpl = this.getActiveTemplate();

    let roll = cmd.roll && cmd.roll > 0 ? cmd.roll : null;
    if (roll === null && cmd.studentName) {
      const found = matchStudentByName(cmd.studentName, activeClass.students);
      if (found) roll = found.roll;
    }
    if (roll === null) {
      roll = this.lastRoll;
    }

    if (roll === null) {
      this.setFeedback(
        cmd.studentName
          ? `Could not find student "${cmd.studentName}" in ${activeClass.code}.`
          : 'Which student or roll number should I update?',
        'warning'
      );
      return;
    }

    const section = this.matchSection(cmd.sectionQuery, tpl.sections);
    if (!section) {
      this.pendingQuestion = {
        id: `q-${Date.now()}`,
        type: 'missing_section',
        prompt: `Which section should be set to ${cmd.value} for Roll ${roll}?`,
        options: tpl.sections.map((s) => ({
          label: s.label,
          commandText: `Change roll ${roll} ${s.label} to ${cmd.value}`,
        })),
      };
      this.setFeedback(this.pendingQuestion.prompt, 'warning');
      return;
    }

    this.pushUndo();
    this.lastRoll = roll;
    this.activeView = 'marks';

    if (cmd.value < 0 || cmd.value > section.maxMarks) {
      const suggested = section.maxMarks;
      this.unclearCells = this.unclearCells.filter((u) => !(u.roll === roll && u.sectionId === section.id));
      this.unclearCells.push({
        roll,
        sectionId: section.id,
        heardValue: cmd.value,
        suggestedValue: suggested,
        reason: `Max for ${section.label} is ${section.maxMarks}.`,
      });
      this.writeDraftMark(roll, section.id, cmd.value, true);
      this.pendingQuestion = {
        id: `q-${Date.now()}`,
        type: 'out_of_range',
        prompt: `${section.label} max is ${section.maxMarks}, heard ${cmd.value}. Did you mean ${suggested}?`,
        options: [
          { label: `Use ${suggested}`, commandText: 'yes' },
          { label: 'Keep unclear (?)', commandText: 'no' },
        ],
        context: { roll, sectionId: section.id, suggestedValue: suggested },
      };
      this.setFeedback(this.pendingQuestion.prompt, 'warning');
      return;
    }

    this.unclearCells = this.unclearCells.filter((u) => !(u.roll === roll && u.sectionId === section.id));
    this.writeDraftMark(roll, section.id, cmd.value, true);
    const total = this.computeStudentTotal(roll);
    const maxTotal = this.computeMaxTotal();

    this.setFeedback(
      `Updated Roll ${roll} ${section.label} to ${cmd.value}. Total ${total}/${maxTotal}.`,
      'success',
      `Updated ${section.label} to ${cmd.value}. Total ${total} out of ${maxTotal}.`
    );
  }

  private handleAttendance(cmd: Extract<VoiceCommand, { type: 'attendance' }>): void {
    const activeClass = this.getActiveClass();
    if (cmd.date) this.activeDate = cmd.date;
    if (cmd.period) this.activePeriod = cmd.period;

    this.activeView = 'attendance';
    this.pushUndo();

    const key = this.attendanceKey();
    const base: AttendanceMap = deepClone(this.draftAttendance[key] ?? this.officialAttendance[key] ?? {});

    if (cmd.defaultStatus) {
      for (const s of activeClass.students) {
        base[s.roll] = cmd.defaultStatus;
        this.changedAttendanceRolls.add(s.roll);
      }
    }

    const invalidRolls: number[] = [];
    for (const ex of cmd.exceptions) {
      let targetRoll = ex.roll && ex.roll > 0 ? ex.roll : undefined;
      if (!targetRoll && ex.studentName) {
        const hit = matchStudentByName(ex.studentName, activeClass.students);
        if (hit) targetRoll = hit.roll;
      }
      if (!targetRoll || !activeClass.students.some((s) => s.roll === targetRoll)) {
        if (ex.roll) invalidRolls.push(ex.roll);
        continue;
      }
      base[targetRoll] = ex.status;
      this.changedAttendanceRolls.add(targetRoll);
    }

    this.draftAttendance[key] = base;

    const absentRolls = activeClass.students
      .filter((s) => base[s.roll] === 'absent')
      .map((s) => s.roll);
    const presentCount = activeClass.students.filter((s) => base[s.roll] === 'present').length;

    const absentPhrase =
      absentRolls.length === 0
        ? 'No students absent'
        : absentRolls.length === 1
          ? `Roll ${absentRolls[0]} absent`
          : `Rolls ${absentRolls.slice(0, -1).join(', ')} and ${absentRolls[absentRolls.length - 1]} absent`;

    const readback = `${absentPhrase}. ${presentCount} present. Save attendance?`;

    this.pendingQuestion = {
      id: `q-${Date.now()}`,
      type: 'confirm_attendance',
      prompt: readback,
      options: [
        { label: 'Confirm & Save', commandText: 'yes' },
        { label: 'Discard', commandText: 'no' },
      ],
    };

    if (invalidRolls.length > 0) {
      this.setFeedback(
        `${readback} (Ignored out-of-class roll ${invalidRolls.join(', ')})`,
        'warning',
        readback
      );
    } else {
      this.setFeedback(readback, 'info', readback);
    }
  }

  private handleNote(cmd: Extract<VoiceCommand, { type: 'note' }>): void {
    const activeClass = this.getActiveClass();
    this.activeView = 'notes';
    this.pushUndo();

    const rolls = new Set<number>(cmd.studentRolls ?? []);
    const names = new Set<string>(cmd.studentNames ?? []);

    // Match team members if team specified and text mentions first names
    if (cmd.teamNumber && names.size === 0) {
      const teamMembers = activeClass.students.filter((s) => s.team === cmd.teamNumber);
      for (const m of teamMembers) {
        const first = m.name.split(' ')[0].toLowerCase();
        if (cmd.text.toLowerCase().includes(first)) {
          rolls.add(m.roll);
          names.add(m.name);
        }
      }
    }

    const newNote: ReviewNote = {
      id: `note-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      classId: activeClass.id,
      teamNumber: cmd.teamNumber ?? null,
      reviewNumber: cmd.reviewNumber ?? 1,
      studentRolls: Array.from(rolls),
      studentNames: Array.from(names),
      text: cmd.text,
      date: this.activeDate,
      nextReviewDate: cmd.nextReviewDate,
      status: 'draft',
    };

    this.notes = [newNote, ...this.notes];
    const teamLabel = newNote.teamNumber ? `Team ${newNote.teamNumber}, ` : '';
    const nextLabel = newNote.nextReviewDate ? ` Next review: ${formatShortDate(newNote.nextReviewDate)}.` : '';
    this.setFeedback(
      `Drafted note for ${teamLabel}Review ${newNote.reviewNumber}.${nextLabel} Confirm to save.`,
      'info',
      `Drafted review ${newNote.reviewNumber} note.`
    );
  }

  private handleQuery(cmd: Extract<VoiceCommand, { type: 'query' }>): void {
    const activeClass = this.getActiveClass();
    this.activeView = 'notes';

    let subjectName = cmd.studentName;
    if (!subjectName) {
      // Find first student mentioned in rawQuery
      const qLower = cmd.rawQuery.toLowerCase();
      const found = activeClass.students.find((s) =>
        qLower.includes(s.name.split(' ')[0].toLowerCase())
      );
      if (found) subjectName = found.name;
    }

    const relevantNotes = this.notes.filter((n) => n.classId === activeClass.id);

    // Determine team context if student belongs to a team
    let teamNum = cmd.teamNumber ?? null;
    if (!teamNum && subjectName) {
      const stu = activeClass.students.find((s) => s.name.toLowerCase() === subjectName!.toLowerCase());
      if (stu?.team) teamNum = stu.team;
    }

    const scopedNotes = teamNum
      ? relevantNotes.filter((n) => n.teamNumber === teamNum)
      : relevantNotes;

    const maxReview = Math.max(3, ...scopedNotes.map((n) => n.reviewNumber));
    const entries: QueryContributionEntry[] = [];

    for (let r = 1; r <= maxReview; r++) {
      const notesInReview = scopedNotes.filter((n) => n.reviewNumber === r);
      const matching = notesInReview.filter((n) => {
        if (!subjectName) return true;
        const first = subjectName.split(' ')[0].toLowerCase();
        return (
          n.studentNames.some((sn) => sn.toLowerCase().includes(first)) ||
          n.text.toLowerCase().includes(first)
        );
      });

      if (matching.length > 0) {
        entries.push({
          reviewNumber: r,
          found: true,
          text: matching.map((m) => m.text).join(' '),
          date: matching[0].date,
          teamNumber: matching[0].teamNumber,
        });
      } else {
        entries.push({
          reviewNumber: r,
          found: false,
          text: subjectName
            ? `Review ${r} has no recorded note about ${subjectName.split(' ')[0]}.`
            : `Review ${r} has no recorded note.`,
          teamNumber: teamNum,
        });
      }
    }

    const foundCount = entries.filter((e) => e.found).length;
    const label = subjectName ? subjectName.split(' ')[0] : teamNum ? `Team ${teamNum}` : 'Student';
    const gapReviews = entries.filter((e) => !e.found).map((e) => `Review ${e.reviewNumber}`);
    const summary =
      gapReviews.length > 0
        ? `Found ${foundCount} recorded review(s) for ${label}. ${gapReviews.join(', ')} ha${gapReviews.length === 1 ? 's' : 've'} no recorded note about ${label}.`
        : `Found ${foundCount} recorded review(s) for ${label}.`;

    this.queryResult = {
      query: cmd.rawQuery,
      subjectName: label,
      entries,
      summary,
    };

    this.setFeedback(summary, 'info', summary);
  }

  private handleCreateTemplate(cmd: Extract<VoiceCommand, { type: 'create_template' }>): void {
    const cleanName = cmd.name.trim() || 'Custom Assessment';
    const rawSections = cmd.sections.filter((s) => s.label.trim() && s.maxMarks > 0);
    if (rawSections.length === 0) {
      this.setFeedback('Please specify at least one section name and max marks.', 'warning');
      return;
    }

    this.pushUndo();
    const sections: AssessmentSection[] = rawSections.map((s, idx) => {
      const label = s.label.trim();
      const id =
        label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `section-${idx + 1}`;
      return {
        id,
        label,
        maxMarks: s.maxMarks,
        aliases: [label.toLowerCase(), id.replace(/-/g, ' ')],
      };
    });

    const existing = this.templates.find(
      (t) => t.name.toLowerCase() === cleanName.toLowerCase()
    );
    const id =
      existing?.id ??
      (cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `template-${Date.now()}`);

    const newTemplate: AssessmentTemplate = { id, name: cleanName, sections };
    if (existing) {
      this.templates = this.templates.map((t) => (t.id === id ? newTemplate : t));
    } else {
      this.templates.push(newTemplate);
    }

    this.activeTemplateId = id;
    this.activeView = 'marks';
    const total = sections.reduce((acc, s) => acc + s.maxMarks, 0);
    const summary = sections.map((s) => `${s.label} ${s.maxMarks}`).join(', ');
    this.setFeedback(
      `Created template "${cleanName}" (${summary} · Total ${total}).`,
      'success',
      `Created template ${cleanName} with total ${total} marks.`
    );
  }

  private handleCreateClass(cmd: Extract<VoiceCommand, { type: 'create_class' }>): void {
    const cleanCode = cmd.code.trim();
    if (!cleanCode) {
      this.setFeedback('Please specify a class name, such as CSE-C or Class 5-A.', 'warning');
      return;
    }

    const cleanSubject = cmd.subject?.trim() || 'General';
    const existing = this.classes.find(
      (c) => c.code.toLowerCase().replace(/\s+/g, '') === cleanCode.toLowerCase().replace(/\s+/g, '') &&
        (!cmd.subject || c.subject.toLowerCase() === cleanSubject.toLowerCase())
    );

    if (existing) {
      this.activeClassId = existing.id;
      this.activeView = 'marks';
      this.pendingQuestion = null;
      this.setFeedback(`Opened existing class ${existing.displayName}.`, 'info');
      return;
    }

    const idBase = `${cleanCode}-${cleanSubject}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const id = this.classes.some((c) => c.id === idBase) ? `${idBase}-${Date.now()}` : idBase || `class-${Date.now()}`;

    const students =
      cmd.studentNames && cmd.studentNames.length > 0
        ? cmd.studentNames.map((name, idx) => ({ roll: idx + 1, name: name.trim() }))
        : cmd.studentCount && cmd.studentCount > 0
          ? Array.from({ length: Math.min(120, cmd.studentCount) }, (_, idx) => ({
              roll: idx + 1,
              name: `Student ${idx + 1}`,
            }))
          : [];

    const newClass: ClassGroup = {
      id,
      code: cleanCode,
      subject: cleanSubject,
      displayName: `${cleanCode} · ${cleanSubject}`,
      students,
      defaultTemplateId: this.activeTemplateId || this.templates[0]?.id || 'internal-2',
    };

    this.classes.push(newClass);
    this.activeClassId = newClass.id;
    this.activeView = 'marks';
    this.lastRoll = null;
    this.pendingQuestion = null;
    this.setFeedback(
      students.length > 0
        ? `Created class ${newClass.displayName} with ${students.length} students.`
        : `Created class ${newClass.displayName}. Dictate student names ("Roll 1 Akhila", "Add students ...") or import a CSV roster.`,
      'success',
      students.length > 0
        ? `Created class ${cleanCode}, ${cleanSubject}, with ${students.length} students.`
        : `Created empty class ${cleanCode} for ${cleanSubject}. You can dictate student names or import a CSV.`
    );
  }

  private handleAddStudents(cmd: Extract<VoiceCommand, { type: 'add_students' }>): void {
    const activeClass = this.getActiveClass();
    const names = cmd.studentNames.map((n) => n.trim()).filter(Boolean);
    if (names.length === 0) {
      this.setFeedback('Please provide one or more student names to add.', 'warning');
      return;
    }
    const added: Array<{ roll: number; name: string }> = [];
    for (const name of names) {
      const placeholder = activeClass.students.find((s) => /^Student \d+$/i.test(s.name));
      if (placeholder) {
        placeholder.name = name;
        added.push({ roll: placeholder.roll, name });
      } else {
        const nextRoll = activeClass.students.reduce((max, s) => Math.max(max, s.roll), 0) + 1;
        const stu = { roll: nextRoll, name };
        activeClass.students.push(stu);
        added.push(stu);
      }
    }
    activeClass.students.sort((a, b) => a.roll - b.roll);
    this.activeView = 'marks';
    this.setFeedback(
      `Added ${added.length} student(s) to ${activeClass.code}: ${added.map((s) => `${s.name} (Roll ${s.roll})`).join(', ')}.`,
      'success'
    );
  }

  private handleSetStudent(cmd: Extract<VoiceCommand, { type: 'set_student' }>): void {
    this.handleSetStudents({ type: 'set_students', entries: [{ roll: cmd.roll, name: cmd.name }] });
  }

  private handleSetStudents(cmd: Extract<VoiceCommand, { type: 'set_students' }>): void {
    const activeClass = this.getActiveClass();
    const valid = cmd.entries
      .map((e) => ({ roll: Math.trunc(e.roll), name: e.name.trim() }))
      .filter((e) => e.roll > 0 && e.name.length > 0);
    if (valid.length === 0) {
      this.setFeedback('Please specify a valid roll number and student name.', 'warning');
      return;
    }
    for (const entry of valid) {
      const existing = activeClass.students.find((s) => s.roll === entry.roll);
      if (existing) {
        existing.name = entry.name;
      } else {
        activeClass.students.push({ roll: entry.roll, name: entry.name });
      }
    }
    activeClass.students.sort((a, b) => a.roll - b.roll);
    this.activeView = 'marks';
    const summary =
      valid.length === 1
        ? `Set Roll ${valid[0].roll} to ${valid[0].name} in ${activeClass.code}.`
        : `Updated ${valid.length} student(s) in ${activeClass.code}.`;
    this.setFeedback(summary, 'success', summary);
  }

  public setStudentName(roll: number, name: string): RegisterSnapshot {
    const trimmed = name.trim();
    if (!trimmed) return this.getModel();
    this.handleSetStudent({ type: 'set_student', roll, name: trimmed });
    return this.getModel();
  }

  private handleCreateProjectGroups(cmd: Extract<VoiceCommand, { type: 'create_project_groups' }>): void {
    const activeClass = this.getActiveClass();
    if (activeClass.students.length === 0) {
      this.setFeedback(
        `Add students to ${activeClass.code} first before forming project groups.`,
        'warning'
      );
      return;
    }

    if (
      cmd.teamNumber &&
      cmd.teamNumber > 0 &&
      ((cmd.studentRolls && cmd.studentRolls.length > 0) ||
        (cmd.studentNames && cmd.studentNames.length > 0))
    ) {
      const assigned: string[] = [];
      for (const roll of cmd.studentRolls ?? []) {
        const stu = activeClass.students.find((s) => s.roll === roll);
        if (stu) {
          stu.team = cmd.teamNumber;
          assigned.push(stu.name);
        }
      }
      for (const name of cmd.studentNames ?? []) {
        const stu = matchStudentByName(name, activeClass.students);
        if (stu) {
          stu.team = cmd.teamNumber;
          if (!assigned.includes(stu.name)) assigned.push(stu.name);
        }
      }
      this.activeView = 'notes';
      if (assigned.length > 0) {
        this.setFeedback(
          `Assigned ${assigned.join(', ')} to Team ${cmd.teamNumber} in ${activeClass.code}. Add a review note below.`,
          'success',
          `Assigned ${assigned.join(', ')} to Team ${cmd.teamNumber}.`
        );
      } else {
        this.setFeedback(`No matching students found in ${activeClass.code} for Team ${cmd.teamNumber}.`, 'warning');
      }
      return;
    }

    const groupSize = Math.max(2, Math.min(20, Math.trunc(cmd.groupSize ?? 4)));
    activeClass.students.sort((a, b) => a.roll - b.roll);
    activeClass.students.forEach((student, idx) => {
      student.team = Math.floor(idx / groupSize) + 1;
    });
    const teamCount = Math.ceil(activeClass.students.length / groupSize);
    this.activeView = 'notes';
    this.setFeedback(
      `Grouped ${activeClass.students.length} students in ${activeClass.code} into ${teamCount} project team(s) of up to ${groupSize}. Pick a team to add a review.`,
      'success',
      `Created ${teamCount} project teams of ${groupSize} students in ${activeClass.code}.`
    );
  }

  public groupStudentsBySize(groupSize: number): RegisterSnapshot {
    this.handleCreateProjectGroups({ type: 'create_project_groups', groupSize });
    return this.getModel();
  }

  public importStudents(students: Array<{ roll: number; name: string; team?: number }>): RegisterSnapshot {
    const activeClass = this.getActiveClass();
    const clean = students
      .map((s) => ({
        roll: Math.trunc(s.roll),
        name: s.name.trim(),
        ...(s.team ? { team: s.team } : {}),
      }))
      .filter((s) => s.roll > 0 && s.name.length > 0);
    if (clean.length === 0) {
      this.setFeedback('No valid student rows found in the CSV file.', 'warning');
      return this.getModel();
    }
    for (const incoming of clean) {
      const existing = activeClass.students.find((s) => s.roll === incoming.roll);
      if (existing) {
        existing.name = incoming.name;
        if (incoming.team) existing.team = incoming.team;
      } else {
        activeClass.students.push(incoming);
      }
    }
    activeClass.students.sort((a, b) => a.roll - b.roll);
    this.activeView = 'marks';
    this.setFeedback(
      `Imported ${clean.length} student(s) into ${activeClass.code} (${activeClass.students.length} total).`,
      'success'
    );
    return this.getModel();
  }

  public getSavedSheetsSummary(): Array<{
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
  }> {
    const items: Array<{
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
    }> = [];

    const markKeys = new Set([
      ...Object.keys(this.officialMarks),
      ...Object.keys(this.draftMarks),
    ]);
    for (const k of markKeys) {
      const [classId, templateId] = k.split('::');
      const cls = this.classes.find((c) => c.id === classId);
      const tpl = this.templates.find((t) => t.id === templateId);
      if (!cls || !tpl) continue;
      const recordedRolls = new Set([
        ...Object.keys(this.officialMarks[k] ?? {}),
        ...Object.keys(this.draftMarks[k] ?? {}),
      ]);
      const draftCount = Object.keys(this.draftMarks[k] ?? {}).length;
      items.push({
        key: k,
        kind: 'marks',
        classId,
        className: cls.displayName,
        title: `${cls.code} · ${tpl.name}`,
        detail: `${recordedRolls.size} student row(s) recorded`,
        templateId,
        hasDraft: draftCount > 0,
      });
    }

    const attKeys = new Set([
      ...Object.keys(this.officialAttendance),
      ...Object.keys(this.draftAttendance),
    ]);
    for (const k of attKeys) {
      const [classId, date, periodStr] = k.split('::');
      const cls = this.classes.find((c) => c.id === classId);
      if (!cls) continue;
      const period = Number(periodStr) || 1;
      const map = this.draftAttendance[k] ?? this.officialAttendance[k] ?? {};
      const absentCount = Object.values(map).filter((v) => v === 'absent').length;
      items.push({
        key: k,
        kind: 'attendance',
        classId,
        className: cls.displayName,
        title: `${cls.code} Attendance · ${date} (P${period})`,
        detail: `${Object.keys(map).length} marked · ${absentCount} absent`,
        date,
        period,
        hasDraft: Boolean(this.draftAttendance[k]),
      });
    }

    return items;
  }

  public setMarkCell(roll: number, sectionId: string, value: number | null): RegisterSnapshot {
    const tpl = this.getActiveTemplate();
    const sec = tpl.sections.find((s) => s.id === sectionId);
    if (!sec) return this.getModel();

    this.pushUndo();
    const key = this.marksKey();
    if (!this.draftMarks[key]) {
      this.draftMarks[key] = {};
    }
    if (!this.draftMarks[key][roll]) {
      this.draftMarks[key][roll] = {};
    }
    this.draftMarks[key][roll][sectionId] = value;
    this.changedMarkCells.add(`${roll}:${sectionId}`);
    this.lastRoll = roll;

    if (value !== null && (value < 0 || value > sec.maxMarks)) {
      this.unclearCells = this.unclearCells.filter((u) => !(u.roll === roll && u.sectionId === sectionId));
      this.unclearCells.push({
        roll,
        sectionId,
        heardValue: value,
        suggestedValue: Math.min(sec.maxMarks, Math.max(0, value)),
        reason: `Max for ${sec.label} is ${sec.maxMarks}.`,
      });
    } else {
      this.unclearCells = this.unclearCells.filter((u) => !(u.roll === roll && u.sectionId === sectionId));
    }

    this.checkAbsentConflict(roll);
    const total = this.computeStudentTotal(roll);
    this.setFeedback(`Drafted Roll ${roll} ${sec.label}. Total ${total}/${this.computeMaxTotal()}.`, 'info');
    return this.getModel();
  }

  public toggleAttendanceCell(roll: number, status?: AttendanceStatus): RegisterSnapshot {
    this.pushUndo();
    const key = this.attendanceKey();
    if (!this.draftAttendance[key]) {
      const base: AttendanceMap = deepClone(this.officialAttendance[key] ?? {});
      for (const s of this.getActiveClass().students) {
        if (!base[s.roll]) base[s.roll] = 'present';
      }
      this.draftAttendance[key] = base;
    }

    const current = this.draftAttendance[key][roll] ?? 'present';
    const next: AttendanceStatus =
      status ?? (current === 'present' ? 'absent' : current === 'absent' ? 'late' : 'present');
    this.draftAttendance[key][roll] = next;
    this.changedAttendanceRolls.add(roll);
    this.setFeedback(`Roll ${roll} marked ${next} (draft).`, 'info');
    return this.getModel();
  }

  public markAllAttendance(status: AttendanceStatus): RegisterSnapshot {
    this.pushUndo();
    const key = this.attendanceKey();
    const nextMap: AttendanceMap = {};
    for (const s of this.getActiveClass().students) {
      nextMap[s.roll] = status;
      this.changedAttendanceRolls.add(s.roll);
    }
    this.draftAttendance[key] = nextMap;
    this.setFeedback(`Drafted all students as ${status}. Confirm to save.`, 'info');
    return this.getModel();
  }

  public addManualNote(params: {
    teamNumber: number | null;
    reviewNumber: number;
    studentRoll?: number | null;
    text: string;
    nextReviewDate?: string;
  }): RegisterSnapshot {
    this.pushUndo();
    const activeClass = this.getActiveClass();
    const student = params.studentRoll
      ? activeClass.students.find((s) => s.roll === params.studentRoll)
      : undefined;

    const newNote: ReviewNote = {
      id: `note-${Date.now()}`,
      classId: activeClass.id,
      teamNumber: params.teamNumber,
      reviewNumber: params.reviewNumber,
      studentRolls: student ? [student.roll] : [],
      studentNames: student ? [student.name] : [],
      text: params.text.trim(),
      date: this.activeDate,
      nextReviewDate: params.nextReviewDate || undefined,
      status: 'draft',
    };
    this.notes = [newNote, ...this.notes];
    this.setFeedback(`Drafted note for Review ${params.reviewNumber}. Confirm to save.`, 'info');
    return this.getModel();
  }

  public runNotesQuery(query: string): RegisterSnapshot {
    const activeClass = this.getActiveClass();
    const cmds = parseUtterance(query, activeClass.students);
    const qCmd = cmds.find((c) => c.type === 'query');
    if (qCmd) {
      this.handleQuery(qCmd as Extract<VoiceCommand, { type: 'query' }>);
    } else {
      this.handleQuery({ type: 'query', rawQuery: query });
    }
    return this.getModel();
  }

  public clearQueryResult(): RegisterSnapshot {
    this.queryResult = null;
    return this.getModel();
  }

  public updateTemplate(updated: AssessmentTemplate): RegisterSnapshot {
    const idx = this.templates.findIndex((t) => t.id === updated.id);
    if (idx >= 0) {
      this.templates[idx] = deepClone(updated);
    } else {
      this.templates.push(deepClone(updated));
      this.activeTemplateId = updated.id;
    }
    this.setFeedback(`Updated template "${updated.name}".`, 'success');
    return this.getModel();
  }

  public confirmAllDrafts(): RegisterSnapshot {
    // Commit marks drafts by merging edited cells into officialMarks
    for (const [key, map] of Object.entries(this.draftMarks)) {
      if (!this.officialMarks[key]) {
        this.officialMarks[key] = {};
      }
      for (const [rollStr, draftRow] of Object.entries(map)) {
        const roll = Number(rollStr);
        this.officialMarks[key][roll] = {
          ...(this.officialMarks[key][roll] ?? {}),
          ...deepClone(draftRow),
        };
      }
    }
    this.draftMarks = {};
    this.changedMarkCells.clear();

    // Commit attendance drafts
    for (const [key, map] of Object.entries(this.draftAttendance)) {
      this.officialAttendance[key] = deepClone(map);
    }
    this.draftAttendance = {};
    this.changedAttendanceRolls.clear();

    // Commit draft notes
    let savedNotesCount = 0;
    this.notes = this.notes.map((n) => {
      if (n.status === 'draft') {
        savedNotesCount++;
        return { ...n, status: 'official' };
      }
      return n;
    });

    this.pendingQuestion = null;
    this.setFeedback(
      savedNotesCount > 0
        ? 'All drafts confirmed and saved to official register.'
        : 'Saved changes to official register.',
      'success',
      'Saved to official register.'
    );
    return this.getModel();
  }

  public discardAllDrafts(): RegisterSnapshot {
    this.draftMarks = {};
    this.draftAttendance = {};
    this.changedMarkCells.clear();
    this.changedAttendanceRolls.clear();
    this.unclearCells = [];
    this.notes = this.notes.filter((n) => n.status === 'official');
    this.pendingQuestion = null;
    this.setFeedback('Discarded all unconfirmed drafts.', 'info');
    return this.getModel();
  }

  public undo(): RegisterSnapshot {
    const frame = this.undoStack.pop();
    if (!frame) {
      this.setFeedback('Nothing left to undo.', 'warning');
      return this.getModel();
    }
    this.activeClassId = frame.activeClassId;
    this.activeView = frame.activeView;
    this.activeTemplateId = frame.activeTemplateId;
    this.activeDate = frame.activeDate;
    this.activePeriod = frame.activePeriod;
    this.draftMarks = frame.draftMarks;
    this.draftAttendance = frame.draftAttendance;
    this.notes = frame.notes;
    this.changedMarkCells = new Set(frame.changedMarkCells);
    this.changedAttendanceRolls = new Set(frame.changedAttendanceRolls);
    this.unclearCells = frame.unclearCells;
    this.lastRoll = frame.lastRoll;
    this.pendingQuestion = null;
    this.setFeedback('Reverted last change.', 'info');
    return this.getModel();
  }

  public exportCsv(): string {
    const activeClass = this.getActiveClass();
    if (this.activeView === 'attendance') {
      const key = this.attendanceKey();
      const map = this.draftAttendance[key] ?? this.officialAttendance[key] ?? {};
      const lines = ['Roll,Student Name,Date,Period,Status'];
      for (const s of activeClass.students) {
        const status = map[s.roll] ?? 'unmarked';
        lines.push(`${s.roll},"${s.name.replace(/"/g, '""')}",${this.activeDate},${this.activePeriod},${status}`);
      }
      return lines.join('\n');
    }

    const tpl = this.getActiveTemplate();
    const key = this.marksKey();
    const officialMap = this.officialMarks[key] ?? {};
    const draftMap = this.draftMarks[key] ?? {};
    const headers = [
      'Roll',
      'Student Name',
      ...tpl.sections.map((s) => `${s.label} (${s.maxMarks})`),
      `Total (${this.computeMaxTotal()})`,
    ];
    const lines = [headers.map((h) => `"${h}"`).join(',')];
    for (const s of activeClass.students) {
      const row = { ...(officialMap[s.roll] ?? {}), ...(draftMap[s.roll] ?? {}) };
      const vals = tpl.sections.map((sec) => (row[sec.id] ?? '') as string | number);
      const total = this.computeStudentTotal(s.roll);
      lines.push([s.roll, `"${s.name.replace(/"/g, '""')}"`, ...vals, total].join(','));
    }
    return lines.join('\n');
  }

  public persist(): PersistedEngineBlob {
    return {
      version: 1,
      activeClassId: this.activeClassId,
      activeView: this.activeView,
      activeTemplateId: this.activeTemplateId,
      activeDate: this.activeDate,
      activePeriod: this.activePeriod,
      classes: deepClone(this.classes),
      templates: deepClone(this.templates),
      officialMarks: deepClone(this.officialMarks),
      draftMarks: deepClone(this.draftMarks),
      officialAttendance: deepClone(this.officialAttendance),
      draftAttendance: deepClone(this.draftAttendance),
      notes: deepClone(this.notes),
      changedMarkCells: Array.from(this.changedMarkCells),
      changedAttendanceRolls: Array.from(this.changedAttendanceRolls),
      unclearCells: deepClone(this.unclearCells),
      lastRoll: this.lastRoll,
    };
  }

  public restore(blob: Partial<PersistedEngineBlob>): RegisterSnapshot {
    if (!blob || blob.version !== 1) return this.getModel();
    if (blob.classes && blob.classes.length > 0) this.classes = deepClone(blob.classes);
    if (blob.activeClassId && this.classes.some((c) => c.id === blob.activeClassId)) {
      this.activeClassId = blob.activeClassId;
    }
    if (blob.activeView) this.activeView = blob.activeView;
    if (blob.templates && blob.templates.length > 0) this.templates = deepClone(blob.templates);
    if (blob.activeTemplateId) this.activeTemplateId = blob.activeTemplateId;
    if (blob.activeDate) this.activeDate = blob.activeDate;
    if (typeof blob.activePeriod === 'number') this.activePeriod = blob.activePeriod;
    if (blob.officialMarks) this.officialMarks = deepClone(blob.officialMarks);
    if (blob.draftMarks) this.draftMarks = deepClone(blob.draftMarks);
    if (blob.officialAttendance) this.officialAttendance = deepClone(blob.officialAttendance);
    if (blob.draftAttendance) this.draftAttendance = deepClone(blob.draftAttendance);
    if (blob.notes) this.notes = deepClone(blob.notes);
    if (blob.changedMarkCells) this.changedMarkCells = new Set(blob.changedMarkCells);
    if (blob.changedAttendanceRolls) this.changedAttendanceRolls = new Set(blob.changedAttendanceRolls);
    if (blob.unclearCells) this.unclearCells = deepClone(blob.unclearCells);
    if (blob.lastRoll !== undefined) this.lastRoll = blob.lastRoll;
    return this.getModel();
  }

  public resetDemoData(): RegisterSnapshot {
    this.classes = deepClone(SEED_CLASSES);
    this.templates = deepClone(SEED_TEMPLATES);
    this.activeClassId = 'cse-b';
    this.activeView = 'marks';
    this.activeTemplateId = 'internal-2';
    this.activeDate = DEFAULT_DATE;
    this.activePeriod = DEFAULT_PERIOD;
    this.officialMarks = createSeedMarks();
    this.draftMarks = {};
    this.officialAttendance = createSeedAttendance();
    this.draftAttendance = {};
    this.notes = deepClone(SEED_NOTES);
    this.changedMarkCells.clear();
    this.changedAttendanceRolls.clear();
    this.unclearCells = [];
    this.conflictRolls.clear();
    this.undoStack = [];
    this.lastRoll = null;
    this.pendingQuestion = null;
    this.queryResult = null;
    this.setFeedback('Reset to synthetic demo register data.', 'info');
    return this.getModel();
  }

  public getModel(): RegisterSnapshot {
    const activeClass = this.getActiveClass();
    const activeTemplate = this.getActiveTemplate();
    const mKey = this.marksKey();
    const aKey = this.attendanceKey();

    const officialMarks = deepClone(this.officialMarks[mKey] ?? {});
    const draftMarks = deepClone(this.draftMarks[mKey] ?? {});
    const officialAttendance = deepClone(this.officialAttendance[aKey] ?? {});
    const draftAttendance = deepClone(this.draftAttendance[aKey] ?? {});

    // Compute past attendance note per student (excluding active date/period)
    const pastAttendanceSummary: Record<number, string> = {};
    for (const [k, map] of Object.entries(this.officialAttendance)) {
      if (k === aKey || !k.startsWith(`${activeClass.id}::`)) continue;
      const [, dateStr] = k.split('::');
      for (const [rollStr, st] of Object.entries(map)) {
        if (st === 'absent') {
          const r = Number(rollStr);
          pastAttendanceSummary[r] = `${formatShortDate(dateStr)}: Absent`;
        }
      }
    }

    const draftNotesCount = this.notes.filter((n) => n.status === 'draft').length;
    const draftCount =
      this.changedMarkCells.size +
      Object.keys(this.draftMarks).reduce((acc, k) => acc + Object.keys(this.draftMarks[k]).length, 0) +
      Object.keys(this.draftAttendance).length +
      draftNotesCount;

    const hasDrafts =
      Object.keys(this.draftMarks).length > 0 ||
      Object.keys(this.draftAttendance).length > 0 ||
      draftNotesCount > 0;

    return {
      activeClassId: this.activeClassId,
      activeView: this.activeView,
      activeTemplateId: this.activeTemplateId,
      activeDate: this.activeDate,
      activePeriod: this.activePeriod,
      classes: deepClone(this.classes),
      templates: deepClone(this.templates),
      activeClass: deepClone(activeClass),
      activeTemplate: deepClone(activeTemplate),
      officialMarks,
      draftMarks,
      changedMarkCells: Array.from(this.changedMarkCells),
      unclearCells: deepClone(this.unclearCells),
      conflictRolls: Array.from(this.conflictRolls),
      officialAttendance,
      draftAttendance,
      changedAttendanceRolls: Array.from(this.changedAttendanceRolls),
      pastAttendanceSummary,
      notes: deepClone(this.notes.filter((n) => n.classId === activeClass.id)),
      queryResult: deepClone(this.queryResult),
      hasDrafts,
      draftCount,
      canUndo: this.undoStack.length > 0,
      lastRoll: this.lastRoll,
      pendingQuestion: deepClone(this.pendingQuestion),
      feedback: deepClone(this.feedback),
    };
  }
}
