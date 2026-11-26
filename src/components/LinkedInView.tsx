import React, { useState } from "react";
import { Copy, Check, Loader2 } from "lucide-react";

interface LinkedInViewProps {
  stats: {
    meetings: number;
    tasks: number;
    decisions: number;
  };
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

type PostTone = "concise" | "story" | "technical";

export const LinkedInView: React.FC<LinkedInViewProps> = ({
  stats,
  onNotify,
}) => {
  const [notes, setNotes] = useState("");
  const [tone, setTone] = useState<PostTone>("concise");
  const [draftPost, setDraftPost] = useState("");
  const [isDrafting, setIsDrafting] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleInsertWorkspaceNote = () => {
    const summary = `Built and tested MeetMind AI's meeting-to-execution workflow: transcript analysis with speaker attribution, editable human-in-the-loop task approval, and cross-meeting decision conflict detection (${stats.meetings} meetings analyzed, ${stats.tasks} tasks tracked, ${stats.decisions} decisions in team memory).`;
    setNotes(summary);
  };

  const handleGenerate = async () => {
    if (!notes.trim()) {
      onNotify("Write a brief note on what you built first", "error");
      return;
    }
    setIsDrafting(true);
    try {
      const res = await fetch("/api/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: notes.trim(), tone, stats }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to draft post.");
      setDraftPost(data.post || "");
      onNotify("LinkedIn draft ready for review", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to generate post",
        "error"
      );
    } finally {
      setIsDrafting(false);
    }
  };

  const handleCopy = async () => {
    if (!draftPost.trim()) {
      onNotify("Generate or write a post draft before copying", "error");
      return;
    }
    try {
      await navigator.clipboard.writeText(draftPost);
      setCopied(true);
      onNotify("LinkedIn draft copied to clipboard", "success");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify("Clipboard unavailable. Select and copy manually.", "error");
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 max-w-4xl">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Build-in-public LinkedIn update
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Draft a concise progress update from your engineering notes. Review and publish manually.
          </p>
        </div>
        <button
          type="button"
          onClick={handleInsertWorkspaceNote}
          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          Use workspace summary
        </button>
      </div>

      <div className="mt-5 space-y-5">
        <div>
          <label
            htmlFor="post-notes"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
          >
            What did you build today?
          </label>
          <textarea
            id="post-notes"
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Example: Built meeting transcript analysis, owner/deadline extraction, and cross-meeting decision conflict detection..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-3.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: "concise", label: "Concise" },
                { id: "story", label: "Founder story" },
                { id: "technical", label: "Technical" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTone(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  tone === opt.id
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isDrafting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isDrafting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isDrafting ? "Drafting post..." : "Generate LinkedIn draft"}
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="post-output"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Post draft
            </label>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {draftPost.length} chars
            </span>
          </div>
          <textarea
            id="post-output"
            rows={9}
            value={draftPost}
            onChange={(e) => setDraftPost(e.target.value)}
            placeholder="Your editable LinkedIn post draft will appear here."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-4 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Publishing is manual. Review accuracy and add official event tags before posting.
          </p>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? "Copied" : "Copy post"}
          </button>
        </div>
      </div>
    </section>
  );
};
