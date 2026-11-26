import React, { useEffect, useRef, useState } from "react";
import {
  Send,
  Loader2,
  Globe,
  MapPin,
  MessageSquare,
  ExternalLink,
  Trash2,
} from "lucide-react";
import { ChatMessage, DecisionItem, TaskItem } from "../types";
import { createId } from "../utils/helpers";

interface ChatAssistantViewProps {
  tasks: TaskItem[];
  decisions: DecisionItem[];
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

const MODEL_OPTIONS = [
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (General)" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite (Fast)" },
  { id: "gemini-4-neon", label: "Gemini 4 Neon (Complex)" },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon (Deep Reasoning)" },
] as const;

type GroundingMode = "none" | "search" | "maps";

export const ChatAssistantView: React.FC<ChatAssistantViewProps> = ({
  tasks,
  decisions,
  onNotify,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [selectedModel, setSelectedModel] = useState<string>("gemini-4-hydrogen");
  const [groundingMode, setGroundingMode] = useState<GroundingMode>("none");
  const [isSending, setIsSending] = useState(false);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(
    null
  );
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const requestLocationIfNeeded = () => {
    if (coords || typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      () => {
        // Optional geolocation declined; proceed without coordinates
      },
      { timeout: 5000 }
    );
  };

  const handleSelectGrounding = (mode: GroundingMode) => {
    setGroundingMode(mode);
    if (mode === "maps") {
      requestLocationIfNeeded();
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;

    const userMsg: ChatMessage = {
      id: createId("msg"),
      role: "user",
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setIsSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          message: trimmed,
          model: selectedModel,
          groundingMode,
          location: groundingMode === "maps" ? coords : null,
          workspaceContext: {
            openTasksCount: tasks.filter((t) => !t.done).length,
            decisionsCount: decisions.length,
            recentTasks: tasks
              .slice(0, 8)
              .map((t) => `${t.title} (${t.owner}, due ${t.deadline})`),
            recentDecisions: decisions.slice(-8).map((d) => d.text),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to get response from Gemini.");
      }

      const modelMsg: ChatMessage = {
        id: createId("msg"),
        role: "model",
        text: data.reply || "No response generated.",
        model: data.model,
        groundingMode: data.groundingMode,
        links: Array.isArray(data.links) ? data.links : [],
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      setMessages((prev) => [...prev, modelMsg]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Chat request failed.";
      onNotify(msg, "error");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col h-[700px] max-h-[78vh]">
      {/* Toolbar */}
      <div className="p-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            MeetMind AI Assistant
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Multi-turn assistant with workspace context, Google Search, and Google Maps grounding.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Grounding Mode Segmented Control */}
          <div
            role="tablist"
            aria-label="Grounding mode"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              onClick={() => handleSelectGrounding("none")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                groundingMode === "none"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat
            </button>
            <button
              type="button"
              onClick={() => handleSelectGrounding("search")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                groundingMode === "search"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Search
            </button>
            <button
              type="button"
              onClick={() => handleSelectGrounding("maps")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                groundingMode === "maps"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              Maps
            </button>
          </div>

          <select
            aria-label="Select Gemini model"
            value={groundingMode === "none" ? selectedModel : "gemini-4-hydrogen"}
            disabled={groundingMode !== "none"}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 disabled:opacity-60"
          >
            {MODEL_OPTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              aria-label="Clear conversation"
              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Thread */}
      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-4">
            <MessageSquare className="w-7 h-7 text-slate-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Ask MeetMind anything about your work, live web data, or meeting venues
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Switch between standard reasoning models, Google Search grounding for current events, or Google Maps grounding for nearby meeting places.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {[
                {
                  label: "Summarize my open priorities",
                  mode: "none" as GroundingMode,
                },
                {
                  label: "Latest enterprise AI productivity trends",
                  mode: "search" as GroundingMode,
                },
                {
                  label: "Quiet coffee shops for a team sync near me",
                  mode: "maps" as GroundingMode,
                },
              ].map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    handleSelectGrounding(s.mode);
                    setInput(s.label);
                  }}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                }`}
              >
                {msg.text}

                {/* Grounding Links (Search & Maps) */}
                {msg.links && msg.links.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Sources
                    </div>
                    <ul className="space-y-1.5">
                      {msg.links.map((link, idx) => (
                        <li key={`${link.uri}-${idx}`} className="text-xs">
                          <a
                            href={link.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                          >
                            {link.kind === "maps" ? (
                              <MapPin className="w-3 h-3 shrink-0" />
                            ) : (
                              <Globe className="w-3 h-3 shrink-0" />
                            )}
                            <span>{link.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                          </a>
                          {link.snippets && link.snippets.length > 0 && (
                            <p className="mt-0.5 pl-4 text-slate-500 dark:text-slate-400">
                              "{link.snippets[0]}"
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums px-1">
                <span>{msg.role === "user" ? "You" : msg.model || "Gemini"}</span>
                {msg.groundingMode && msg.groundingMode !== "none" && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">
                      {msg.groundingMode === "search"
                        ? "Google Search"
                        : "Google Maps"}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{msg.timestamp}</span>
              </div>
            </div>
          ))
        )}

        {isSending && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
            <span>
              {groundingMode === "search"
                ? "Searching live web data..."
                : groundingMode === "maps"
                ? "Querying Google Maps places..."
                : "Thinking..."}
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            groundingMode === "search"
              ? "Ask a question grounded in live Google Search..."
              : groundingMode === "maps"
              ? "Find restaurants, venues, or places with Google Maps..."
              : "Ask MeetMind Copilot about tasks, decisions, or strategy..."
          }
          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </section>
  );
};
