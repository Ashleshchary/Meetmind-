import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileText,
  CheckSquare,
  Brain,
  CalendarClock,
  BarChart3,
  Share2,
  Sun,
  Moon,
  Menu,
  X,
  MessageSquare,
  AudioLines,
  Film,
  MapPin,
  Box,
  Gamepad2,
} from "lucide-react";
import {
  DecisionItem,
  MeetingDraft,
  MeetingRecord,
  NavPage,
  SavedVenue,
  TaskItem,
  ToastMessage,
} from "./types";
import {
  createId,
  isTaskOverdue,
  loadStorage,
  parseDeadlineDate,
  saveStorage,
  todayISO,
} from "./utils/helpers";
import { MeetingWorkspace } from "./components/MeetingWorkspace";
import { TaskTracker } from "./components/TaskTracker";
import { TeamMemoryView } from "./components/TeamMemoryView";
import { WeeklyDigestView } from "./components/WeeklyDigestView";
import { InsightsView } from "./components/InsightsView";
import { LinkedInView } from "./components/LinkedInView";
import { ChatAssistantView } from "./components/ChatAssistantView";
import { LiveVoiceView } from "./components/LiveVoiceView";
import { MediaStudioView } from "./components/MediaStudioView";
import { MapsVenuesView } from "./components/MapsVenuesView";
import { Scene3DView } from "./components/Scene3DView";
import { FocusGameView } from "./components/FocusGameView";
import { ToastStack } from "./components/ToastStack";

interface NavItemConfig {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: "core" | "studio";
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: "meeting", label: "New meeting", icon: FileText, section: "core" },
  { id: "tasks", label: "Task tracker", icon: CheckSquare, section: "core" },
  { id: "memory", label: "Team memory", icon: Brain, section: "core" },
  { id: "digest", label: "Weekly digest", icon: CalendarClock, section: "core" },
  { id: "insights", label: "Insights", icon: BarChart3, section: "core" },
  { id: "linkedin", label: "LinkedIn draft", icon: Share2, section: "core" },
  { id: "chat", label: "AI assistant", icon: MessageSquare, section: "studio" },
  { id: "voice", label: "Live voice", icon: AudioLines, section: "studio" },
  { id: "studio", label: "Media studio", icon: Film, section: "studio" },
  { id: "maps", label: "Venue map", icon: MapPin, section: "studio" },
  { id: "scene3d", label: "3D command room", icon: Box, section: "studio" },
  { id: "game", label: "Focus game", icon: Gamepad2, section: "studio" },
];

export function App() {
  const [page, setPage] = useState<NavPage>("meeting");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    loadStorage<boolean>("theme_dark", true)
  );
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    loadStorage<TaskItem[]>("tasks", [])
  );
  const [decisions, setDecisions] = useState<DecisionItem[]>(() =>
    loadStorage<DecisionItem[]>("decisions", [])
  );
  const [history, setHistory] = useState<MeetingRecord[]>(() =>
    loadStorage<MeetingRecord[]>("history", [])
  );
  const [venues, setVenues] = useState<SavedVenue[]>(() =>
    loadStorage<SavedVenue[]>("venues", [])
  );
  const [draft, setDraft] = useState<MeetingDraft | null>(null);
  const [digestGenerated, setDigestGenerated] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add("dark");
    else root.classList.remove("dark");
    saveStorage("theme_dark", darkMode);
  }, [darkMode]);

  // Persist workspace data locally
  useEffect(() => saveStorage("tasks", tasks), [tasks]);
  useEffect(() => saveStorage("decisions", decisions), [decisions]);
  useEffect(() => saveStorage("history", history), [history]);
  useEffect(() => saveStorage("venues", venues), [venues]);

  // Listen for Google Maps Demo Key quota exceeded events
  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuotaExceeded);
    return () =>
      window.removeEventListener("gmp-quota-exceeded", onQuotaExceeded);
  }, []);

  // Check due-today browser reminders while page is open
  useEffect(() => {
    const checkReminders = () => {
      if (
        typeof window === "undefined" ||
        !("Notification" in window) ||
        Notification.permission !== "granted"
      ) {
        return;
      }
      const today = todayISO();
      const sessionKey = `mm_reminded_${today}`;
      if (sessionStorage.getItem(sessionKey)) return;
      const dueToday = tasks.filter(
        (t) => !t.done && parseDeadlineDate(t.deadline) === today
      );
      if (dueToday.length > 0) {
        new Notification("MeetMind: Tasks due today", {
          body: dueToday
            .slice(0, 3)
            .map((t) => t.title)
            .join(" · "),
        });
        sessionStorage.setItem(sessionKey, "1");
      }
    };
    checkReminders();
    const timer = window.setInterval(checkReminders, 60000);
    return () => window.clearInterval(timer);
  }, [tasks]);

  const notify = useCallback(
    (title: string, tone: "neutral" | "success" | "error" = "neutral") => {
      const id = createId("toast");
      setToasts((prev) => [...prev.slice(-2), { id, title, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const metrics = useMemo(() => {
    const open = tasks.filter((t) => !t.done).length;
    const done = tasks.filter((t) => t.done).length;
    const overdue = tasks.filter(isTaskOverdue).length;
    const conflicts = draft?.conflicts.length ?? 0;
    return {
      open,
      done,
      decisions: decisions.length,
      overdue,
      conflicts,
    };
  }, [tasks, decisions, draft]);

  const handleApproveDraft = (approvedDraft: MeetingDraft) => {
    const date = todayISO();
    const approvedTasks: TaskItem[] = approvedDraft.tasks
      .filter((t) => t.selected && t.title.trim())
      .map((t) => ({
        id: createId("task"),
        title: t.title.trim(),
        owner: t.owner.trim() || "Unassigned",
        deadline: t.deadline.trim() || "Not specified",
        priority: t.priority,
        done: false,
        meeting: approvedDraft.title,
        created: date,
      }));

    const approvedDecisions: DecisionItem[] = approvedDraft.decisions
      .filter((d) => d.selected && d.text.trim())
      .map((d) => ({
        id: createId("dec"),
        text: d.text.trim(),
        meeting: approvedDraft.title,
        date,
      }));

    const record: MeetingRecord = {
      id: createId("mtg"),
      title: approvedDraft.title,
      date,
      taskCount: approvedTasks.length,
      decisionCount: approvedDecisions.length,
      summary: approvedDraft.summary,
      speakers: approvedDraft.speakers,
    };

    setTasks((prev) => [...approvedTasks, ...prev]);
    setDecisions((prev) => [...prev, ...approvedDecisions]);
    setHistory((prev) => [...prev, record]);
    setDraft(null);
    notify(
      `Approved ${approvedTasks.length} tasks and ${approvedDecisions.length} decisions`,
      "success"
    );
  };

  const handleToggleTask = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
    );
  };

  const handleAddTask = (
    input: Omit<TaskItem, "id" | "done" | "created">
  ) => {
    const next: TaskItem = {
      ...input,
      id: createId("task"),
      done: false,
      created: todayISO(),
    };
    setTasks((prev) => [next, ...prev]);
  };

  const handleUpdateTask = (
    id: string,
    patch: Partial<
      Pick<TaskItem, "title" | "owner" | "deadline" | "priority" | "meeting">
    >
  ) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleDeleteDecision = (id: string) => {
    setDecisions((prev) => prev.filter((d) => d.id !== id));
  };

  const handleClearMemory = () => {
    setDecisions([]);
  };

  const handleAddVenue = (venue: SavedVenue) => {
    setVenues((prev) => [venue, ...prev]);
  };

  const handleRemoveVenue = (id: string) => {
    setVenues((prev) => prev.filter((v) => v.id !== id));
  };

  const currentNavLabel =
    NAV_ITEMS.find((n) => n.id === page)?.label ?? "New meeting";

  const isImmersiveCanvasPage = page === "scene3d" || page === "game";

  const getBadgeCount = (id: NavPage): number | null => {
    if (id === "tasks" && metrics.open > 0) return metrics.open;
    if (id === "memory" && metrics.decisions > 0) return metrics.decisions;
    if (id === "meeting" && metrics.conflicts > 0) return metrics.conflicts;
    if (id === "maps" && venues.length > 0) return venues.length;
    return null;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Wordmark */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => {
            setPage("meeting");
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
            M
          </span>
          <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white">
            MeetMind
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Workspace Navigation */}
      <nav aria-label="Workspace views" className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {(["core", "studio"] as const).map((section) => (
          <div key={section} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {section === "core" ? "Core execution" : "AI & Spatial Studio"}
            </div>
            {NAV_ITEMS.filter((item) => item.section === section).map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              const count = getBadgeCount(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPage(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? "bg-blue-50 dark:bg-blue-500/12 text-blue-700 dark:text-blue-300"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {count !== null && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        item.id === "meeting" && metrics.conflicts > 0
                          ? "text-rose-600 dark:text-rose-400 font-semibold"
                          : active
                          ? "text-blue-600 dark:text-blue-300"
                          : "text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sidebar Footer Controls */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
        <button
          type="button"
          onClick={() => setDarkMode((prev) => !prev)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <span className="flex items-center gap-2">
            {darkMode ? (
              <Sun className="w-3.5 h-3.5" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
            {darkMode ? "Light appearance" : "Dark appearance"}
          </span>
        </button>
        <p className="px-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Human approval required before committing tasks or decisions.
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-64 max-w-[82vw] h-full bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Google Maps Demo Key Quota Exceeded Banner */}
        {quotaExceeded && (
          <div className="sticky top-0 z-50 w-full bg-amber-50 border-b border-amber-300 text-amber-950 px-4 py-2.5 text-sm flex items-center justify-between gap-4 shadow-sm">
            <span>
              <strong>Google Maps quota limit reached.</strong> The free demo
              key has hit its request cap — maps and place searches may fail
              until the limit resets or you switch to your own Google Cloud
              billing key.{" "}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium hover:text-amber-800"
              >
                Learn how to switch to your own key &rarr;
              </a>
            </span>
            <button
              type="button"
              onClick={() => setQuotaExceeded(false)}
              className="shrink-0 px-2 py-0.5 text-xs font-medium rounded border border-amber-400 hover:bg-amber-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Clean Contextual Top Bar */}
        <header className="h-16 sticky top-0 z-20 flex items-center justify-between gap-6 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B1120]/90 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 dark:text-slate-500">
                Workspace
              </span>
              <span
                aria-hidden="true"
                className="text-slate-300 dark:text-slate-700"
              >
                /
              </span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="shrink-0">
            {page === "meeting" ? (
              <button
                type="button"
                onClick={() => setPage("tasks")}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Open tracker
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPage("meeting")}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
              >
                New meeting
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main
          className={`flex-1 w-full mx-auto ${
            isImmersiveCanvasPage
              ? "max-w-7xl px-4 sm:px-6 py-5 space-y-5"
              : "max-w-6xl px-4 sm:px-8 py-8 space-y-8"
          }`}
        >
          {/* Context Header & KPI Strip (hidden on immersive 3D/Game canvas views) */}
          {!isImmersiveCanvasPage && (
            <>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="max-w-2xl">
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                    {page === "meeting"
                      ? "Meetings that move work forward."
                      : currentNavLabel}
                  </h1>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Turn conversations into verified decisions, assigned tasks, and cross-meeting conflict checks with human approval.
                  </p>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                  Human approval enabled · Local browser storage
                </div>
              </div>

              {/* Unified 5-Column KPI Strip */}
              <section
                aria-label="Workspace metrics"
                className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
              >
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Open tasks
              </div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {metrics.open}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Need action
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Completed
              </div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {metrics.done}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Progress made
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Decisions
              </div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {metrics.decisions}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Team memory
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Overdue
              </div>
              <div
                className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
                  metrics.overdue > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-slate-900 dark:text-white"
                }`}
              >
                {metrics.overdue}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Past due date
              </div>
            </div>

            <div className="px-5 py-4 col-span-2 sm:col-span-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Active conflicts
              </div>
              <div
                className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
                  metrics.conflicts > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-slate-900 dark:text-white"
                }`}
              >
                {metrics.conflicts}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Review needed
              </div>
            </div>
              </section>
            </>
          )}

          {/* Active Page View */}
          {page === "meeting" && (
            <MeetingWorkspace
              decisions={decisions}
              draft={draft}
              setDraft={setDraft}
              onApproveDraft={handleApproveDraft}
              onNotify={notify}
            />
          )}

          {page === "tasks" && (
            <TaskTracker
              tasks={tasks}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onGoToMeeting={() => setPage("meeting")}
              onNotify={notify}
            />
          )}

          {page === "memory" && (
            <TeamMemoryView
              decisions={decisions}
              history={history}
              onDeleteDecision={handleDeleteDecision}
              onClearMemory={handleClearMemory}
              onGoToMeeting={() => setPage("meeting")}
              onNotify={notify}
            />
          )}

          {page === "digest" && (
            <WeeklyDigestView
              tasks={tasks}
              decisions={decisions}
              onDigestGenerated={() => setDigestGenerated(true)}
              onNotify={notify}
            />
          )}

          {page === "insights" && (
            <InsightsView
              tasks={tasks}
              decisions={decisions}
              history={history}
              digestGenerated={digestGenerated}
            />
          )}

          {page === "linkedin" && (
            <LinkedInView
              stats={{
                meetings: history.length,
                tasks: tasks.length,
                decisions: decisions.length,
              }}
              onNotify={notify}
            />
          )}

          {page === "chat" && (
            <ChatAssistantView
              tasks={tasks}
              decisions={decisions}
              onNotify={notify}
            />
          )}

          {page === "voice" && <LiveVoiceView onNotify={notify} />}

          {page === "studio" && <MediaStudioView onNotify={notify} />}

          {page === "maps" && (
            <MapsVenuesView
              venues={venues}
              onAddVenue={handleAddVenue}
              onRemoveVenue={handleRemoveVenue}
              onNotify={notify}
            />
          )}

          {page === "scene3d" && (
            <Scene3DView
              tasks={tasks}
              decisions={decisions}
              history={history}
            />
          )}

          {page === "game" && <FocusGameView />}

          {/* Quiet Footer */}
          {!isImmersiveCanvasPage && (
            <footer className="pt-6 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
              <span>MeetMind AI · Meeting-to-execution workspace</span>
              <span>Review AI suggestions before approving or exporting actions</span>
            </footer>
          )}
        </main>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
