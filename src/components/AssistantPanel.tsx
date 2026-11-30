import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Loader2,
  Mic,
  PhoneOff,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import type { LiveTranscriptItem } from '../hooks/useLiveAssistant';
import type { RegisterSnapshot, VoiceCommand } from '../types/register';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
  appliedCount?: number;
}

interface AssistantPanelProps {
  snapshot: RegisterSnapshot;
  llmAvailable: boolean;
  contextSummary: string;
  liveConnected: boolean;
  liveConnecting: boolean;
  liveError: string | null;
  liveTranscripts: LiveTranscriptItem[];
  onStartLive: () => void;
  onStopLive: () => void;
  onApplyCommands: (commands: VoiceCommand[]) => void;
  onRunTranscriptCommand: (text: string) => void;
}

const CHAT_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'General (Gemini 4 Hydrogen)' },
  { id: 'gemini-3.1-flash-lite', label: 'Fast (Gemini 3.1 Flash Lite)' },
  { id: 'gemini-4-neon', label: 'Complex (Gemini 4 Neon)' },
  { id: 'gemini-4-carbon', label: 'Deep Reasoning (Gemini 4 Carbon)' },
];

const STARTER_PROMPTS = [
  'Create class CSE-C Data Structures with 25 students',
  'Create template Lab Exam with Code 30, Viva 20',
  'Enter 12, 22, 54 for Sneha Nair',
  'What has Sneha contributed across reviews?',
];

export function AssistantPanel({
  llmAvailable,
  contextSummary,
  liveConnected,
  liveConnecting,
  liveError,
  liveTranscripts,
  onStartLive,
  onStopLive,
  onApplyCommands,
  onRunTranscriptCommand,
}: AssistantPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      role: 'model',
      text:
        'Hello! I am your SayRoll Teaching Assistant. Ask me about student marks, attendance, or review notes, or tell me to create classes, templates, or enter marks by name or roll.',
    },
  ]);
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [chatInput, setChatInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendChatMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isSending) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput('');
    setIsSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selectedModel,
          registerContext: contextSummary,
          history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        keyNotSet?: boolean;
        message?: string;
        error?: string;
        reply?: string;
        commands?: VoiceCommand[];
      };

      if (data.keyNotSet) {
        setMessages((prev) => [
          ...prev,
          {
            id: `model-${Date.now()}`,
            role: 'model',
            text: data.message || 'Key not set. Add GEMINI_API_KEY in Settings > Secrets to chat.',
          },
        ]);
      } else if (data.ok) {
        let appliedCount = 0;
        if (Array.isArray(data.commands) && data.commands.length > 0) {
          onApplyCommands(data.commands);
          appliedCount = data.commands.length;
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `model-${Date.now()}`,
            role: 'model',
            text: data.reply || 'Done.',
            model: selectedModel,
            appliedCount,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `model-${Date.now()}`,
            role: 'model',
            text: `Error: ${data.error || 'Could not reach Gemini.'}`,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `model-${Date.now()}`,
          role: 'model',
          text: 'Network error while contacting the assistant.',
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Multi-turn Gemini Chatbot */}
      <section
        aria-label="Gemini Teaching Assistant Chat"
        className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Register Chat Assistant
            </h2>
            <p className="text-xs text-slate-500">
              Multi-turn assistant with live register context and command execution.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="chat-model-select">
              Gemini model
            </label>
            <select
              id="chat-model-select"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              {CHAT_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!llmAvailable && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            Key not set. Add GEMINI_API_KEY in Settings &gt; Secrets to chat with Gemini.
          </div>
        )}

        {/* Scrollable Message Thread */}
        <div className="h-[380px] overflow-y-auto space-y-3 p-4 sm:p-5">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-700">
                    <Bot className="h-4 w-4" aria-hidden="true" />
                  </div>
                )}

                <div
                  className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.appliedCount ? (
                    <p className="mt-1.5 text-xs font-medium text-emerald-700">
                      Applied {msg.appliedCount} register update(s) to draft.
                    </p>
                  ) : null}
                </div>

                {isUser && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700">
                    <User className="h-4 w-4" aria-hidden="true" />
                  </div>
                )}
              </div>
            );
          })}

          {isSending && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Thinking...</span>
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Starter Prompts */}
        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-4 py-2.5">
          {STARTER_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => sendChatMessage(p)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
            >
              {p}
            </button>
          ))}
        </div>

        {/* Chat Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendChatMessage(chatInput);
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-3 sm:px-5"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ask about marks, attendance, review gaps, or tell me what to update..."
            className="min-h-[42px] flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSending || !chatInput.trim()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Send</span>
          </button>
        </form>
      </section>

      {/* Real-time Voice Conversation (Gemini 3.8 Live) */}
      <section
        aria-label="Live Voice Conversation"
        className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-5"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Live Voice Assistant
            </h2>
            <p className="text-xs text-slate-500">
              Real-time speech via Gemini Live API (gemini-3.8-live) with live register actions.
            </p>
          </div>
          <Sparkles className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
        </div>

        <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col">
          <div className="flex items-center gap-3">
            {!liveConnected ? (
              <button
                type="button"
                onClick={onStartLive}
                disabled={liveConnecting}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {liveConnecting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Connecting Live Voice...</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>Start Live Voice Assistant</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={onStopLive}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
              >
                <PhoneOff className="h-4 w-4" aria-hidden="true" />
                <span>End Live Voice</span>
              </button>
            )}
          </div>

          {liveError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {liveError}
            </div>
          )}

          <div className="flex-1 min-h-[260px] max-h-[340px] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
            {liveTranscripts.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-12">
                {liveConnected
                  ? 'Connected. Speak naturally to open classes, enter marks, take attendance, or ask questions.'
                  : 'Start the Live Voice Assistant to speak hands-free with real-time register updates.'}
              </p>
            ) : (
              liveTranscripts.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    item.speaker === 'Action'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : item.speaker === 'You'
                        ? 'border-blue-200 bg-white text-slate-900'
                        : 'border-slate-200 bg-slate-100 text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold mb-1">
                    <span>{item.speaker === 'Action' ? 'Register Updated' : item.speaker}</span>
                    {item.speaker === 'You' && (
                      <button
                        type="button"
                        onClick={() => onRunTranscriptCommand(item.text)}
                        className="text-[11px] font-medium text-blue-700 hover:underline"
                      >
                        Run as command
                      </button>
                    )}
                  </div>
                  <p className="leading-relaxed">{item.text}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
