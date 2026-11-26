import { TaskItem } from "../types";

export function todayISO(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 10);
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function parseDeadlineDate(raw: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

export function isTaskOverdue(task: TaskItem): boolean {
  if (task.done || !task.deadline) return false;
  const iso = parseDeadlineDate(task.deadline);
  if (!iso) return false;
  return iso < todayISO();
}

export function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`mm_${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`mm_${key}`, JSON.stringify(value));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function buildStructuredDigest(tasks: TaskItem[]): string {
  if (tasks.length === 0) return "No tasks to report yet.";
  const groups = new Map<string, TaskItem[]>();
  for (const task of tasks) {
    const owner = task.owner.trim() || "Unassigned";
    const list = groups.get(owner) ?? [];
    list.push(task);
    groups.set(owner, list);
  }
  return Array.from(groups.entries())
    .map(([owner, list]) => {
      const lines = list.map((t) => {
        const status = t.done
          ? "Completed"
          : isTaskOverdue(t)
          ? "Overdue"
          : "Open";
        return `- ${t.title} (${status} · Due ${t.deadline || "Not specified"} · ${t.priority} priority)`;
      });
      return `${owner}\n${lines.join("\n")}`;
    })
    .join("\n\n");
}

export function exportTasksToCSV(tasks: TaskItem[]): void {
  const rows = [
    ["Task", "Owner", "Deadline", "Priority", "Status", "Meeting", "Created"],
    ...tasks.map((t) => [
      t.title,
      t.owner,
      t.deadline,
      t.priority,
      t.done ? "Completed" : isTaskOverdue(t) ? "Overdue" : "Open",
      t.meeting,
      t.created,
    ]),
  ];
  const csv = rows
    .map((r) =>
      r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `meetmind-tasks-${todayISO()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
