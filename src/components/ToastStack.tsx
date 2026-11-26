import React from "react";
import { Check, AlertCircle, X } from "lucide-react";
import { ToastMessage } from "../types";

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg transition-all duration-150 ${
            toast.tone === "error"
              ? "border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/90 text-rose-900 dark:text-rose-200"
              : toast.tone === "success"
              ? "border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/90 text-emerald-900 dark:text-emerald-200"
              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {toast.tone === "success" && (
              <Check className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            {toast.tone === "error" && (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <span className="truncate font-medium">{toast.title}</span>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="p-1 rounded text-current/60 hover:text-current transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
