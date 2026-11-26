import React, { useMemo, useState } from "react";
import { Search, Trash2, BookOpen, Clock } from "lucide-react";
import { DecisionItem, MeetingRecord } from "../types";
import { ConfirmModal } from "./ConfirmModal";

interface TeamMemoryViewProps {
  decisions: DecisionItem[];
  history: MeetingRecord[];
  onDeleteDecision: (id: string) => void;
  onClearMemory: () => void;
  onGoToMeeting: () => void;
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

export const TeamMemoryView: React.FC<TeamMemoryViewProps> = ({
  decisions,
  history,
  onDeleteDecision,
  onClearMemory,
  onGoToMeeting,
  onNotify,
}) => {
  const [query, setQuery] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const filteredDecisions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const reversed = [...decisions].reverse();
    if (!q) return reversed;
    return reversed.filter((d) =>
      `${d.text} ${d.meeting} ${d.date}`.toLowerCase().includes(q)
    );
  }, [decisions, query]);

  const reversedHistory = useMemo(() => [...history].reverse(), [history]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Cross-meeting decisions */}
      <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Cross-meeting team memory
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Approved decisions are checked against future transcripts to flag changes.
              </p>
            </div>
            {decisions.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-300 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors whitespace-nowrap shrink-0"
              >
                Clear memory
              </button>
            )}
          </div>

          {decisions.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search saved decisions or meetings..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] pl-9 pr-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}
        </div>

        {filteredDecisions.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <BookOpen className="w-7 h-7 mx-auto text-slate-400 mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {decisions.length === 0
                ? "No approved decisions in memory"
                : "No decisions match your search"}
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {decisions.length === 0
                ? "Approve extracted decisions from a meeting to build institutional memory."
                : "Try a different keyword or clear the search input."}
            </p>
            {decisions.length === 0 && (
              <button
                type="button"
                onClick={onGoToMeeting}
                className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                Analyze a meeting
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredDecisions.map((d) => (
              <li
                key={d.id}
                className="px-6 py-4 flex items-start justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                    {d.text}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{d.meeting}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{d.date}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteDecision(d.id);
                    onNotify("Decision removed from memory");
                  }}
                  aria-label="Remove decision"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Meeting History */}
      <aside className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className="p-6 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Meeting history
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Local record of analyzed and approved sessions.
          </p>
        </div>

        {reversedHistory.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Clock className="w-6 h-6 mx-auto text-slate-400 mb-2.5" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No meetings recorded yet.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {reversedHistory.map((item) => (
              <li key={item.id} className="px-6 py-4 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {item.date}
                  </span>
                </div>
                {item.summary && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.summary}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-0.5">
                  <span>{item.taskCount} tasks</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.decisionCount} decisions</span>
                  {item.speakers?.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">
                        {item.speakers.join(", ")}
                      </span>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <ConfirmModal
        open={confirmClearOpen}
        title="Clear team memory"
        description="Delete all saved decisions from this browser? Future conflict checks will start fresh."
        confirmLabel="Clear all decisions"
        tone="danger"
        onConfirm={() => {
          onClearMemory();
          setConfirmClearOpen(false);
          onNotify("Team memory cleared");
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};
