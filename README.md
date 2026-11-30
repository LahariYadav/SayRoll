# SayRoll

SayRoll is an editable classroom register grid that teachers can fill by speaking, chatting with a Live Voice Assistant, typing commands, or tapping cells directly. Speech and AI commands always write to a live draft first, keeping untouched saved records labeled **Saved** and committing changes to the official register only when the teacher confirms.

## Implemented Features

- **Marks Register (`src/components/MarksGrid.tsx`)**: Pinned Roll, Student, Total, and Status columns, tap-to-edit numeric cells, inline student name editing, CSV roster upload, live total calculation, edited cell highlights, out-of-range `?` flags, and absent-student conflict warnings.
- **Attendance Register (`src/components/AttendanceGrid.tsx`)**: Date and period tracking, prior absence log, bulk All Present / All Absent buttons, read-back confirmation prompts, and support for English plus romanised Hindi and Telugu attendance phrases.
- **Review Notes & Project Groups (`src/components/NotesPanel.tsx`)**: Group active class students into project teams of N students (for example, 4 per team), draft dated review observations with next-review dates, and query a student's contributions across reviews while surfacing missing review gaps.
- **Assessment & Project Group Templates (`src/components/TemplateEditor.tsx`)**: Customize assessment sections and max marks, create templates via voice or UI, and apply Project Group Templates to organize student teams for reviews.
- **Saved Sheets & Local Storage (`src/components/SavedSheetsModal.tsx`, `server.ts`)**: Persists classes, templates, official/draft marks, attendance, and notes to browser `localStorage` and local server JSON (`data/register-store.json` via `/api/store`), with CSV and JSON backup downloads.
- **Zero-Key Default (`src/lib/parser.ts`, `src/lib/engine.ts`)**: Starts and runs all core register workflows without a `.env` file or API keys.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Docker

```bash
docker compose up --build
```

Open `http://localhost:3000`. No `.env` file or API keys are required to start and see the main SayRoll screen.

## Tests

```bash
npm test
```

## Dependencies & Zero-Key Fallbacks

- **Deterministic Rule-Based Parser (default, no key needed)**: Handles spoken numbers (`"twenty-three"`, `"fourteen point five"`), homophone roll numbers (`"roll to"`), filler words, romanised Hindi/Telugu attendance phrases (`"baaki sab present"`, `"chutti"`, `"andaru present"`, `"raledu"`), fuzzy name matching, class/template/project-group creation, and multi-clause utterances.
- **Browser Web Speech API**: Powers the quick mic button in Chrome and Edge. When unsupported, teachers can use typed commands or tap-to-edit cells.
- **Optional Google Gemini Features (`GEMINI_API_KEY`)**: When `GEMINI_API_KEY` is configured, SayRoll enables Live Voice Assistant (`gemini-3.8-live` over `/ws/live`), Register Chat Assistant (`/api/chat`), AI Interpret (`/api/interpret`), and Audio Transcription (`/api/transcribe`). Without `GEMINI_API_KEY`, `/api/config` returns `llm: false` and AI-only controls show a `"Key not set"` notice while rule-based voice/text commands and manual editing keep working.

## Environment Variables

See `.env.example` for optional variables (`GEMINI_API_KEY`, `PORT`, `APP_URL`).
