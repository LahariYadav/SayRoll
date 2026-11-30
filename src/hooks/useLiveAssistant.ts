import { useCallback, useEffect, useRef, useState } from 'react';
import type { RegisterSnapshot, VoiceCommand } from '../types/register';

export interface LiveTranscriptItem {
  id: string;
  speaker: 'You' | 'Assistant' | 'Action';
  text: string;
}

interface ConvertedToolCall {
  id?: string;
  name?: string;
  commands?: VoiceCommand[];
}

function float32ToBase64Pcm16(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.length / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

export function useLiveAssistant(options: {
  getContextSummary: () => string;
  onApplyCommands: (commands: VoiceCommand[]) => RegisterSnapshot;
  onFallbackUtterance: (utterance: string) => Promise<RegisterSnapshot | null>;
}) {
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveTranscripts, setLiveTranscripts] = useState<LiveTranscriptItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const stopLiveSession = useCallback(() => {
    try {
      wsRef.current?.close();
    } catch {
      // Ignore
    }
    wsRef.current = null;

    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;

    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {
      // Ignore
    }
    streamRef.current = null;

    try {
      inputCtxRef.current?.close();
    } catch {
      // Ignore
    }
    inputCtxRef.current = null;

    try {
      activeSourcesRef.current.forEach((s) => s.stop());
    } catch {
      // Ignore
    }
    activeSourcesRef.current = [];

    try {
      outputCtxRef.current?.close();
    } catch {
      // Ignore
    }
    outputCtxRef.current = null;

    setLiveConnected(false);
    setLiveConnecting(false);
  }, []);

  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, [stopLiveSession]);

  const appendTranscript = (speaker: LiveTranscriptItem['speaker'], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLiveTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && speaker !== 'Action') {
        return [...prev.slice(0, -1), { ...last, text: `${last.text} ${clean}`.trim() }];
      }
      return [...prev, { id: `live-${Date.now()}-${Math.random()}`, speaker, text: clean }];
    });
  };

  const sendLiveText = useCallback((text: string) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ text }));
    }
  }, []);

  const startLiveSession = useCallback(async () => {
    setLiveError(null);
    setLiveConnecting(true);

    try {
      const cfgRes = await fetch('/api/config');
      if (cfgRes.ok) {
        const cfg = (await cfgRes.json()) as { llm?: boolean };
        if (!cfg.llm) {
          setLiveError(
            'Key not set. Add GEMINI_API_KEY to enable Live Voice Assistant (rule-based commands, quick mic, and tap-to-edit still work).'
          );
          setLiveConnecting(false);
          return;
        }
      }
    } catch {
      // Proceed to WebSocket connection check if config check fails
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextPlayTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
      wsRef.current = ws;

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data) as {
          ready?: boolean;
          error?: string;
          audio?: string;
          interrupted?: boolean;
          inputTranscript?: string;
          outputTranscript?: string;
          toolCalls?: ConvertedToolCall[];
          fallbackUtterance?: string;
        };

        if (msg.error) {
          setLiveError(msg.error);
          stopLiveSession();
          return;
        }

        if (msg.ready) {
          setLiveConnecting(false);
          setLiveConnected(true);

          ws.send(
            JSON.stringify({
              text: `Current register state: ${callbacksRef.current.getContextSummary()}`,
            })
          );

          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (ev) => {
            if (ws.readyState !== WebSocket.OPEN) return;
            const channel = ev.inputBuffer.getChannelData(0);
            const base64 = float32ToBase64Pcm16(channel);
            ws.send(JSON.stringify({ audio: base64 }));
          };

          source.connect(processor);
          processor.connect(inputCtx.destination);
        }

        if (msg.inputTranscript) {
          appendTranscript('You', msg.inputTranscript);
        }

        if (msg.outputTranscript) {
          appendTranscript('Assistant', msg.outputTranscript);
        }

        if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
          const toolResponses: Array<{
            id?: string;
            name?: string;
            response: Record<string, unknown>;
          }> = [];
          let shouldEndCall = false;

          for (const call of msg.toolCalls) {
            if (call.name === 'end_call') {
              shouldEndCall = true;
            }
            if (Array.isArray(call.commands) && call.commands.length > 0) {
              if (call.commands.some((c) => c.type === 'end_call')) {
                shouldEndCall = true;
              }
              const updatedSnapshot = callbacksRef.current.onApplyCommands(call.commands);
              appendTranscript('Action', updatedSnapshot.feedback.message);
              toolResponses.push({
                id: call.id,
                name: call.name,
                response: {
                  feedback: updatedSnapshot.feedback.message,
                  activeClass: updatedSnapshot.activeClass.displayName,
                  activeView: updatedSnapshot.activeView,
                  pendingQuestion: updatedSnapshot.pendingQuestion?.prompt ?? null,
                  hasDrafts: updatedSnapshot.hasDrafts,
                },
              });
            }
          }

          if (toolResponses.length > 0 && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ toolResponses }));
          }

          if (shouldEndCall) {
            window.setTimeout(() => {
              stopLiveSession();
            }, 900);
          }
        }

        if (msg.fallbackUtterance) {
          if (
            /\b(end\s+(?:the\s+|this\s+)?call|hang\s+up|disconnect|stop\s+(?:the\s+)?(?:call|voice|live))\b/i.test(
              msg.fallbackUtterance
            )
          ) {
            appendTranscript('Action', 'Ended Live Voice call.');
            window.setTimeout(() => {
              stopLiveSession();
            }, 600);
          } else {
            const updated = await callbacksRef.current.onFallbackUtterance(msg.fallbackUtterance);
            if (updated && updated.feedback.tone !== 'warning') {
              appendTranscript('Action', updated.feedback.message);
            }
          }
        }

        if (msg.interrupted) {
          activeSourcesRef.current.forEach((s) => {
            try {
              s.stop();
            } catch {
              // Ignore
            }
          });
          activeSourcesRef.current = [];
          if (outputCtxRef.current) {
            nextPlayTimeRef.current = outputCtxRef.current.currentTime;
          }
        }

        if (msg.audio && outputCtxRef.current) {
          const samples = base64Pcm16ToFloat32(msg.audio);
          const audioBuf = outputCtxRef.current.createBuffer(1, samples.length, 24000);
          audioBuf.copyToChannel(new Float32Array(samples), 0);

          const src = outputCtxRef.current.createBufferSource();
          src.buffer = audioBuf;
          src.connect(outputCtxRef.current.destination);

          const startAt = Math.max(nextPlayTimeRef.current, outputCtxRef.current.currentTime);
          src.start(startAt);
          nextPlayTimeRef.current = startAt + audioBuf.duration;

          activeSourcesRef.current.push(src);
          src.onended = () => {
            activeSourcesRef.current = activeSourcesRef.current.filter((item) => item !== src);
          };
        }
      };

      ws.onerror = () => {
        setLiveError('Live WebSocket connection failed.');
        stopLiveSession();
      };

      ws.onclose = () => {
        setLiveConnected(false);
        setLiveConnecting(false);
      };
    } catch {
      setLiveError('Microphone permission is required for Live Voice Assistant.');
      stopLiveSession();
    }
  }, [stopLiveSession]);

  return {
    liveConnected,
    liveConnecting,
    liveError,
    liveTranscripts,
    startLiveSession,
    stopLiveSession,
    sendLiveText,
    clearTranscripts: () => setLiveTranscripts([]),
  };
}
