import React, { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneCall, PhoneOff, Volume2 } from "lucide-react";

interface LiveVoiceViewProps {
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

interface TranscriptTurn {
  id: string;
  speaker: "You" | "MeetMind";
  text: string;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

export const LiveVoiceView: React.FC<LiveVoiceViewProps> = ({ onNotify }) => {
  const [status, setStatus] = useState<
    "disconnected" | "connecting" | "connected"
  >("disconnected");
  const [muted, setMuted] = useState(false);
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [inputLevel, setInputLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mutedRef = useRef(false);
  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const stopPlayback = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
  };

  const cleanupSession = () => {
    stopPlayback();
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }
    setInputLevel(0);
    setStatus("disconnected");
  };

  useEffect(() => {
    return () => cleanupSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scheduleAudioChunk = (base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const samples = pcm16Base64ToFloat32(base64Pcm);
    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter(
        (s) => s !== source
      );
    };
  };

  const appendTranscript = (speaker: "You" | "MeetMind", chunk: string) => {
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text}${chunk}` },
        ];
      }
      return [
        ...prev,
        { id: `${Date.now()}_${Math.random()}`, speaker, text: chunk },
      ];
    });
  };

  const handleStart = async () => {
    if (status !== "disconnected") return;
    setStatus("connecting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${wsProto}//${window.location.host}/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          if (mutedRef.current || ws.readyState !== WebSocket.OPEN) {
            setInputLevel(0);
            return;
          }
          const samples = ev.inputBuffer.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < samples.length; i++) {
            sum += samples[i] * samples[i];
          }
          setInputLevel(Math.min(1, Math.sqrt(sum / samples.length) * 6));
          ws.send(JSON.stringify({ audio: float32ToPcm16Base64(samples) }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            status?: string;
            audio?: string;
            inputTranscript?: string;
            outputTranscript?: string;
            interrupted?: boolean;
            error?: string;
          };

          if (msg.status === "connected") {
            setStatus("connected");
            onNotify("Connected to Gemini 3.8 Live voice", "success");
          }
          if (msg.audio) {
            scheduleAudioChunk(msg.audio);
          }
          if (msg.inputTranscript) {
            appendTranscript("You", msg.inputTranscript);
          }
          if (msg.outputTranscript) {
            appendTranscript("MeetMind", msg.outputTranscript);
          }
          if (msg.interrupted) {
            stopPlayback();
          }
          if (msg.error) {
            onNotify(msg.error, "error");
            cleanupSession();
          }
          if (msg.status === "closed") {
            cleanupSession();
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onerror = () => {
        onNotify("Voice connection error. Please try again.", "error");
        cleanupSession();
      };

      ws.onclose = () => {
        cleanupSession();
      };
    } catch {
      onNotify(
        "Microphone permission is required for live voice conversations.",
        "error"
      );
      cleanupSession();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Live Voice Control Deck */}
      <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-6">
        <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Live voice conversation
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time bidirectional voice with Gemini 3.8 Live (16kHz input, 24kHz audio playback).
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">Session</span>
            <span
              className={`font-medium capitalize ${
                status === "connected"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : status === "connecting"
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {status}
            </span>
          </div>

          {/* Static Audio Input Level Meter */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Microphone level</span>
              <span className="font-mono tabular-nums">
                {Math.round(inputLevel * 100)}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-400 transition-transform duration-75 origin-left"
                style={{ transform: `scaleX(${Math.max(0.02, inputLevel)})` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {status === "disconnected" ? (
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
              >
                <PhoneCall className="w-4 h-4" />
                Start voice session
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={cleanupSession}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-colors whitespace-nowrap"
                >
                  <PhoneOff className="w-4 h-4" />
                  End session
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {muted ? (
                    <>
                      <MicOff className="w-4 h-4 text-rose-500" />
                      Unmute mic
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      Mute mic
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
          Speak naturally to rehearse stakeholder updates, review decisions, or talk through action items. You can interrupt the assistant mid-sentence at any time.
        </p>
      </section>

      {/* Live Transcript Log */}
      <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col h-[520px]">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Live conversation transcript
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Real-time captions from your microphone and Gemini audio output.
            </p>
          </div>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Clear log
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {turns.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
              <Volume2 className="w-6 h-6 mb-2 text-slate-400" />
              <p className="text-sm">
                Start a voice session and begin speaking to see live captions here.
              </p>
            </div>
          ) : (
            turns.map((t) => (
              <div key={t.id} className="space-y-1">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t.speaker}
                </div>
                <p className="text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                  {t.text}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
