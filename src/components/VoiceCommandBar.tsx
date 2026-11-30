import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FolderOpen,
  Info,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Settings2,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { LiveTranscriptItem } from '../hooks/useLiveAssistant';
import type { RegisterSnapshot } from '../types/register';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

interface VoiceCommandBarProps {
  snapshot: RegisterSnapshot;
  llmAvailable: boolean;
  aiMode: boolean;
  isInterpreting?: boolean;
  liveConnected: boolean;
  liveConnecting: boolean;
  liveError: string | null;
  liveTranscripts: LiveTranscriptItem[];
  onStartLive: () => void;
  onStopLive: () => void;
  onToggleAiMode: (next: boolean) => void;
  onSubmitCommand: (text: string) => void;
  onSelectClass: (classId: string) => void;
  onSelectTemplate: (templateId: string) => void;
  onOpenAssistant: () => void;
  onOpenSavedSheets: () => void;
}

const SUPPORTED_LOCALES = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'hi-IN', label: 'Hindi (India)' },
  { code: 'te-IN', label: 'Telugu (India)' },
];

const DEMO_UTTERANCES = [
  { label: 'Open CSE-B', text: 'Open CSE-B, Data Structures, Internal 2.' },
  { label: 'Ambiguous class', text: 'Open Data Structures' },
  { label: 'Sneha marks', text: 'Sneha 10, 23, 50.' },
  { label: 'Fix Long Answers', text: 'Actually, change long answers to twenty-one.' },
  { label: 'Attendance', text: 'Switch to CSE-B attendance. Everyone present except rolls 4 and 19.' },
  { label: 'Team 7 note', text: 'Team 7, review three. Sneha showed the dataset cleanup. Next review is 15 December.' },
  { label: 'Query Sneha', text: 'What has Sneha contributed across reviews?' },
  { label: 'Create template', text: 'Create template Lab Exam with Code 30, Viva 20' },
  { label: 'Create class', text: 'Create class CSE-C Data Structures with 25 students' },
];

export function VoiceCommandBar({
  snapshot,
  llmAvailable,
  aiMode,
  isInterpreting = false,
  liveConnected,
  liveConnecting,
  liveError,
  liveTranscripts,
  onStartLive,
  onStopLive,
  onToggleAiMode,
  onSubmitCommand,
  onSelectClass,
  onSelectTemplate,
  onOpenAssistant,
  onOpenSavedSheets,
}: VoiceCommandBarProps) {
  const [inputText, setInputText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [locale, setLocale] = useState('en-IN');
  const [muted, setMuted] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showSamples, setShowSamples] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const lastSpokenTsRef = useRef<number>(0);

  const SpeechCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : undefined;
  const voiceSupported = Boolean(SpeechCtor);

  useEffect(() => {
    if (muted || liveConnected) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const { speakText, timestamp } = snapshot.feedback;
    if (!speakText || timestamp === lastSpokenTsRef.current) return;
    if (lastSpokenTsRef.current === 0) {
      lastSpokenTsRef.current = timestamp;
      return;
    }
    lastSpokenTsRef.current = timestamp;

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(speakText);
      utter.lang = locale;
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore
    }
  }, [snapshot.feedback, muted, locale, liveConnected]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
    };
  }, []);

  const stopWebSpeech = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    setIsListening(false);
    setInterimText('');
  };

  const startWebSpeech = () => {
    if (!SpeechCtor) {
      setMicError('Quick browser mic is unavailable here. Use Live Assistant instead.');
      return;
    }
    setMicError(null);
    try {
      const rec = new SpeechCtor();
      rec.lang = locale;
      rec.continuous = false;
      rec.interimResults = true;

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalStr = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalStr += res[0].transcript + ' ';
          } else {
            interim += res[0].transcript;
          }
        }
        setInterimText(interim.trim());
        if (finalStr.trim()) {
          const cleanFinal = finalStr.trim();
          setInputText(cleanFinal);
          setInterimText('');
          onSubmitCommand(cleanFinal);
          setIsListening(false);
        }
      };

      rec.onerror = (ev: { error: string }) => {
        if (ev.error === 'not-allowed') {
          setMicError('Microphone permission denied. Allow mic access or type below.');
        } else if (ev.error !== 'aborted') {
          setMicError(`Browser speech error (${ev.error}). Try Live Assistant instead.`);
        }
        setIsListening(false);
        setInterimText('');
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setMicError('Could not start browser speech recognition. Try Live Assistant instead.');
      setIsListening(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    onSubmitCommand(trimmed);
    setInputText('');
  };

  const feedbackTone = snapshot.feedback.tone;
  const FeedbackIcon =
    feedbackTone === 'success'
      ? CheckCircle2
      : feedbackTone === 'warning'
        ? AlertTriangle
        : feedbackTone === 'error'
          ? XCircle
          : Info;

  const feedbackColor =
    feedbackTone === 'success'
      ? 'text-emerald-800'
      : feedbackTone === 'warning'
        ? 'text-amber-900'
        : feedbackTone === 'error'
          ? 'text-red-800'
          : 'text-slate-600';

  const recentLive = liveTranscripts.slice(-3);

  return (
    <section
      aria-label="Voice and command controls"
      className="rounded-xl border border-slate-200 bg-white p-4"
    >
      {/* Clean Top Context Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="class-select">
            Active class
          </label>
          <select
            id="class-select"
            value={snapshot.activeClassId}
            onChange={(e) => onSelectClass(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-blue-700 focus:outline-none"
          >
            {snapshot.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName} ({c.students.length})
              </option>
            ))}
          </select>

          {snapshot.activeView === 'marks' && (
            <>
              <label className="sr-only" htmlFor="template-select">
                Assessment template
              </label>
              <select
                id="template-select"
                value={snapshot.activeTemplateId}
                onChange={(e) => onSelectTemplate(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {snapshot.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.sections.reduce((a, s) => a + s.maxMarks, 0)} marks)
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSavedSheets}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FolderOpen className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Saved Sheets</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSamples((s) => !s)}
            aria-expanded={showSamples}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showSamples
                ? 'border-blue-200 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>Samples</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showSamples ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            aria-expanded={showSettings}
            aria-label="Voice and parser settings"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showSettings
                ? 'border-blue-200 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* Collapsible Voice & Parser Settings */}
      {showSettings && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg bg-slate-200/70 p-0.5" role="group" aria-label="Command parser mode">
              <button
                type="button"
                onClick={() => onToggleAiMode(false)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  !aiMode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Rule-based
              </button>
              <button
                type="button"
                onClick={() => onToggleAiMode(true)}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  aiMode ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                AI Interpret
              </button>
            </div>
            {aiMode && !llmAvailable && (
              <span className="text-xs font-medium text-amber-800">
                Key not set (using rule-based)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="speech-locale">
              Speech language
            </label>
            <select
              id="speech-locale"
              value={locale}
              onChange={(e) => setLocale(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <option key={loc.code} value={loc.code}>
                  {loc.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                if (next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {muted ? (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Read-back muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  <span>Read-back on</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Sample Commands */}
      {showSamples && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          {DEMO_UTTERANCES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setInputText(sample.text);
                onSubmitCommand(sample.text);
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              {sample.label}
            </button>
          ))}
        </div>
      )}

      {/* Primary Action Row: Live Assistant + Unified Command Bar */}
      <form onSubmit={handleFormSubmit} className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        {!liveConnected ? (
          <button
            type="button"
            onClick={onStartLive}
            disabled={liveConnecting}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {liveConnecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Connecting...</span>
              </>
            ) : (
              <>
                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                <span>Live Assistant</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onStopLive}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap shrink-0"
          >
            <PhoneOff className="h-4 w-4" aria-hidden="true" />
            <span>End Live Voice</span>
          </button>
        )}

        <div className="relative flex flex-1 items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder='Speak or type: "Sneha 10, 23, 50", "Create class CSE-C with 25 students", or "Create template Lab Exam with Code 30, Viva 20"'
              className={`min-h-[42px] w-full rounded-lg border border-slate-300 bg-white py-2 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none ${
                voiceSupported ? 'pr-10' : 'pr-3.5'
              }`}
            />
            {voiceSupported && (
              <button
                type="button"
                onClick={() => (isListening ? stopWebSpeech() : startWebSpeech())}
                disabled={liveConnected}
                aria-pressed={isListening}
                title={isListening ? 'Stop quick mic' : 'Quick dictate command'}
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 transition-colors ${
                  isListening
                    ? 'bg-red-50 text-red-700'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40'
                }`}
              >
                {isListening ? (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isInterpreting}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isInterpreting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Run</span>
          </button>
        </div>
      </form>

      {/* Live Voice Captions */}
      {(liveConnected || liveError) && (
        <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/50 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-blue-900">
              {liveConnected
                ? 'Live Voice active. Ask to enter marks, mark attendance, create templates, or save.'
                : 'Live Assistant notice'}
            </span>
            {snapshot.activeView !== 'assistant' && (
              <button
                type="button"
                onClick={onOpenAssistant}
                className="font-medium text-blue-700 hover:underline"
              >
                Open Assistant tab
              </button>
            )}
          </div>
          {liveError && <p className="mt-1 text-xs text-red-700">{liveError}</p>}
          {recentLive.length > 0 && (
            <div className="mt-2 space-y-1 text-xs">
              {recentLive.map((item) => (
                <p key={item.id} className="text-slate-800">
                  <span className="font-semibold text-slate-900">{item.speaker}:</span> {item.text}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {interimText && (
        <p className="mt-2 text-xs font-medium text-blue-700">Listening: "{interimText}"</p>
      )}
      {micError && <p className="mt-2 text-xs text-red-700">{micError}</p>}

      {/* Pending Clarification Prompt */}
      {snapshot.pendingQuestion && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>{snapshot.pendingQuestion.prompt}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {snapshot.pendingQuestion.options.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => onSubmitCommand(opt.commandText)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Quiet Single-Line Status Strip */}
      <div className="mt-2.5 flex items-center gap-2 text-xs">
        <FeedbackIcon className={`h-3.5 w-3.5 shrink-0 ${feedbackColor}`} aria-hidden="true" />
        <span className={feedbackColor}>{snapshot.feedback.message}</span>
      </div>
    </section>
  );
}
