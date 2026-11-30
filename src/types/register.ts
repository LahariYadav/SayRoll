export type WorkspaceView = 'marks' | 'attendance' | 'notes' | 'templates' | 'assistant';

export type AttendanceStatus = 'present' | 'absent' | 'late';

export interface Student {
  roll: number;
  name: string;
  team?: number;
}

export interface AssessmentSection {
  id: string;
  label: string;
  maxMarks: number;
  aliases: string[];
}

export interface AssessmentTemplate {
  id: string;
  name: string;
  sections: AssessmentSection[];
}

export interface ClassGroup {
  id: string;
  code: string; // e.g., "CSE-B"
  subject: string; // e.g., "Data Structures"
  displayName: string; // e.g., "CSE-B · Data Structures"
  students: Student[];
  defaultTemplateId: string;
}

export type MarksMap = Record<number, Record<string, number | null>>;
export type AttendanceMap = Record<number, AttendanceStatus>;

export interface UnclearCell {
  roll: number;
  sectionId: string;
  heardValue: number;
  suggestedValue: number;
  reason: string;
}

export interface ReviewNote {
  id: string;
  classId: string;
  teamNumber: number | null;
  reviewNumber: number;
  studentRolls: number[];
  studentNames: string[];
  text: string;
  date: string; // ISO YYYY-MM-DD
  nextReviewDate?: string;
  status: 'official' | 'draft';
}

export interface QueryContributionEntry {
  reviewNumber: number;
  found: boolean;
  text: string;
  date?: string;
  teamNumber?: number | null;
}

export interface NotesQueryResult {
  query: string;
  subjectName: string;
  entries: QueryContributionEntry[];
  summary: string;
}

export type PendingQuestionType =
  | 'class_choice'
  | 'confirm_attendance'
  | 'out_of_range'
  | 'ambiguous_roll'
  | 'missing_section'
  | 'confirm_save';

export interface PendingOption {
  label: string;
  commandText: string;
}

export interface PendingQuestion {
  id: string;
  type: PendingQuestionType;
  prompt: string;
  options: PendingOption[];
  context?: Record<string, unknown>;
}

export type VoiceCommand =
  | {
      type: 'open';
      classQuery?: string;
      subjectQuery?: string;
      mode?: 'marks' | 'attendance' | 'notes';
      templateQuery?: string;
      date?: string;
      period?: number;
    }
  | {
      type: 'marks';
      roll: number | null;
      studentName?: string;
      values?: number[];
      sectionUpdates?: Array<{ sectionQuery: string; value: number }>;
    }
  | {
      type: 'correct';
      roll?: number | null;
      studentName?: string;
      sectionQuery: string;
      value: number;
    }
  | {
      type: 'attendance';
      defaultStatus?: AttendanceStatus;
      exceptions: Array<{
        roll?: number;
        studentName?: string;
        status: AttendanceStatus;
      }>;
      date?: string;
      period?: number;
    }
  | {
      type: 'note';
      teamNumber?: number | null;
      reviewNumber?: number | null;
      studentNames?: string[];
      studentRolls?: number[];
      text: string;
      nextReviewDate?: string;
    }
  | {
      type: 'query';
      studentName?: string;
      teamNumber?: number | null;
      rawQuery: string;
    }
  | {
      type: 'create_template';
      name: string;
      sections: Array<{ label: string; maxMarks: number }>;
    }
  | {
      type: 'create_class';
      code: string;
      subject?: string;
      studentCount?: number;
      studentNames?: string[];
    }
  | {
      type: 'add_students';
      studentNames: string[];
    }
  | {
      type: 'set_student';
      roll: number;
      name: string;
    }
  | {
      type: 'set_students';
      entries: Array<{ roll: number; name: string }>;
    }
  | {
      type: 'create_project_groups';
      groupSize?: number;
      teamNumber?: number;
      studentNames?: string[];
      studentRolls?: number[];
    }
  | { type: 'end_call' }
  | { type: 'undo' }
  | { type: 'save' }
  | { type: 'discard' }
  | { type: 'yes' }
  | { type: 'no' }
  | { type: 'answer'; text: string };

export interface EngineFeedback {
  message: string;
  speakText?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  timestamp: number;
}

export interface RegisterSnapshot {
  activeClassId: string;
  activeView: WorkspaceView;
  activeTemplateId: string;
  activeDate: string;
  activePeriod: number;
  classes: ClassGroup[];
  templates: AssessmentTemplate[];
  activeClass: ClassGroup;
  activeTemplate: AssessmentTemplate;
  // Marks for active class + template
  officialMarks: MarksMap;
  draftMarks: MarksMap;
  changedMarkCells: string[]; // `${roll}:${sectionId}`
  unclearCells: UnclearCell[];
  conflictRolls: number[];
  // Attendance for active class + date + period
  officialAttendance: AttendanceMap;
  draftAttendance: AttendanceMap;
  changedAttendanceRolls: number[];
  pastAttendanceSummary: Record<number, string>; // e.g., roll -> "27 Nov: Absent"
  // Notes
  notes: ReviewNote[];
  queryResult: NotesQueryResult | null;
  // Workflow state
  hasDrafts: boolean;
  draftCount: number;
  canUndo: boolean;
  lastRoll: number | null;
  pendingQuestion: PendingQuestion | null;
  feedback: EngineFeedback;
}
