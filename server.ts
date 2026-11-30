import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const INTERPRET_MODEL = 'gemini-4-hydrogen';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const LIVE_MODEL = 'gemini-3.8-live';

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

function createAiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Nested tool declaration for /api/chat
const applyRegisterCommandsTool: FunctionDeclaration = {
  name: 'applyRegisterCommands',
  description:
    'Executes one or more classroom register actions on the live spreadsheet grid.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      commands: {
        type: Type.ARRAY,
        description: 'Array of register command objects to execute in order.',
        items: {
          type: Type.OBJECT,
          properties: {
            type: { type: Type.STRING },
            classQuery: { type: Type.STRING },
            subjectQuery: { type: Type.STRING },
            mode: { type: Type.STRING },
            templateQuery: { type: Type.STRING },
            roll: { type: Type.NUMBER },
            studentName: { type: Type.STRING },
            values: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            sectionQuery: { type: Type.STRING },
            value: { type: Type.NUMBER },
            defaultStatus: { type: Type.STRING },
            exceptions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  roll: { type: Type.NUMBER },
                  studentName: { type: Type.STRING },
                  status: { type: Type.STRING },
                },
              },
            },
            teamNumber: { type: Type.NUMBER },
            reviewNumber: { type: Type.NUMBER },
            studentNames: { type: Type.ARRAY, items: { type: Type.STRING } },
            text: { type: Type.STRING },
            nextReviewDate: { type: Type.STRING },
            rawQuery: { type: Type.STRING },
            name: { type: Type.STRING },
            code: { type: Type.STRING },
            subject: { type: Type.STRING },
            studentCount: { type: Type.NUMBER },
            groupSize: { type: Type.NUMBER },
            studentRolls: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  maxMarks: { type: Type.NUMBER },
                },
              },
            },
          },
          required: ['type'],
        },
      },
    },
    required: ['commands'],
  },
};

function parseSectionsSpec(spec: string): Array<{ label: string; maxMarks: number }> {
  const parts = spec
    .split(/,|;|\band\b/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const sections: Array<{ label: string; maxMarks: number }> = [];
  for (const item of parts) {
    const numMatch = item.match(/(\d+(?:\.\d+)?)\s*(?:marks?)?\s*$/i) || item.match(/(\d+(?:\.\d+)?)/);
    const maxMarks = numMatch ? Number(numMatch[1]) : 0;
    const label = item
      .replace(/\b(?:max|marks?|of|for|out of)\b/gi, ' ')
      .replace(/\d+(?:\.\d+)?/g, '')
      .replace(/[:()-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (maxMarks > 0) {
      sections.push({
        label: label || `Section ${sections.length + 1}`,
        maxMarks,
      });
    }
  }
  return sections;
}

// Flat, simple FunctionDeclarations for Gemini 3.8 Live API reliability
const LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'open_register',
    description: 'Open or switch the active class, subject, assessment template, or register view (marks, attendance, notes).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        className: { type: Type.STRING, description: 'e.g. CSE-B, CSE-A, Class 4-B' },
        subject: { type: Type.STRING, description: 'e.g. Data Structures, Mathematics' },
        mode: { type: Type.STRING, description: 'marks | attendance | notes' },
        template: { type: Type.STRING, description: 'e.g. Internal 2, Internal 1, Unit Test 1' },
      },
    },
  },
  {
    name: 'enter_marks',
    description: 'Enter marks across sections for a student by roll number or name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        roll: { type: Type.NUMBER, description: 'Student roll number' },
        studentName: { type: Type.STRING, description: 'Student name if roll is not given' },
        scores: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
          description: 'Scores in section order',
        },
      },
      required: ['scores'],
    },
  },
  {
    name: 'update_single_mark',
    description: 'Set or correct a single assessment section score (e.g. Short Answers, Long Answers, Project / Lab) for a roll number.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        roll: { type: Type.NUMBER, description: 'Student roll number' },
        studentName: { type: Type.STRING, description: 'Student name if roll is not given' },
        sectionName: { type: Type.STRING, description: 'e.g. Short Answers, Long Answers, Project / Lab' },
        score: { type: Type.NUMBER, description: 'Numeric mark value' },
      },
      required: ['sectionName', 'score'],
    },
  },
  {
    name: 'mark_attendance',
    description: 'Draft attendance for the active class by marking everyone present/absent with exceptions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        defaultStatus: { type: Type.STRING, description: 'present | absent' },
        absentRolls: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
          description: 'Roll numbers to mark absent',
        },
        presentRolls: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
          description: 'Roll numbers to mark present',
        },
      },
    },
  },
  {
    name: 'add_review_note',
    description: 'Draft a dated review observation note for a team or student.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        teamNumber: { type: Type.NUMBER },
        reviewNumber: { type: Type.NUMBER },
        studentName: { type: Type.STRING },
        noteText: { type: Type.STRING },
        nextReviewDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['noteText'],
    },
  },
  {
    name: 'query_reviews',
    description: 'Search review notes for a student or team and report recorded contributions and missing review gaps.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        studentName: { type: Type.STRING },
        teamNumber: { type: Type.NUMBER },
        question: { type: Type.STRING },
      },
      required: ['question'],
    },
  },
  {
    name: 'create_template',
    description: 'Create or update a custom assessment template with named sections and max marks (e.g. Lab Exam with Code 30, Viva 20).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        templateName: { type: Type.STRING, description: 'Name of the assessment template, e.g. Lab Exam or Mid Term' },
        sectionsSpec: {
          type: Type.STRING,
          description: 'Comma-separated sections with max marks, e.g. "Code 30, Viva 20" or "Quiz 10, Theory 40"',
        },
      },
      required: ['templateName', 'sectionsSpec'],
    },
  },
  {
    name: 'create_class',
    description: 'Create a new class register (e.g. CSE-C Data Structures with 25 students, or Class 5-A Science with Aarav, Diya, Kabir).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        code: { type: Type.STRING, description: 'Class code or name, e.g. CSE-C or Class 5-A' },
        subject: { type: Type.STRING, description: 'Subject name, e.g. Data Structures or Science' },
        studentCount: { type: Type.NUMBER, description: 'Number of numbered students if no names given' },
        studentNamesSpec: {
          type: Type.STRING,
          description: 'Optional comma-separated student names, e.g. "Aarav, Diya, Kabir"',
        },
      },
      required: ['code'],
    },
  },
  {
    name: 'add_students',
    description: 'Add new students by name to the currently active class.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        studentNamesSpec: {
          type: Type.STRING,
          description: 'Comma-separated student names to add, e.g. "Riya Kapoor, Devansh Mehta"',
        },
      },
      required: ['studentNamesSpec'],
    },
  },
  {
    name: 'set_student',
    description: 'Set or rename one or more students by roll number (e.g. "Roll 1 Akhila" or "Change student 1 name to Akhila" or batch "1: Akhila, 2: Aarav"). NEVER use enter_marks for student names.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        roll: { type: Type.NUMBER, description: 'Roll number (1, 2, 3...) when setting one student' },
        studentName: { type: Type.STRING, description: 'Student full name when setting one student' },
        entriesSpec: {
          type: Type.STRING,
          description: 'Optional batch list of roll and name pairs, e.g. "1: Akhila, 2: Aarav, 3: Diya"',
        },
      },
    },
  },
  {
    name: 'create_project_groups',
    description: 'Create project groups of N students (e.g. 4 students per group) in the active class, or assign specific students to a project team so the teacher can add review notes.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        groupSize: { type: Type.NUMBER, description: 'Number of students per project team (e.g. 4)' },
        teamNumber: { type: Type.NUMBER, description: 'Optional specific team number when assigning named students' },
        studentNamesSpec: {
          type: Type.STRING,
          description: 'Optional comma-separated student names or rolls when assigning to a specific team',
        },
      },
    },
  },
  {
    name: 'end_call',
    description: 'Disconnect the Live Voice Assistant ONLY when the user explicitly requests to end/stop the call, hang up, or says goodbye/bye. NEVER call this for questions or phrases like "what is on the call" or "who is on the call".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: { type: Type.STRING, description: 'Explicit goodbye or end-call request spoken by the teacher' },
      },
    },
  },
  {
    name: 'register_action',
    description: 'Save/confirm drafts, undo the last change, discard drafts, or answer yes/no to a prompt.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'save | undo | discard | yes | no' },
      },
      required: ['action'],
    },
  },
];

function convertLiveToolCallToCommands(name: string, args: Record<string, unknown> = {}): unknown[] {
  switch (name) {
    case 'open_register':
      return [
        {
          type: 'open',
          classQuery: args.className,
          subjectQuery: args.subject,
          mode: args.mode,
          templateQuery: args.template,
        },
      ];
    case 'enter_marks':
      return [
        {
          type: 'marks',
          roll: typeof args.roll === 'number' && args.roll > 0 ? args.roll : null,
          studentName: args.studentName ? String(args.studentName) : undefined,
          values: Array.isArray(args.scores) ? args.scores : [],
        },
      ];
    case 'update_single_mark':
      return [
        {
          type: 'correct',
          roll: typeof args.roll === 'number' && args.roll > 0 ? args.roll : null,
          studentName: args.studentName ? String(args.studentName) : undefined,
          sectionQuery: String(args.sectionName ?? ''),
          value: Number(args.score ?? 0),
        },
      ];
    case 'mark_attendance': {
      const exceptions: Array<{ roll: number; status: string }> = [];
      if (Array.isArray(args.absentRolls)) {
        for (const r of args.absentRolls) {
          if (typeof r === 'number') exceptions.push({ roll: r, status: 'absent' });
        }
      }
      if (Array.isArray(args.presentRolls)) {
        for (const r of args.presentRolls) {
          if (typeof r === 'number') exceptions.push({ roll: r, status: 'present' });
        }
      }
      return [
        {
          type: 'attendance',
          defaultStatus: args.defaultStatus,
          exceptions,
        },
      ];
    }
    case 'add_review_note':
      return [
        {
          type: 'note',
          teamNumber: typeof args.teamNumber === 'number' ? args.teamNumber : null,
          reviewNumber: typeof args.reviewNumber === 'number' ? args.reviewNumber : 1,
          studentNames: args.studentName ? [String(args.studentName)] : [],
          text: String(args.noteText ?? ''),
          nextReviewDate: args.nextReviewDate ? String(args.nextReviewDate) : undefined,
        },
      ];
    case 'query_reviews':
      return [
        {
          type: 'query',
          studentName: args.studentName ? String(args.studentName) : undefined,
          teamNumber: typeof args.teamNumber === 'number' ? args.teamNumber : null,
          rawQuery: String(args.question ?? ''),
        },
      ];
    case 'create_template': {
      const name = String(args.templateName ?? args.name ?? 'Custom Assessment').trim();
      const sections = Array.isArray(args.sections)
        ? (args.sections as Array<{ label?: unknown; maxMarks?: unknown }>)
            .map((s) => ({
              label: String(s.label ?? '').trim(),
              maxMarks: Number(s.maxMarks ?? 0),
            }))
            .filter((s) => s.label && s.maxMarks > 0)
        : parseSectionsSpec(String(args.sectionsSpec ?? ''));
      if (!name || sections.length === 0) return [];
      return [{ type: 'create_template', name, sections }];
    }
    case 'create_class': {
      const code = String(args.code ?? '').trim();
      if (!code) return [];
      const namesRaw = String(args.studentNamesSpec ?? '');
      const studentNames = namesRaw
        ? namesRaw
            .split(/,|;|\band\b/i)
            .map((s) => s.trim())
            .filter((s) => s.length >= 2)
        : undefined;
      return [
        {
          type: 'create_class',
          code,
          subject: args.subject ? String(args.subject).trim() : undefined,
          studentCount: typeof args.studentCount === 'number' && args.studentCount > 0 ? args.studentCount : undefined,
          studentNames,
        },
      ];
    }
    case 'add_students': {
      const namesRaw = String(args.studentNamesSpec ?? '');
      const studentNames = namesRaw
        .split(/,|;|\band\b/i)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);
      if (studentNames.length === 0) return [];
      return [{ type: 'add_students', studentNames }];
    }
    case 'set_student': {
      const entries: Array<{ roll: number; name: string }> = [];
      if (typeof args.roll === 'number' && args.roll > 0 && args.studentName) {
        entries.push({ roll: args.roll, name: String(args.studentName).trim() });
      }
      const spec = String(args.entriesSpec ?? '').trim();
      if (spec) {
        for (const part of spec.split(/,|;/)) {
          const m = part.trim().match(/^(\d+)\s*[:.-]?\s+(.+)$/);
          if (m) {
            entries.push({ roll: Number(m[1]), name: m[2].trim() });
          }
        }
      }
      if (entries.length === 0) return [];
      return [{ type: 'set_students', entries }];
    }
    case 'create_project_groups': {
      const teamNumber = typeof args.teamNumber === 'number' && args.teamNumber > 0 ? args.teamNumber : undefined;
      const spec = String(args.studentNamesSpec ?? '').trim();
      if (teamNumber && spec) {
        const parts = spec.split(/,|;|\band\b/i).map((s) => s.trim()).filter(Boolean);
        const studentRolls: number[] = [];
        const studentNames: string[] = [];
        for (const p of parts) {
          const num = Number(p.replace(/^roll\s*/i, ''));
          if (!Number.isNaN(num) && Number.isInteger(num) && num > 0) {
            studentRolls.push(num);
          } else if (p.length >= 2) {
            studentNames.push(p);
          }
        }
        return [{ type: 'create_project_groups', teamNumber, studentRolls, studentNames }];
      }
      const groupSize = typeof args.groupSize === 'number' && args.groupSize >= 2 ? args.groupSize : 4;
      return [{ type: 'create_project_groups', groupSize }];
    }
    case 'end_call':
      return [{ type: 'end_call' }];
    case 'register_action': {
      const act = String(args.action ?? 'save').toLowerCase();
      if (['save', 'undo', 'discard', 'yes', 'no'].includes(act)) {
        return [{ type: act }];
      }
      return [];
    }
    default:
      return [];
  }
}

const app = express();
app.use(express.json({ limit: '15mb' }));

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'register-store.json');
const PITCH_DECK_PDF = path.resolve(__dirname, 'docs', 'SayRoll_Pitch_Deck.pdf');

app.get('/SayRoll_Pitch_Deck.pdf', (_req, res) => {
  if (!fs.existsSync(PITCH_DECK_PDF)) {
    res.status(404).send('Pitch deck PDF not found.');
    return;
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="SayRoll_Pitch_Deck.pdf"');
  res.sendFile(PITCH_DECK_PDF);
});

app.get('/api/config', (_req, res) => {
  res.json({
    llm: Boolean(process.env.GEMINI_API_KEY),
    model: INTERPRET_MODEL,
    storePath: 'data/register-store.json',
  });
});

app.get('/api/store', async (_req, res) => {
  try {
    if (!fs.existsSync(STORE_FILE)) {
      res.json({ ok: true, blob: null, path: 'data/register-store.json' });
      return;
    }
    const raw = await fs.promises.readFile(STORE_FILE, 'utf-8');
    const blob = JSON.parse(raw);
    res.json({ ok: true, blob, path: 'data/register-store.json' });
  } catch {
    res.json({ ok: true, blob: null, path: 'data/register-store.json' });
  }
});

app.put('/api/store', async (req, res) => {
  const blob = req.body;
  if (!blob || typeof blob !== 'object' || blob.version !== 1) {
    res.status(400).json({ ok: false, error: 'Invalid register store payload.' });
    return;
  }
  try {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    await fs.promises.writeFile(STORE_FILE, JSON.stringify(blob, null, 2), 'utf-8');
    res.json({ ok: true, savedAt: new Date().toISOString(), path: 'data/register-store.json' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to write register store.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.delete('/api/store', async (_req, res) => {
  try {
    if (fs.existsSync(STORE_FILE)) {
      await fs.promises.unlink(STORE_FILE);
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: 'Failed to clear register store.' });
  }
});

app.post('/api/interpret', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(200).json({
      ok: false,
      keyNotSet: true,
      message: 'Key not set. Add GEMINI_API_KEY in Settings > Secrets to use AI interpret mode.',
    });
    return;
  }

  const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
  if (!transcript) {
    res.status(400).json({ ok: false, error: 'Transcript is required.' });
    return;
  }

  try {
    const ai = createAiClient(apiKey);
    const contextInfo = req.body?.context ? JSON.stringify(req.body.context) : '{}';

    const response = await ai.models.generateContent({
      model: INTERPRET_MODEL,
      contents: `Active register context: ${contextInfo}\nTeacher utterance: "${transcript}"`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You convert an Indian school or college teacher voice or typed utterance for SayRoll into structured register commands. ' +
          'Use the active register context JSON to see available classes, templates, sections, and student names. ' +
          'Return a JSON array of command objects using only these types: ' +
          'open (classQuery, subjectQuery, mode: marks|attendance|notes, templateQuery), ' +
          'marks (roll, studentName, values array of numbers in section order), ' +
          'correct (roll, studentName, sectionQuery, value), ' +
          'attendance (defaultStatus: present|absent|late, exceptions array of {roll, studentName, status}), ' +
          'note (teamNumber, reviewNumber, studentNames, text, nextReviewDate YYYY-MM-DD), ' +
          'query (studentName, teamNumber, rawQuery), ' +
          'create_template (name, sections array of {label, maxMarks}), ' +
          'create_class (code, subject, studentCount, studentNames array of strings), ' +
          'add_students (studentNames array of strings), ' +
          'set_student (roll, name), ' +
          'create_project_groups (groupSize, optional teamNumber, optional studentNames/studentRolls), ' +
          'end_call (ONLY on explicit hang up/goodbye), undo, save, discard, yes, no, answer (text). ' +
          'CRITICAL: Never return marks for conversational complaints or when renaming a student ("change student 1 name to Akhila" -> set_student). Only return marks when explicit exam scores are given.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              type: { type: Type.STRING },
              classQuery: { type: Type.STRING },
              subjectQuery: { type: Type.STRING },
              mode: { type: Type.STRING },
              templateQuery: { type: Type.STRING },
              roll: { type: Type.NUMBER },
              studentName: { type: Type.STRING },
              values: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              sectionQuery: { type: Type.STRING },
              value: { type: Type.NUMBER },
              defaultStatus: { type: Type.STRING },
              exceptions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    roll: { type: Type.NUMBER },
                    studentName: { type: Type.STRING },
                    status: { type: Type.STRING },
                  },
                },
              },
              teamNumber: { type: Type.NUMBER },
              reviewNumber: { type: Type.NUMBER },
              studentNames: { type: Type.ARRAY, items: { type: Type.STRING } },
              studentRolls: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              text: { type: Type.STRING },
              nextReviewDate: { type: Type.STRING },
              rawQuery: { type: Type.STRING },
              name: { type: Type.STRING },
              code: { type: Type.STRING },
              subject: { type: Type.STRING },
              studentCount: { type: Type.NUMBER },
              groupSize: { type: Type.NUMBER },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    maxMarks: { type: Type.NUMBER },
                  },
                },
              },
            },
            required: ['type'],
          },
        },
      },
    });

    const rawText = (response.text ?? '[]').trim();
    const commands = JSON.parse(rawText);
    res.json({ ok: true, commands });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini interpret request failed.';
    res.status(502).json({ ok: false, error: message });
  }
});

app.post('/api/transcribe', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(200).json({
      ok: false,
      keyNotSet: true,
      message: 'Key not set. Add GEMINI_API_KEY to transcribe recorded audio with Gemini.',
    });
    return;
  }

  const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
  const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/webm';
  if (!audioBase64) {
    res.status(400).json({ ok: false, error: 'Audio data is required.' });
    return;
  }

  try {
    const ai = createAiClient(apiKey);
    const response = await ai.models.generateContent({
      model: TRANSCRIBE_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
          {
            text: 'Transcribe this teacher classroom speech verbatim in English or romanised Hindi/Telugu. Preserve roll numbers, numeric marks, and Indian student names accurately.',
          },
        ],
      },
    });

    const transcript = (response.text ?? '').trim();
    res.json({ ok: true, transcript });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Audio transcription failed.';
    res.status(502).json({ ok: false, error: message });
  }
});

app.post('/api/chat', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(200).json({
      ok: false,
      keyNotSet: true,
      message: 'Key not set. Add GEMINI_API_KEY in Settings > Secrets to chat with the Gemini Assistant.',
    });
    return;
  }

  const requestedModel = typeof req.body?.model === 'string' ? req.body.model : INTERPRET_MODEL;
  const model = ALLOWED_CHAT_MODELS.has(requestedModel) ? requestedModel : INTERPRET_MODEL;
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  const registerContext = typeof req.body?.registerContext === 'string' ? req.body.registerContext : '{}';

  if (history.length === 0) {
    res.status(400).json({ ok: false, error: 'Chat history is required.' });
    return;
  }

  try {
    const ai = createAiClient(apiKey);
    const contents = history.map((msg: { role?: string; text?: string }) => ({
      role: msg.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(msg.text ?? '') }],
    }));

    const systemInstruction =
      'You are the SayRoll Teaching Assistant for Indian school and college teachers. ' +
      'Help the teacher inspect marks, attendance, and review notes, answer questions concisely, and call applyRegisterCommands whenever they ask you to enter marks (by roll or student name), correct scores, switch classes, mark attendance, draft review notes, create a custom assessment template (create_template), create a project group template of N students per team (create_project_groups with groupSize), create a new class (create_class), add students (add_students), rename/set a student by roll (set_student with roll and name), or save drafts. ' +
      'Never use em dashes in your replies. ' +
      `Current live register state JSON:\n${registerContext}`;

    const config: Record<string, unknown> = {
      systemInstruction,
      tools: [{ functionDeclarations: [applyRegisterCommandsTool] }],
    };
    if (model === 'gemini-4-hydrogen') {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }

    const response = await ai.models.generateContent({
      model,
      contents,
      config,
    });

    const functionCalls = response.functionCalls ?? [];
    const extractedCommands: unknown[] = [];
    for (const call of functionCalls) {
      if (call.name === 'applyRegisterCommands' && Array.isArray(call.args?.commands)) {
        extractedCommands.push(...call.args.commands);
      }
    }

    let replyText = (response.text ?? '').trim();
    if (!replyText && extractedCommands.length > 0) {
      replyText = `Applied ${extractedCommands.length} register update(s) from your request.`;
    }

    res.json({
      ok: true,
      model,
      reply: replyText,
      commands: extractedCommands,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Chat request failed.';
    res.status(502).json({ ok: false, error: message });
  }
});

async function startServer() {
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);

  // WebSocket bridge for Gemini Live API (gemini-3.8-live) with flat tool calling + turn fallback
  const wss = new WebSocketServer({ server, path: '/ws/live' });

  wss.on('connection', async (clientWs) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      clientWs.send(
        JSON.stringify({
          error: 'Key not set. Add GEMINI_API_KEY in Settings > Secrets for Live Voice Assistant.',
        })
      );
      clientWs.close();
      return;
    }

    const ai = createAiClient(apiKey);
    let liveSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
    let turnInputTranscript = '';
    let turnHadToolCall = false;

    try {
      liveSession = await ai.live.connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
          tools: [{ functionDeclarations: LIVE_TOOLS }],
          systemInstruction:
            'You are SayRoll Live Assistant helping an Indian teacher speak in English (or Hindi/Telugu words) to fill a live classroom register grid. ' +
            'Use the current register state JSON provided in conversation turns to see every student (roll + full name), available classes, and templates. ' +
            'NEVER call enter_marks or update_single_mark unless the teacher explicitly gives numeric exam marks or scores. If the teacher is naming or renaming students ("roll number 1 Akhila", "change student 1 name to Akhila", or listing 10-20 roll/name pairs), ALWAYS call set_student or add_students instead of enter_marks. ' +
            'When creating a new class without a specified student count or names, do not invent dummy students; tell the teacher they can dictate names ("Roll 1 Akhila" or "Add students ...") or click Import CSV. ' +
            'Teachers can create custom assessment templates (create_template) OR create project group templates (create_project_groups with groupSize, e.g. 4 students per group, then add team reviews via add_review_note). ' +
            'ONLY call end_call when the user explicitly asks to end/stop the call, hang up, or says goodbye/bye. NEVER call end_call when the word "call" appears in a question like "what is on the call?" or general conversation. ' +
            'CRITICAL RULE: You MUST invoke the appropriate tool (open_register, enter_marks, update_single_mark, mark_attendance, add_review_note, query_reviews, create_template, create_project_groups, create_class, add_students, set_student, end_call, register_action) BEFORE claiming any action was performed on the register.',
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== 1) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              turnInputTranscript += ' ' + content.inputTranscription.text;
              clientWs.send(
                JSON.stringify({ inputTranscript: content.inputTranscription.text })
              );
            }

            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: content.outputTranscription.text })
              );
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }

            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }

            if (message.toolCall?.functionCalls && message.toolCall.functionCalls.length > 0) {
              turnHadToolCall = true;
              const converted = message.toolCall.functionCalls.map((fc) => ({
                id: fc.id,
                name: fc.name,
                commands: convertLiveToolCallToCommands(
                  fc.name ?? '',
                  (fc.args as Record<string, unknown>) ?? {}
                ),
              }));
              clientWs.send(JSON.stringify({ toolCalls: converted }));
            }

            if (content?.turnComplete) {
              const finalInput = turnInputTranscript.trim();
              if (finalInput && !turnHadToolCall) {
                clientWs.send(JSON.stringify({ fallbackUtterance: finalInput }));
              }
              turnInputTranscript = '';
              turnHadToolCall = false;
            }
          },
          onerror: () => {
            if (clientWs.readyState === 1) {
              clientWs.send(JSON.stringify({ error: 'Live session encountered a stream error.' }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === 1) {
              clientWs.close();
            }
          },
        },
      });

      clientWs.send(JSON.stringify({ ready: true }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to Gemini Live API.';
      if (clientWs.readyState === 1) {
        clientWs.send(JSON.stringify({ error: msg }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
          toolResponses?: Array<{
            id?: string;
            name?: string;
            response: Record<string, unknown>;
          }>;
        };
        if (msg.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (Array.isArray(msg.toolResponses) && msg.toolResponses.length > 0) {
          liveSession.sendToolResponse({
            functionResponses: msg.toolResponses,
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      try {
        liveSession?.close();
      } catch {
        // Ignore
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SayRoll server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
