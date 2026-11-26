import React, { useMemo, useState } from "react";
import { Copy, Check, Bell, Loader2, CalendarClock } from "lucide-react";
import { DecisionItem, TaskItem } from "../types";
import {
  buildStructuredDigest,
  isTaskOverdue,
  parseDeadlineDate,
} from "../utils/helpers";

interface WeeklyDigestViewProps {
  tasks: TaskItem[];
  decisions: DecisionItem[];
  onDigestGenerated: () => void;
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

export const WeeklyDigestView: React.FC<WeeklyDigestViewProps> = ({
  tasks,
  decisions,
  onDigestGenerated,
  onNotify,
}) => {
  const [digestText, setDigestText] = useState("");
  const [isPolishing, setIsPolishing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notifState, setNotifState] = useState<string>(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return "unsupported";
    }
    return Notification.permission;
  });

  const upcomingDeadlines = useMemo(() => {
    return tasks
      .filter((t) => !t.done)
      .sort((a, b) =>
        (parseDeadlineDate(a.deadline) || "9999-99-99").localeCompare(
          parseDeadlineDate(b.deadline) || "9999-99-99"
        )
      )
      .slice(0, 10);
  }, [tasks]);

  const handleBuildGrouped = () => {
    const out = buildStructuredDigest(tasks);
    setDigestText(out);
    onDigestGenerated();
    onNotify("Grouped weekly digest generated", "success");
  };

  const handlePolishWithAI = async () => {
    if (tasks.length === 0 && decisions.length === 0) {
      onNotify("Add or approve tasks before generating an AI digest", "error");
      return;
    }
    setIsPolishing(true);
    try {
      const res = await fetch("/api/generate-digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tasks, decisions }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Digest generation failed.");
      setDigestText(data.digest || "");
      onDigestGenerated();
      onNotify("Executive digest drafted", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Unable to draft digest",
        "error"
      );
    } finally {
      setIsPolishing(false);
    }
  };

  const handleCopy = async () => {
    const content = digestText.trim() || buildStructuredDigest(tasks);
    if (!digestText.trim()) setDigestText(content);
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      onNotify("Digest copied to clipboard", "success");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify("Clipboard unavailable. Select and copy manually.", "error");
    }
  };

  const handleEnableNotifications = async () => {
    if (!("Notification" in window)) {
      setNotifState("unsupported");
      onNotify("Browser notifications are not supported here", "error");
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifState(perm);
    if (perm === "granted") {
      onNotify("Browser reminders enabled while this tab is open", "success");
    } else {
      onNotify("Notification permission was not granted", "error");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Weekly Digest Generator */}
      <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Weekly team digest
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Group commitments by owner or synthesize an executive update for Slack and email.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleBuildGrouped}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            Generate grouped digest
          </button>
          <button
            type="button"
            onClick={handlePolishWithAI}
            disabled={isPolishing}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {isPolishing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isPolishing ? "Drafting..." : "Summarize with Gemini"}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 ml-auto"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? "Copied" : "Copy digest"}
          </button>
        </div>

        <textarea
          rows={12}
          value={digestText}
          onChange={(e) => setDigestText(e.target.value)}
          placeholder="Click Generate grouped digest or Summarize with Gemini to build a team update..."
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-4 text-sm font-mono leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 resize-y"
        />
      </section>

      {/* Deadline Center */}
      <aside className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Deadline center
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Upcoming and overdue open tasks ordered by due date.
          </p>
        </div>

        {upcomingDeadlines.length === 0 ? (
          <div className="py-10 text-center">
            <CalendarClock className="w-6 h-6 mx-auto text-slate-400 mb-2" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No open deadlines right now.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {upcomingDeadlines.map((task) => {
              const overdue = isTaskOverdue(task);
              return (
                <li key={task.id} className="py-3 space-y-1">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {task.title}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{task.owner || "Unassigned"}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-mono tabular-nums ${
                        overdue
                          ? "text-rose-600 dark:text-rose-400 font-medium"
                          : ""
                      }`}
                    >
                      {task.deadline || "No deadline"}
                    </span>
                    {overdue && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          Overdue
                        </span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleEnableNotifications}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5" />
              Enable browser reminders
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
              Status: {notifState === "default" ? "Not enabled" : notifState}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Due-today notifications appear only while this workspace tab remains open.
          </p>
        </div>
      </aside>
    </div>
  );
};
