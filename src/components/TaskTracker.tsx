import React, { useMemo, useState } from "react";
import {
  Search,
  Download,
  Plus,
  Pencil,
  Trash2,
  CheckSquare,
  X,
} from "lucide-react";
import { Priority, TaskItem } from "../types";
import { exportTasksToCSV, isTaskOverdue, todayISO } from "../utils/helpers";
import { ConfirmModal } from "./ConfirmModal";

interface TaskTrackerProps {
  tasks: TaskItem[];
  onToggleTask: (id: string) => void;
  onAddTask: (task: Omit<TaskItem, "id" | "done" | "created">) => void;
  onUpdateTask: (
    id: string,
    patch: Partial<Pick<TaskItem, "title" | "owner" | "deadline" | "priority" | "meeting">>
  ) => void;
  onDeleteTask: (id: string) => void;
  onGoToMeeting: () => void;
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

type FilterMode = "all" | "open" | "done" | "overdue";

export const TaskTracker: React.FC<TaskTrackerProps> = ({
  tasks,
  onToggleTask,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onGoToMeeting,
  onNotify,
}) => {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);

  // Form state for add/edit modal
  const [formTitle, setFormTitle] = useState("");
  const [formOwner, setFormOwner] = useState("Unassigned");
  const [formDeadline, setFormDeadline] = useState(todayISO());
  const [formPriority, setFormPriority] = useState<Priority>("medium");
  const [formMeeting, setFormMeeting] = useState("Manual task");

  const openAddModal = () => {
    setEditingTask(null);
    setFormTitle("");
    setFormOwner("Unassigned");
    setFormDeadline("");
    setFormPriority("medium");
    setFormMeeting("Manual task");
    setIsAddOpen(true);
  };

  const openEditModal = (task: TaskItem) => {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormOwner(task.owner);
    setFormDeadline(task.deadline);
    setFormPriority(task.priority);
    setFormMeeting(task.meeting);
    setIsAddOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    if (editingTask) {
      onUpdateTask(editingTask.id, {
        title: formTitle.trim(),
        owner: formOwner.trim() || "Unassigned",
        deadline: formDeadline.trim() || "Not specified",
        priority: formPriority,
        meeting: formMeeting.trim() || "Manual task",
      });
      onNotify("Task updated", "success");
    } else {
      onAddTask({
        title: formTitle.trim(),
        owner: formOwner.trim() || "Unassigned",
        deadline: formDeadline.trim() || "Not specified",
        priority: formPriority,
        meeting: formMeeting.trim() || "Manual task",
      });
      onNotify("Task added to tracker", "success");
    }
    setIsAddOpen(false);
    setEditingTask(null);
  };

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      const matchesQuery =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.owner.toLowerCase().includes(q);
      const matchesFilter =
        filter === "all" ||
        (filter === "open" && !t.done) ||
        (filter === "done" && t.done) ||
        (filter === "overdue" && isTaskOverdue(t));
      return matchesQuery && matchesFilter;
    });
  }, [tasks, search, filter]);

  const counts = useMemo(
    () => ({
      all: tasks.length,
      open: tasks.filter((t) => !t.done).length,
      done: tasks.filter((t) => t.done).length,
      overdue: tasks.filter(isTaskOverdue).length,
    }),
    [tasks]
  );

  const handleExport = () => {
    if (tasks.length === 0) {
      onNotify("No tasks to export yet", "error");
      return;
    }
    exportTasksToCSV(tasks);
    onNotify(`Exported ${tasks.length} tasks to CSV`, "success");
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
      {/* Prominent Search Bar at the very top of TaskTracker */}
      <div className="p-5 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A]/60 rounded-t-xl">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search tasks by title or owner"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks by title or owner..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] pl-10 pr-9 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Showing {filteredTasks.length} of {tasks.length} tasks
          </div>
        </div>
      </div>

      {/* Header & Controls */}
      <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Execution tracker
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Filter by title or owner, update status, and export approved commitments.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add task
            </button>
          </div>
        </div>

        {/* Segmented Status Filters */}
        <div className="flex items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter tasks"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 self-start"
          >
            {(
              [
                { id: "all", label: "All" },
                { id: "open", label: "Open" },
                { id: "done", label: "Completed" },
                { id: "overdue", label: "Overdue" },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  {tab.label}{" "}
                  <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500 ml-1">
                    {counts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Data Table / Rows */}
      {filteredTasks.length === 0 ? (
        <div className="py-16 px-6 text-center">
          <CheckSquare className="w-7 h-7 mx-auto text-slate-400 mb-3" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tasks.length === 0
              ? "No approved tasks yet"
              : "No tasks match your current filter"}
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {tasks.length === 0
              ? "Analyze a meeting transcript and approve the extracted actions, or add a task manually."
              : "Try clearing your search query or switching to another status tab."}
          </p>
          {tasks.length === 0 && (
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onGoToMeeting}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                Analyze first meeting
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Add manual task
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 pl-6 pr-3 w-10">Done</th>
                <th className="py-3 px-3">Task</th>
                <th className="py-3 px-3 whitespace-nowrap">Owner</th>
                <th className="py-3 px-3 whitespace-nowrap">Deadline</th>
                <th className="py-3 px-3 whitespace-nowrap">Priority</th>
                <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredTasks.map((task) => {
                const overdue = isTaskOverdue(task);
                return (
                  <tr
                    key={task.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 pl-6 pr-3 align-top">
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => onToggleTask(task.id)}
                        aria-label={`Mark "${task.title}" as ${
                          task.done ? "open" : "completed"
                        }`}
                        className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </td>
                    <td className="py-3.5 px-3 align-top min-w-[240px]">
                      <div
                        className={`font-medium leading-snug ${
                          task.done
                            ? "line-through text-slate-400 dark:text-slate-500"
                            : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {task.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {task.meeting}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 align-top whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {task.owner || "Unassigned"}
                    </td>
                    <td className="py-3.5 px-3 align-top whitespace-nowrap font-mono text-xs tabular-nums">
                      <span
                        className={
                          overdue
                            ? "text-rose-600 dark:text-rose-400 font-medium"
                            : "text-slate-600 dark:text-slate-300"
                        }
                      >
                        {task.deadline || "Not specified"}
                      </span>
                      {overdue && (
                        <span className="ml-2 text-rose-600 dark:text-rose-400 font-sans font-semibold">
                          · Overdue
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 align-top whitespace-nowrap text-xs font-medium">
                      <span
                        className={
                          task.priority === "high"
                            ? "text-rose-600 dark:text-rose-400"
                            : task.priority === "low"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }
                      >
                        {task.priority === "high"
                          ? "High"
                          : task.priority === "low"
                          ? "Low"
                          : "Medium"}
                      </span>
                    </td>
                    <td className="py-3.5 pl-3 pr-6 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          aria-label={`Edit ${task.title}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(task)}
                          aria-label={`Delete ${task.title}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Task Modal */}
      {isAddOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setIsAddOpen(false)}
        >
          <form
            onSubmit={handleSaveForm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingTask ? "Edit task" : "Add task"}
              </h3>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Task description
              </label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Finalize checkout QA checklist"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Owner
                </label>
                <input
                  type="text"
                  value={formOwner}
                  onChange={(e) => setFormOwner(e.target.value)}
                  placeholder="Unassigned"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Deadline (YYYY-MM-DD or phrase)
                </label>
                <input
                  type="text"
                  value={formDeadline}
                  onChange={(e) => setFormDeadline(e.target.value)}
                  placeholder="2026-11-25"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Priority
                </label>
                <select
                  value={formPriority}
                  onChange={(e) => setFormPriority(e.target.value as Priority)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Meeting source
                </label>
                <input
                  type="text"
                  value={formMeeting}
                  onChange={(e) => setFormMeeting(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                {editingTask ? "Save changes" : "Create task"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete task"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.title}" from the execution tracker?`
            : ""
        }
        confirmLabel="Delete task"
        tone="danger"
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteTask(deleteTarget.id);
            onNotify("Task removed");
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
};
