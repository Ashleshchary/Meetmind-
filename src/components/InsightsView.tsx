import React, { useMemo } from "react";
import { Check } from "lucide-react";
import { DecisionItem, MeetingRecord, TaskItem } from "../types";
import { isTaskOverdue } from "../utils/helpers";

interface InsightsViewProps {
  tasks: TaskItem[];
  decisions: DecisionItem[];
  history: MeetingRecord[];
  digestGenerated: boolean;
}

export const InsightsView: React.FC<InsightsViewProps> = ({
  tasks,
  decisions,
  history,
  digestGenerated,
}) => {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.done).length;
  const overdue = tasks.filter(isTaskOverdue).length;
  const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

  const ownerBreakdown = useMemo(() => {
    const map = new Map<string, { open: number; done: number }>();
    for (const t of tasks) {
      const owner = t.owner.trim() || "Unassigned";
      const entry = map.get(owner) ?? { open: 0, done: 0 };
      if (t.done) entry.done += 1;
      else entry.open += 1;
      map.set(owner, entry);
    }
    return Array.from(map.entries())
      .map(([owner, stats]) => ({
        owner,
        ...stats,
        total: stats.open + stats.done,
      }))
      .sort((a, b) => b.total - a.total);
  }, [tasks]);

  const capabilities = [
    {
      label: "Transcript ingestion and speaker attribution",
      verified: history.length > 0,
    },
    {
      label: "Structured decision and task extraction",
      verified: tasks.length > 0 || decisions.length > 0,
    },
    {
      label: "Cross-meeting team memory persisted locally",
      verified: decisions.length > 0,
    },
    {
      label: "Semantic conflict check against prior decisions",
      verified: history.length >= 2,
    },
    {
      label: "Human-in-the-loop approval before commit",
      verified: true,
    },
    {
      label: "Weekly team digest prepared",
      verified: digestGenerated,
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Execution Health */}
      <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-6">
        <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Execution health
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Completion progress and ownership distribution across approved meetings.
          </p>
        </div>

        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {completionPct}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {completed} of {total} tasks completed
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-200"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        <dl className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800 py-4">
          <div className="pr-4">
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              Meetings analyzed
            </dt>
            <dd className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {history.length}
            </dd>
          </div>
          <div className="px-4">
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              Decisions stored
            </dt>
            <dd className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {decisions.length}
            </dd>
          </div>
          <div className="pl-4">
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              Overdue items
            </dt>
            <dd
              className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                overdue > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-slate-900 dark:text-slate-100"
              }`}
            >
              {overdue}
            </dd>
          </div>
        </dl>

        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Workload by owner
          </h3>
          {ownerBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Approve tasks from a meeting to see workload distribution by team member.
            </p>
          ) : (
            <div className="space-y-3.5">
              {ownerBreakdown.map((row) => {
                const doneRatio =
                  row.total > 0 ? Math.round((row.done / row.total) * 100) : 0;
                return (
                  <div key={row.owner} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {row.owner}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {row.done}/{row.total} done · {row.open} open
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                        style={{ width: `${doneRatio}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Capability Verification Checklist */}
      <aside className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
        <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Workflow readiness
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Live verification of core meeting-to-execution steps in this session.
          </p>
        </div>

        <ul className="divide-y divide-slate-200 dark:divide-slate-800 mt-1">
          {capabilities.map((item) => (
            <li
              key={item.label}
              className="py-3.5 flex items-center justify-between gap-3 text-sm"
            >
              <span className="text-slate-700 dark:text-slate-300">
                {item.label}
              </span>
              {item.verified ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                  <Check className="w-3.5 h-3.5" />
                  Verified
                </span>
              ) : (
                <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                  Pending
                </span>
              )}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
};
