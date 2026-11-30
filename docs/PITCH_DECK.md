# SayRoll Pitch Deck (Text Version)

## Slide 1: SayRoll
SayRoll: Voice-First Editable Classroom Register for Teachers in India
Speak marks, attendance, project groups, and review notes into a live draft register, verify at a glance, and confirm to save.

## Slide 2: Problem & Solution
Problem:
- Teachers in Indian schools and colleges spend hours copying marks, calling roll numbers, and tracking project reviews across paper registers and rigid spreadsheets.
- Voice-only tools feel risky when a misheard number silently overwrites official student marks.

Solution (Built in SayRoll):
- Editable spreadsheet register (Marks, Attendance, Review Notes, Templates, Assistant) built around draft-first safety: every voice or AI edit is staged as a draft with changed cells highlighted, untouched saved rows remain Saved, and nothing becomes official until the teacher confirms.
- Supports spoken numbers ("twenty-three", "fourteen point five"), homophones ("roll to"), student name lookup, romanised Hindi/Telugu attendance phrases ("baaki sab present", "roll 5 chutti", "andaru present"), inline cell editing, and CSV roster import/export.
- Includes custom Assessment Templates (sections + max marks) and Project Group Templates (e.g., 4 students per team) connected directly to dated team review notes and cross-review contribution queries.

## Slide 3: Who It Is For & Market Size
Target Users:
- Primary users: Engineering, degree-college, and K-12 teachers in India managing 25 to 60+ students per section across continuous internals, practical labs, project reviews, and period-wise attendance.
- Addressable market in India:
  - ~9.5 million+ school teachers nationwide (UDISE+).
  - ~1.5 million+ higher-education faculty across ~1,100+ universities and ~45,000+ colleges (AISHE).
  - Initial beachhead: ~300,000+ engineering and CS/STEM lab instructors who regularly run internal assessments (short/long/lab sections), period attendance, and 4-member student project reviews.

## Slide 4: Dependencies & Cost / Availability Fallbacks
SayRoll separates core register operations from optional paid AI services so classrooms never lock up if keys expire or APIs cost too much:

1. Built-in Rule-Based Parser & Register Engine (`src/lib/parser.ts`, `src/lib/engine.ts`):
   - Dependency: None (zero external API calls, runs locally in TypeScript/JavaScript).
   - Storage: Browser `localStorage` plus local Express disk persistence (`data/register-store.json` via `/api/store`), with CSV and JSON backup export.

2. Browser Web Speech API (`SpeechRecognition`):
   - Dependency: Chrome/Edge client-side speech engine (zero API cost).
   - If unavailable or offline: Quick mic displays a clear notice; teachers keep full functionality via typed commands and tap-to-edit cells.

3. Optional Google Gemini API (`@google/genai` in `server.ts`):
   - Powers Live Voice Assistant (`gemini-3.8-live` over `/ws/live`), Register Chat Assistant (`POST /api/chat`), AI Interpret (`POST /api/interpret`), and Audio Transcription (`POST /api/transcribe`).
   - Cost/Outage Mitigation: SayRoll runs out of the box with zero keys. If `GEMINI_API_KEY` is missing, hits quota limits, or gets costly, AI features display "Key not set" / fallback notices and route back to the deterministic local rule-based parser and manual grid with zero data loss.

## Slide 5: Launch Plan
Phase 1 (Weeks 1-4): Campus Pilot
- Onboard 15 to 25 engineering and degree-college faculty (starting with CSE Data Structures and project-review courses) via one-click CSV roster import and zero-cost rule-based / Docker deployment.
- Measure time saved per 30-student register session and refine regional speech phrases.

Phase 2 (Months 2-3): Department Expansion
- Roll out shared Assessment Templates and Project Group Templates across full college departments so faculty reuse standard Internal 1/2, Lab Exam, and 4-student project review structures.
- Distribute self-hosted Docker compose bundles for departments wanting local server JSON persistence without per-seat cloud bills.

Phase 3 (Months 4-6): Sustainable Growth
- Keep core rule-based, CSV, and manual register tools free for individual teachers; offer optional institution-sponsored Gemini Live Voice Assistant tiers for hands-free live classroom grading.
