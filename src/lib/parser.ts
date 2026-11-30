import type { AssessmentTemplate, AttendanceStatus, ClassGroup, Student, VoiceCommand } from '../types/register';

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  won: 1,
  two: 2,
  to: 2,
  too: 2,
  three: 3,
  tree: 3,
  four: 4,
  for: 4,
  fore: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  ate: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
};

const ORDINAL_WORDS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
};

const MONTHS: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

const FILLERS = new Set(['uh', 'um', 'umm', 'uhh', 'hmm', 'please', 'kindly', 'like', 'basically', 'so']);

const SECTION_KEYWORDS = [
  'short answers',
  'short answer',
  'long answers',
  'long answer',
  'project lab',
  'project / lab',
  'written exam',
  'oral and mental',
  'part a',
  'part b',
  'part c',
  'section a',
  'section b',
  'section c',
  'short',
  'long',
  'project',
  'lab',
  'practical',
  'quiz',
  'mcq',
  'objective',
  'midterm',
  'theory',
  'written',
  'oral',
  'mental',
  'worksheet',
  'viva',
  'code',
];

const COMMAND_STOPWORDS = new Set([
  'roll',
  'rolls',
  'number',
  'marks',
  'mark',
  'score',
  'scores',
  'long',
  'short',
  'answer',
  'answers',
  'project',
  'lab',
  'practical',
  'written',
  'exam',
  'oral',
  'mental',
  'worksheet',
  'quiz',
  'viva',
  'code',
  'change',
  'update',
  'correct',
  'fix',
  'make',
  'set',
  'open',
  'switch',
  'show',
  'load',
  'view',
  'class',
  'section',
  'part',
  'for',
  'with',
  'from',
  'into',
  'that',
  'this',
  'team',
  'review',
  'present',
  'absent',
  'late',
  'everyone',
  'all',
  'except',
  'start',
  'select',
  'pick',
  'choose',
  'give',
  'enter',
  'got',
  'out',
  'total',
  'create',
  'new',
  'add',
  'template',
  'student',
  'students',
  'attendance',
  'notes',
  'note',
  'please',
  'actually',
  'call',
  'end',
  'bye',
  'goodbye',
  'subject',
]);

export function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, "'")
    .trim();
}

export function stripFillers(text: string): string {
  let cleaned = text
    .replace(
      /^(?:hey\s+(?:there|assistant|register)[,!\s]+)?(?:can\s+you\s+please|could\s+you\s+please|can\s+you|could\s+you|would\s+you|will\s+you|i\s+want\s+to|i\s+need\s+to|i'd\s+like\s+to|let's|lets|please\s+can\s+you)\s+/i,
      ''
    )
    .trim();

  cleaned = cleaned
    .split(/\s+/)
    .filter((w) => !FILLERS.has(w.toLowerCase().replace(/[.,!?]/g, '')))
    .join(' ')
    .trim();

  return cleaned;
}

export function parseSpokenNumberToken(text: string): number | null {
  const cleaned = text
    .toLowerCase()
    .replace(/-/g, ' ')
    .replace(/[.,!?:;]/g, ' ')
    .trim();
  if (!cleaned) return null;

  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    return parseFloat(cleaned);
  }

  // Handle decimal like "fourteen point five" or "14 point 5"
  const pointParts = cleaned.split(/\bpoint\b/);
  if (pointParts.length === 2) {
    const whole = parseSpokenNumberToken(pointParts[0]);
    const fracRaw = pointParts[1].trim();
    if (whole !== null && fracRaw) {
      const fracWords = fracRaw.split(/\s+/);
      let fracDigits = '';
      for (const fw of fracWords) {
        if (/^\d+$/.test(fw)) {
          fracDigits += fw;
        } else if (fw in NUMBER_WORDS && NUMBER_WORDS[fw] < 10) {
          fracDigits += String(NUMBER_WORDS[fw]);
        }
      }
      if (fracDigits) {
        return parseFloat(`${whole}.${fracDigits}`);
      }
    }
  }

  const tokens = cleaned.split(/\s+/);
  const total = 0;
  let current = 0;
  let matchedAny = false;

  for (const tok of tokens) {
    if (tok === 'and') continue;
    if (/^\d+$/.test(tok)) {
      current += parseInt(tok, 10);
      matchedAny = true;
    } else if (tok in ORDINAL_WORDS) {
      current += ORDINAL_WORDS[tok];
      matchedAny = true;
    } else if (tok in NUMBER_WORDS) {
      const val = NUMBER_WORDS[tok];
      if (val === 100) {
        current = (current || 1) * 100;
      } else {
        current += val;
      }
      matchedAny = true;
    } else {
      return null;
    }
  }

  if (!matchedAny) return null;
  return total + current;
}

/**
 * Extracts all numeric values (digits, decimals, or spoken number phrases like "twenty-three",
 * "fourteen point five", "ten") in order from a fragment of speech.
 */
export function extractNumberList(fragment: string): number[] {
  const normalized = fragment
    .toLowerCase()
    .replace(/[-]/g, ' ')
    .replace(/[:,]/g, ' , ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = normalized.split(' ');
  const results: number[] = [];
  let i = 0;

  const isNumWord = (w: string) =>
    /^\d+(\.\d+)?$/.test(w) || w in NUMBER_WORDS || w in ORDINAL_WORDS || w === 'point';

  while (i < words.length) {
    const w = words[i].replace(/[.;!?]/g, '');
    if (w === ',' || !isNumWord(w)) {
      i++;
      continue;
    }

    // Check for decimal "X point Y"
    if (
      i + 2 < words.length &&
      words[i + 1] === 'point' &&
      isNumWord(words[i + 2].replace(/[.;!?]/g, ''))
    ) {
      const whole = parseSpokenNumberToken(w);
      const frac = parseSpokenNumberToken(words[i + 2].replace(/[.;!?]/g, ''));
      if (whole !== null && frac !== null) {
        results.push(parseFloat(`${whole}.${frac}`));
        i += 3;
        continue;
      }
    }

    // Check for compound tens + ones ("twenty three", "twenty-one")
    const val = NUMBER_WORDS[w];
    if (
      val !== undefined &&
      val >= 20 &&
      val < 100 &&
      val % 10 === 0 &&
      i + 1 < words.length
    ) {
      const nextClean = words[i + 1].replace(/[.;!?]/g, '');
      const nextVal = NUMBER_WORDS[nextClean];
      if (nextVal !== undefined && nextVal >= 1 && nextVal <= 9) {
        if (
          i + 3 < words.length &&
          words[i + 2] === 'point' &&
          isNumWord(words[i + 3].replace(/[.;!?]/g, ''))
        ) {
          const frac = parseSpokenNumberToken(words[i + 3].replace(/[.;!?]/g, ''));
          if (frac !== null) {
            results.push(parseFloat(`${val + nextVal}.${frac}`));
            i += 4;
            continue;
          }
        }
        results.push(val + nextVal);
        i += 2;
        continue;
      }
    }

    const single = parseSpokenNumberToken(w);
    if (single !== null) {
      results.push(single);
    }
    i++;
  }

  return results;
}

export function extractDateISO(text: string, fallbackYear = 2026): string | undefined {
  const lower = text.toLowerCase();
  if (/\btoday\b/.test(lower)) return '2026-11-30';
  if (/\btomorrow\b/.test(lower)) return '2026-12-01';

  const dm = lower.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/);
  if (dm) {
    const day = dm[1].padStart(2, '0');
    const month = MONTHS[dm[2]];
    if (month) return `${fallbackYear}-${month}-${day}`;
  }

  const md = lower.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (md) {
    const month = MONTHS[md[1]];
    const day = md[2].padStart(2, '0');
    if (month) return `${fallbackYear}-${month}-${day}`;
  }

  const spokenDm = lower.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:\s+(?:one|two|three|four|five|six|seven|eight|nine))?|thirty(?:\s+one)?)\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/);
  if (spokenDm) {
    const dayNum = parseSpokenNumberToken(spokenDm[1]);
    const month = MONTHS[spokenDm[2]];
    if (dayNum && month) return `${fallbackYear}-${month}-${String(dayNum).padStart(2, '0')}`;
  }

  return undefined;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function matchStudentByName(query: string, students: Student[]): Student | null {
  const q = normalizeText(query)
    .toLowerCase()
    .replace(/'s\b/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!q || q.length < 3 || COMMAND_STOPWORDS.has(q)) return null;

  let best: Student | null = null;
  let bestScore = Infinity;

  const qTokens = q.split(/\s+/).filter((t) => t.length >= 2 && !COMMAND_STOPWORDS.has(t));

  for (const s of students) {
    const full = normalizeText(s.name).toLowerCase();
    const parts = full.split(/\s+/);
    if (full === q || parts[0] === q || (parts.length > 1 && parts[parts.length - 1] === q)) {
      return s;
    }

    // Multi-word partial/full match (e.g. "Arav Sharma" or "Sneha N")
    if (qTokens.length >= 2) {
      const firstDist = levenshtein(qTokens[0], parts[0]);
      const lastPart = parts[parts.length - 1];
      const lastDist = levenshtein(qTokens[qTokens.length - 1], lastPart);
      if (firstDist <= 2 && lastDist <= 2) {
        const score = firstDist + lastDist;
        if (score < bestScore) {
          bestScore = score;
          best = s;
        }
      }
    }

    for (const part of parts) {
      if (part.startsWith(q) && q.length >= 3) return s;
      const dist = levenshtein(q, part);
      const threshold = part.length >= 6 ? 2 : 1;
      if (dist <= threshold && dist < bestScore) {
        bestScore = dist;
        best = s;
      }
    }
  }
  return best;
}

function findStudentInText(text: string, students: Student[]): Student | null {
  const tokens = text
    .split(/[\s,.;:!?]+/)
    .map((t) => t.replace(/'s\b/gi, '').replace(/[^a-zA-Z]/g, ''))
    .filter((t) => t.length >= 3 && !COMMAND_STOPWORDS.has(t.toLowerCase()));

  // Prefer 2-word consecutive student name match first
  for (let i = 0; i < tokens.length - 1; i++) {
    const pair = `${tokens[i]} ${tokens[i + 1]}`;
    const hit = matchStudentByName(pair, students);
    if (hit) return hit;
  }

  for (const tok of tokens) {
    const hit = matchStudentByName(tok, students);
    if (hit) return hit;
  }
  return null;
}

function extractRollNumber(text: string): { roll: number | null; rest: string } {
  // Handle "roll number 2", "roll no 2", "roll to", "roll for", "roll 2"
  const rollMatch = text.match(
    /\b(?:roll(?:\s+(?:number|no\.?))?|serial(?:\s+(?:number|no\.?))?|r\.?\s*no\.?)\s+([a-z0-9-]+(?:\s+(?:one|two|three|four|five|six|seven|eight|nine))?)/i
  );
  if (rollMatch) {
    const token = rollMatch[1];
    let num = parseSpokenNumberToken(token);
    let consumed = rollMatch[0];
    if (num === null) {
      const firstWord = token.split(/\s+/)[0];
      num = parseSpokenNumberToken(firstWord);
      if (num !== null) {
        consumed = rollMatch[0].replace(token, firstWord);
      }
    }
    if (num !== null && Number.isInteger(num) && num > 0) {
      const rest = text.replace(consumed, '').replace(/^[\s,.:;-]+/, '').trim();
      return { roll: num, rest };
    }
  }
  return { roll: null, rest: text };
}

function findSectionKeyword(text: string, activeTemplate?: AssessmentTemplate): string | null {
  const lower = text.toLowerCase();
  if (activeTemplate) {
    for (const sec of activeTemplate.sections) {
      const candidates = [sec.label.toLowerCase(), ...sec.aliases.map((a) => a.toLowerCase())];
      for (const kw of candidates) {
        if (!kw) continue;
        const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (re.test(lower)) return sec.label;
      }
    }
  }
  for (const kw of SECTION_KEYWORDS) {
    const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(lower)) return kw;
  }
  return null;
}

function extractAttendanceExceptions(
  text: string,
  status: AttendanceStatus,
  students: Student[]
): Array<{ roll?: number; studentName?: string; status: AttendanceStatus }> {
  const exceptions: Array<{ roll?: number; studentName?: string; status: AttendanceStatus }> = [];

  const numbers = extractNumberList(text);
  for (const n of numbers) {
    if (Number.isInteger(n) && n >= 1 && n <= 120) {
      exceptions.push({ roll: n, status });
    }
  }

  const words = text.split(/[\s,]+/);
  for (const w of words) {
    if (w.length < 3) continue;
    const lower = w.toLowerCase();
    if (
      [
        'roll',
        'rolls',
        'and',
        'except',
        'absent',
        'present',
        'late',
        'everyone',
        'all',
        'chutti',
        'gayab',
        'raledu',
        'baaki',
        'sab',
        'andaru',
        'mark',
      ].includes(lower)
    ) {
      continue;
    }
    const matched = matchStudentByName(w, students);
    if (matched && !exceptions.some((e) => e.roll === matched.roll)) {
      exceptions.push({ roll: matched.roll, studentName: matched.name, status });
    }
  }

  return exceptions;
}

/**
 * Splits a multi-sentence utterance into individual parsed VoiceCommands.
 */
export interface ParseContextOptions {
  classes?: ClassGroup[];
  templates?: AssessmentTemplate[];
  activeTemplate?: AssessmentTemplate;
}

export function parseUtterance(
  rawInput: string,
  students: Student[] = [],
  options?: ParseContextOptions
): VoiceCommand[] {
  const normalized = stripFillers(normalizeText(rawInput));
  if (!normalized) return [];

  const lowerFull = normalized.toLowerCase();

  // End live call / hang up command
  if (
    /^(?:end\s+(?:the\s+|this\s+)?call|hang\s+up|disconnect|stop\s+(?:the\s+|this\s+)?(?:call|voice|live|assistant)|bye(?:\s+bye)?|goodbye|we\s+(?:can|should)\s+end\s+(?:the\s+)?call|that'?s\s+all[,.\s]*bye)\b[.!?]*$/i.test(
      lowerFull
    )
  ) {
    return [{ type: 'end_call' }];
  }

  // Quick single-word / short confirmations
  if (/^(?:yes|yeah|yep|confirm|ok|okay|save it|haan|ha|avunu|sari)\b[.!?]*$/i.test(lowerFull)) {
    return [{ type: 'yes' }];
  }
  if (/^(?:no|nope|cancel|dont|don't|nahi|vaddu|kaadu)\b[.!?]*$/i.test(lowerFull)) {
    return [{ type: 'no' }];
  }
  if (/^(?:undo|revert|go back)\b[.!?]*$/i.test(lowerFull)) {
    return [{ type: 'undo' }];
  }
  if (/^(?:discard|clear drafts|reset drafts)\b[.!?]*$/i.test(lowerFull)) {
    return [{ type: 'discard' }];
  }
  if (/^(?:save|save all|confirm all|commit)(?:\s+(?:it|this|all|drafts|changes|the\s+register|register))?[.!?]*$/i.test(lowerFull)) {
    return [{ type: 'save' }];
  }

  // Standalone roll selection: "roll number four", "start with roll number 4", "roll 4"
  const startRollClean = lowerFull
    .replace(/^(?:great[,.\s]+|okay[,.\s]+|ok[,.\s]+)?(?:let\s+us\s+|let's\s+|we\s+can\s+)?(?:start\s+with|select|pick|choose|for)\s+/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
  const soloRoll = extractRollNumber(startRollClean);
  if (soloRoll.roll !== null && soloRoll.rest.replace(/[.!?]+$/, '') === '') {
    return [{ type: 'marks', roll: soloRoll.roll, values: [] }];
  }

  // Standalone student name selection: "start with Sneha", "select Arjun Reddy", "Sneha"
  if (
    extractNumberList(lowerFull).length === 0 &&
    !/^(?:open|switch|go|show|load|view|create|make|add|new|what|who|how|list|summarize)\b/i.test(lowerFull) &&
    !/\b(present|absent|late|reviews?|notes?|contribut\w*|template|class)\b/i.test(lowerFull) &&
    !findSectionKeyword(lowerFull, options?.activeTemplate) &&
    lowerFull.split(/\s+/).length <= 5
  ) {
    const soloStudent = findStudentInText(startRollClean, students);
    if (soloStudent) {
      return [{ type: 'marks', roll: soloStudent.roll, studentName: soloStudent.name, values: [] }];
    }
  }

  // Standalone section selection: "long answers", "short answers", "project lab"
  const soloSection = findSectionKeyword(lowerFull, options?.activeTemplate);
  if (soloSection && extractNumberList(lowerFull).length === 0 && lowerFull.split(/\s+/).length <= 4) {
    return [{ type: 'answer', text: `__section__:${soloSection}` }];
  }

  // Bare single number for pending section slot: "20", "twenty", "twenty-three"
  if (!/[,;:]/.test(lowerFull) && !/\d\s+\d/.test(lowerFull)) {
    const pureNum = parseSpokenNumberToken(lowerFull);
    if (pureNum !== null) {
      return [{ type: 'answer', text: `__number__:${pureNum}` }];
    }
  }

  // Create / Make custom assessment template:
  // e.g. "Create template Mid Term with Quiz 10, Viva 15, Exam 50"
  const tplMatch = normalized.match(
    /^(?:create|make|add|new)\s+(?:a\s+)?(?:new\s+)?template\s+(?:called\s+|named\s+)?([^:,]+?)(?:\s+with\s+|\s*[:,-]\s*)(.+)$/i
  );
  if (tplMatch) {
    const tplName = tplMatch[1].trim();
    const sectionsRaw = tplMatch[2]
      .split(/,|;|\band\b/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const sections: Array<{ label: string; maxMarks: number }> = [];
    for (const item of sectionsRaw) {
      const nums = extractNumberList(item);
      const maxMarks = nums.length > 0 ? nums[nums.length - 1] : 0;
      const label = item
        .replace(/\b(?:max|marks?|of|for|out of)\b/gi, ' ')
        .replace(/\d+(?:\.\d+)?/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (maxMarks > 0) {
        sections.push({
          label: label || `Section ${sections.length + 1}`,
          maxMarks,
        });
      }
    }
    if (tplName && sections.length > 0) {
      return [{ type: 'create_template', name: tplName, sections }];
    }
  }

  // Create / Make new class:
  // e.g. "Create class CSE-C Data Structures with 25 students"
  // e.g. "Create class 5-A Science with Aarav, Diya, Kabir"
  // e.g. "Create a new class CSE-C for Algorithms"
  const classMatch = normalized.match(
    /^(?:create|make|add|new)\s+(?:a\s+)?(?:new\s+)?class\s+(?:called\s+|named\s+)?(.+)$/i
  );
  if (classMatch) {
    const rawBody = classMatch[1].trim();
    const [headPart, tailPart] = rawBody.split(/\s+(?:with|having|containing)\s+/i);
    let code = headPart.trim();
    let subject: string | undefined;

    const forSplit = headPart.split(/\s+(?:for|subject|in)\s+|\s*[:]\s*|\s+-\s+/i);
    if (forSplit.length >= 2) {
      code = forSplit[0].trim();
      subject = forSplit.slice(1).join(' ').trim();
    } else {
      const codePattern = headPart.match(/^(class\s+[a-z0-9-]+|[a-z]{2,6}[\s-]?[a-z0-9]{1,3}|[0-9]{1,2}[\s-]?[a-z])\s+(.+)$/i);
      if (codePattern) {
        code = codePattern[1].trim();
        subject = codePattern[2].trim();
      }
    }

    let studentCount: number | undefined;
    let studentNames: string[] | undefined;
    if (tailPart) {
      const countMatch = tailPart.match(/^(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty)\s*(?:students?|rolls?)?$/i);
      if (countMatch) {
        const parsedCount = parseSpokenNumberToken(countMatch[1]);
        if (parsedCount && parsedCount > 0) studentCount = parsedCount;
      } else {
        const names = tailPart
          .replace(/\bstudents?\b/gi, '')
          .split(/,|;|\band\b/i)
          .map((n) => n.trim())
          .filter((n) => n.length >= 2);
        if (names.length > 0) {
          studentNames = names;
        }
      }
    }

    if (code) {
      return [
        {
          type: 'create_class',
          code,
          subject,
          studentCount,
          studentNames,
        },
      ];
    }
  }

  // Rename / Set student by roll:
  // e.g. "Change student 1 name to Akhila", "Rename roll 1 to Akhila", "Roll number 1 Akhila", "Roll 1 is Akhila"
  const renameMatch = normalized.match(
    /^(?:change|update|rename|set|make|edit)\s+(?:student|roll(?:\s+(?:number|no\.?))?)\s+([a-z0-9-]+)\s*(?:name\s+)?(?:to|as|is|=)?\s+(.+)$/i
  );
  if (renameMatch && !/\b(?:short|long|project|lab|quiz|viva|code|marks?|score)\b/i.test(lowerFull)) {
    const rollNum = parseSpokenNumberToken(renameMatch[1]);
    const cleanName = renameMatch[2].replace(/^(?:name\s+(?:to|as|is)\s+|to\s+|as\s+)/i, '').replace(/[.!?]+$/, '').trim();
    if (rollNum !== null && Number.isInteger(rollNum) && rollNum > 0 && cleanName && extractNumberList(cleanName).length === 0) {
      return [{ type: 'set_student', roll: rollNum, name: cleanName }];
    }
  }

  // "Roll number 1 Akhila" / "Roll 1 is Akhila" (when remainder is a name with no mark numbers)
  const rollNameMatch = normalized.match(
    /^(?:roll(?:\s+(?:number|no\.?))?)\s+([a-z0-9-]+)\s+(?:is\s+|:\s*)?([a-zA-Z][a-zA-Z\s.'-]{1,50})$/i
  );
  if (
    rollNameMatch &&
    !/\b(?:present|absent|late|short|long|project|lab|quiz|viva|code|marks?|score|undo|save)\b/i.test(lowerFull)
  ) {
    const rollNum = parseSpokenNumberToken(rollNameMatch[1]);
    const cleanName = rollNameMatch[2].replace(/[.!?]+$/, '').trim();
    if (rollNum !== null && Number.isInteger(rollNum) && rollNum > 0 && extractNumberList(cleanName).length === 0) {
      return [{ type: 'set_student', roll: rollNum, name: cleanName }];
    }
  }

  // Add students to active class: "Add students Aarav, Diya, Kabir"
  const addStudentsMatch = normalized.match(
    /^(?:add|enroll|insert)\s+(?:new\s+)?students?\s+(.+)$/i
  );
  if (addStudentsMatch) {
    const studentNames = addStudentsMatch[1]
      .split(/,|;|\band\b/i)
      .map((n) => n.trim())
      .filter((n) => n.length >= 2);
    if (studentNames.length > 0) {
      return [{ type: 'add_students', studentNames }];
    }
  }

  // Project group template / team grouping:
  // e.g. "Create project group template of 4 students", "Group students into teams of 4", "Assign Sneha, Arjun to Team 1"
  const groupAssignMatch = normalized.match(
    /^(?:assign|put|group|add)\s+(.+?)\s+(?:to|into|in)\s+(?:project\s+)?(?:team|group)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i
  );
  if (groupAssignMatch) {
    const teamNum = parseSpokenNumberToken(groupAssignMatch[2]);
    const rawMembers = groupAssignMatch[1];
    const rolls = extractNumberList(rawMembers).filter((n) => Number.isInteger(n) && n > 0);
    const names = rawMembers
      .split(/,|;|\band\b/i)
      .map((s) => s.replace(/\broll\s*\d+\b/gi, '').trim())
      .filter((s) => s.length >= 2 && extractNumberList(s).length === 0);
    if (teamNum && (rolls.length > 0 || names.length > 0)) {
      return [
        {
          type: 'create_project_groups',
          teamNumber: teamNum,
          studentRolls: rolls.length > 0 ? rolls : undefined,
          studentNames: names.length > 0 ? names : undefined,
        },
      ];
    }
  }

  const groupTemplateMatch = normalized.match(
    /(?:project\s+group\s+template|group\s+(?:students|class)|teams?\s+of|groups?\s+of|per\s+(?:group|team))/i
  );
  if (groupTemplateMatch && /\b(group|groups|team|teams)\b/i.test(lowerFull)) {
    const nums = extractNumberList(lowerFull).filter((n) => Number.isInteger(n) && n >= 2 && n <= 20);
    const groupSize = nums.length > 0 ? nums[0] : 4;
    return [{ type: 'create_project_groups', groupSize }];
  }

  // Never hallucinate marks or attendance on conversational meta-questions/complaints
  if (/^(?:why|what did|didn't|did not|don't|do not|you don't|stop adding|i didn't)\b/i.test(lowerFull)) {
    return [{ type: 'answer', text: normalized }];
  }

  // Check if entire utterance is a review/contribution query
  const matchedStudentInFull = findStudentInText(normalized, students);
  const isTeamReviewNote =
    /\bteam\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(lowerFull) &&
    !/^(what|who|how|show|list|summarize|tell me|check|find)\b/i.test(lowerFull) &&
    !lowerFull.endsWith('?');

  if (
    !isTeamReviewNote &&
    ((/^(what|who|how|show|list|summarize|tell me|check|find)\b/i.test(lowerFull) &&
      (/\b(contribut\w*|reviews?|notes?|did|progress|team|about|absent|present)\b/i.test(lowerFull) ||
        Boolean(matchedStudentInFull))) ||
      (Boolean(matchedStudentInFull) && /\b(reviews?|notes?|contribut\w*)\b/i.test(lowerFull) && normalized.split(/\s+/).length <= 5))
  ) {
    const teamMatch = lowerFull.match(/\bteam\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/);
    const teamNumber = teamMatch ? parseSpokenNumberToken(teamMatch[1]) : null;
    if (matchedStudentInFull || teamNumber || /\b(reviews?|notes?|contribut\w*)\b/i.test(lowerFull)) {
      return [
        {
          type: 'query',
          studentName: matchedStudentInFull?.name,
          teamNumber,
          rawQuery: normalized,
        },
      ];
    }
  }

  // Check for team review note pattern across multiple sentences:
  // e.g. "Team 7, review three. Sneha showed the dataset cleanup. Next review is 15 December."
  if (
    /\bteam\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(lowerFull) &&
    (/\breview\b/i.test(lowerFull) || normalized.split(/\s+/).length >= 5)
  ) {
    const teamMatch = lowerFull.match(/\bteam\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
    const reviewMatch = lowerFull.match(/\breview\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
    const teamNumber = teamMatch ? parseSpokenNumberToken(teamMatch[1]) : null;
    const reviewNumber = reviewMatch ? parseSpokenNumberToken(reviewMatch[1]) : 1;
    const nextReviewDate = extractDateISO(normalized);

    const body = normalized
      .replace(/\bteam\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*,?\s*/i, '')
      .replace(/\breview\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*[.,;:-]*\s*/i, '')
      .trim();

    const studentRolls: number[] = [];
    const studentNames: string[] = [];
    for (const tok of body.split(/[\s,.;!?]+/)) {
      if (tok.length < 3) continue;
      if (/^(the|and|for|with|next|review|showed|dataset|cleanup|december|november|january)$/i.test(tok)) continue;
      const hit = matchStudentByName(tok, students);
      if (hit && !studentRolls.includes(hit.roll)) {
        studentRolls.push(hit.roll);
        studentNames.push(hit.name);
      }
    }

    return [
      {
        type: 'note',
        teamNumber,
        reviewNumber,
        studentRolls,
        studentNames,
        text: body || normalized,
        nextReviewDate,
      },
    ];
  }

  // Note prefix: "Note: Sneha showed..." or "Add note ..."
  if (/^(?:note|observation|add note|remark)\s*[:,-]?\s+/i.test(lowerFull)) {
    const body = normalized.replace(/^(?:note|observation|add note|remark)\s*[:,-]?\s+/i, '').trim();
    const stu = findStudentInText(body, students);
    return [
      {
        type: 'note',
        teamNumber: stu?.team ?? null,
        reviewNumber: 1,
        studentRolls: stu ? [stu.roll] : [],
        studentNames: stu ? [stu.name] : [],
        text: body,
        nextReviewDate: extractDateISO(body),
      },
    ];
  }

  // Split into sentence/clause chunks on `.` `;` or ` and then `
  const clauses = normalized
    .split(/(?<=[.?!])\s+|;\s+|\band then\b/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const commands: VoiceCommand[] = [];

  for (const clause of clauses) {
    const cLower = clause.toLowerCase().replace(/[.?!]+$/, '').trim();
    if (!cLower) continue;

    // 1. Open / Switch command (explicit verb OR bare class/view/template phrase)
    const hasOpenVerb = /^(open|switch to|switch|go to|show|load|view)\b/i.test(cLower);
    const compactLower = cLower.replace(/\s+/g, '');
    const dynamicClassByCode = options?.classes?.find((c) => {
      const codeNorm = c.code.toLowerCase().replace(/\s+/g, '');
      return compactLower.includes(codeNorm);
    });
    const dynamicClassBySubject = options?.classes?.find((c) =>
      cLower.includes(c.subject.toLowerCase())
    );
    const dynamicTemplateHit = options?.templates?.find((t) =>
      cLower.includes(t.name.toLowerCase())
    );
    const hasBareClassOrView =
      Boolean(dynamicClassByCode) ||
      Boolean(dynamicClassBySubject) ||
      Boolean(dynamicTemplateHit) ||
      /^(cse[\s-]*[ab]|class\s*4[\s-]*b|4[\s-]*b|data\s*structures?|math(?:s|ematics)?|attendance|marks|notes|review\s*notes|templates?|internal\s*(?:1|2|one|two|i|ii)|unit\s*test\s*(?:1|one))$/i.test(
        cLower
      );

    if (hasOpenVerb || hasBareClassOrView) {
      let classQuery: string | undefined;
      if (dynamicClassByCode) {
        classQuery = dynamicClassByCode.code;
      } else if (/\bcse[\s-]*b\b/i.test(cLower)) classQuery = 'CSE-B';
      else if (/\bcse[\s-]*a\b/i.test(cLower)) classQuery = 'CSE-A';
      else if (/\b4[\s-]*b\b|class\s*4/i.test(cLower)) classQuery = 'Class 4-B';

      let subjectQuery: string | undefined;
      if (/\bdata\s*structures?\b|\bds\b/i.test(cLower)) subjectQuery = 'Data Structures';
      else if (/\bmath(?:s|ematics)?\b/i.test(cLower)) subjectQuery = 'Mathematics';
      else if (dynamicClassBySubject) {
        subjectQuery = dynamicClassBySubject.subject;
      }

      let mode: 'marks' | 'attendance' | 'notes' | undefined;
      if (/\battendance\b/i.test(cLower)) mode = 'attendance';
      else if (/\bnotes?\b|\breviews?\b|\bobservations?\b/i.test(cLower)) mode = 'notes';
      else if (/\binternal\b|\bunit\s*test\b|\bmarks?\b/i.test(cLower) || dynamicTemplateHit) mode = 'marks';

      let templateQuery: string | undefined;
      if (dynamicTemplateHit) templateQuery = dynamicTemplateHit.name;
      else if (/\binternal\s*(?:2|two|ii)\b/i.test(cLower)) templateQuery = 'Internal 2';
      else if (/\binternal\s*(?:1|one|i)\b/i.test(cLower)) templateQuery = 'Internal 1';
      else if (/\bunit\s*test\s*(?:1|one)\b/i.test(cLower)) templateQuery = 'Unit Test 1';

      if (classQuery || subjectQuery || mode || templateQuery) {
        commands.push({
          type: 'open',
          classQuery,
          subjectQuery,
          mode,
          templateQuery,
          date: extractDateISO(cLower),
        });
        continue;
      }
    }

    // 2. Attendance patterns (English + Romanised Hindi + Romanised Telugu)
    const isHindiTeluguAttendance =
      /\b(sab\s*present|baaki\s*sab|baki\s*sab|sabhi\s*present|andaru\s*present|migatha\s*andaru|migilina\s*vallu|chutti|gayab|raledu|nahi\s*aay[aei]|hazir)\b/i.test(
        cLower
      );
    const isEnglishAttendance =
      /\b(everyone\s+(?:is\s+)?present|all\s+(?:are\s+)?present|everyone\s+(?:is\s+)?absent|all\s+(?:are\s+)?absent|mark\s+(?:roll|all|everyone)|except\s+roll)\b/i.test(
        cLower
      ) ||
      (/\b(present|absent|late)\b/i.test(cLower) && !/\bactually\b/i.test(cLower));

    if (isHindiTeluguAttendance || isEnglishAttendance) {
      if (
        /\b(everyone\s+(?:is\s+)?present|all\s+(?:are\s+)?present|sab\s*present|baaki\s*sab\s*present|baki\s*sab\s*present|andaru\s*present|migatha\s*andaru\s*present)\b/i.test(
          cLower
        )
      ) {
        const splitExcept = cLower.split(/\b(?:except|chhodkar|kodiga|tappa|lekapothe|but|sirf|only)\b/i);
        let exceptionPart = splitExcept.length > 1 ? splitExcept[1] : '';
        if (!exceptionPart && /\b(?:absent|chutti|gayab|raledu|nahi\s*aay[aei])\b/i.test(cLower)) {
          const afterPresent = cLower.split(/\bpresent\b/i);
          if (afterPresent.length > 1) {
            exceptionPart = afterPresent.slice(1).join(' ');
          }
        }
        const exceptions = exceptionPart
          ? extractAttendanceExceptions(exceptionPart, 'absent', students)
          : [];
        commands.push({
          type: 'attendance',
          defaultStatus: 'present',
          exceptions,
        });
        continue;
      }

      if (/\b(everyone\s+(?:is\s+)?absent|all\s+(?:are\s+)?absent|sab\s*absent|andaru\s*absent)\b/i.test(cLower)) {
        const splitExcept = cLower.split(/\b(?:except|but|only)\b/i);
        const exceptionPart = splitExcept.length > 1 ? splitExcept[1] : '';
        const exceptions = exceptionPart
          ? extractAttendanceExceptions(exceptionPart, 'present', students)
          : [];
        commands.push({
          type: 'attendance',
          defaultStatus: 'absent',
          exceptions,
        });
        continue;
      }

      let targetStatus: AttendanceStatus = 'present';
      if (/\b(absent|chutti|gayab|raledu|nahi\s*aay[aei])\b/i.test(cLower)) targetStatus = 'absent';
      else if (/\blate\b/i.test(cLower)) targetStatus = 'late';

      const exceptions = extractAttendanceExceptions(cLower, targetStatus, students);
      if (exceptions.length > 0) {
        commands.push({
          type: 'attendance',
          exceptions,
        });
        continue;
      }
    }

    // 3. Correction command: "Actually, change long answers to twenty-one" / "Long answers 21" / "Set roll 2 short answers 14"
    const sectionKw = findSectionKeyword(cLower, options?.activeTemplate);
    if (/\b(actually|change|update|correct|fix|make|set)\b/i.test(cLower) && /\bto\b/i.test(cLower)) {
      const { roll, rest } = extractRollNumber(cLower);
      const toSplit = rest.split(/\bto\b/i);
      if (toSplit.length >= 2) {
        const left = toSplit[0]
          .replace(/\b(actually|change|update|correct|fix|make|set|the|marks?|score|for)\b/gi, ' ')
          .trim();
        const rightNums = extractNumberList(toSplit.slice(1).join(' to '));
        if (rightNums.length > 0) {
          const stu = roll === null ? findStudentInText(left, students) : null;
          commands.push({
            type: 'correct',
            roll,
            studentName: stu?.name,
            sectionQuery: sectionKw || left || 'section',
            value: rightNums[0],
          });
          continue;
        }
      }
    }

    // Section keyword + value without "to" (e.g. "Long answers 21", "Roll 2 short answers 14")
    if (sectionKw) {
      const { roll, rest } = extractRollNumber(cLower);
      const nums = extractNumberList(rest);
      if (nums.length === 1) {
        const stu = roll === null ? findStudentInText(rest, students) : null;
        commands.push({
          type: 'correct',
          roll,
          studentName: stu?.name,
          sectionQuery: sectionKw,
          value: nums[0],
        });
        continue;
      }
    }

    // 4. Marks entry: "Roll 2, ten, twenty-three, fifty" or "Roll 2 got 10, 23, 50" or "2, 10, 23, 50" or "Sneha 10, 23, 50"
    const isMetaNameOrListTalk = /\b(name|rename|student|students|at a time|confirm|why|didn't|don't)\b/i.test(cLower);
    const { roll, rest } = extractRollNumber(cLower);
    const nums = extractNumberList(rest);
    if (!isMetaNameOrListTalk && roll !== null && nums.length > 0) {
      commands.push({
        type: 'marks',
        roll,
        values: nums,
      });
      continue;
    }

    // Check student name followed by numbers ("Sneha 10, 23, 50", "Sneha got 10 23 50")
    const studentMatch = !isMetaNameOrListTalk ? findStudentInText(cLower, students) : null;
    if (studentMatch && nums.length > 0) {
      commands.push({
        type: 'marks',
        roll: studentMatch.roll,
        studentName: studentMatch.name,
        values: nums,
      });
      continue;
    }

    // Bare roll + marks ONLY when utterance actually starts with a roll digit/number word (e.g. "2, 10, 23, 50")
    const startsWithRollOrDigit = /^\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(cLower);
    const bareNums = startsWithRollOrDigit && !isMetaNameOrListTalk ? extractNumberList(cLower) : [];
    if (bareNums.length >= 2 && Number.isInteger(bareNums[0]) && bareNums[0] >= 1 && bareNums[0] <= 120) {
      commands.push({
        type: 'marks',
        roll: bareNums[0],
        values: bareNums.slice(1),
      });
      continue;
    }

    // 5. Generic short confirmation/answer fallback
    if (/^(yes|confirm|save)$/i.test(cLower)) {
      commands.push({ type: 'yes' });
    } else if (/^(no|cancel|discard)$/i.test(cLower)) {
      commands.push({ type: 'no' });
    } else if (/^undo$/i.test(cLower)) {
      commands.push({ type: 'undo' });
    } else {
      commands.push({ type: 'answer', text: clause.replace(/[.?!]+$/, '').trim() });
    }
  }

  return commands;
}
