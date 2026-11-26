import React, { useEffect, useRef, useState } from "react";
import {
  Upload,
  Loader2,
  Check,
  Trash2,
  Plus,
  AlertTriangle,
  FileText,
  ArrowRight,
  Mic,
  Square,
} from "lucide-react";
import {
  DecisionItem,
  MeetingDraft,
  Priority,
} from "../types";
import { SAMPLE_TRANSCRIPTS } from "../data/samples";
import { createId, todayISO } from "../utils/helpers";
import { ConfirmModal } from "./ConfirmModal";

interface MeetingWorkspaceProps {
  decisions: DecisionItem[];
  draft: MeetingDraft | null;
  setDraft: React.Dispatch<React.SetStateAction<MeetingDraft | null>>;
  onApproveDraft: (draft: MeetingDraft) => void;
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "Ingest and attribute",
    desc: "Read transcript lines and identify speakers",
  },
  {
    num: "02",
    title: "Reason and extract",
    desc: "Separate decisions, action items, owners, and due dates",
  },
  {
    num: "03",
    title: "Recall and compare",
    desc: "Check new decisions against approved team memory",
  },
  {
    num: "04",
    title: "Prepare editable draft",
    desc: "Stage structured tasks and conflict flags for review",
  },
  {
    num: "05",
    title: "Human approval",
    desc: "Commit only verified actions to your workspace",
  },
];

export const MeetingWorkspace: React.FC<MeetingWorkspaceProps> = ({
  decisions,
  draft,
  setDraft,
  onApproveDraft,
  onNotify,
}) => {
  const [title, setTitle] = useState("");
  const [transcript, setTranscript] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const sendAudioForTranscription = async (blob: Blob, mimeType: string) => {
    setIsTranscribing(true);
    setErrorMsg(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const res = typeof reader.result === "string" ? reader.result : "";
          const idx = res.indexOf(",");
          resolve(idx >= 0 ? res.slice(idx + 1) : res);
        };
        reader.onerror = () => reject(new Error("Failed to read audio file."));
        reader.readAsDataURL(blob);
      });

      const res = await fetch("/api/transcribe-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: mimeType || "audio/webm",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Audio transcription failed.");
      }
      const text = (data.transcript || "").trim();
      if (text) {
        setTranscript((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
        onNotify("Audio transcribed with Gemini 3.5 Transcribe", "success");
      } else {
        onNotify("No speech detected in audio recording", "error");
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to transcribe audio.";
      setErrorMsg(msg);
      onNotify(msg, "error");
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: preferredMime });
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        if (blob.size > 0) {
          void sendAudioForTranscription(blob, preferredMime);
        }
      };

      setRecordSeconds(0);
      recorder.start();
      setIsRecording(true);
      onNotify("Recording microphone audio...");
    } catch {
      setErrorMsg(
        "Microphone access denied or unavailable. Check browser permissions."
      );
      onNotify("Unable to access microphone", "error");
    }
  };

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ""));
    }
    void sendAudioForTranscription(file, file.type || "audio/mp3");
    e.target.value = "";
  };

  const selectedTasksCount = draft
    ? draft.tasks.filter((t) => t.selected && t.title.trim()).length
    : 0;
  const selectedDecisionsCount = draft
    ? draft.decisions.filter((d) => d.selected && d.text.trim()).length
    : 0;

  const handleLoadSample = (sampleId: string) => {
    const sample = SAMPLE_TRANSCRIPTS.find((s) => s.id === sampleId);
    if (!sample) return;
    setTitle(sample.title);
    setTranscript(sample.transcript);
    setErrorMsg(null);
    onNotify(`Loaded "${sample.title}" sample`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setTranscript(content);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.txt$/i, ""));
      }
      setErrorMsg(null);
      onNotify(`Loaded ${file.name}`);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleAnalyze = async () => {
    if (!transcript.trim()) {
      setErrorMsg("Paste a meeting transcript or load a sample before analyzing.");
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/analyze-meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "Untitled meeting",
          transcript: transcript.trim(),
          existingDecisions: decisions.map((d) => ({
            text: d.text,
            meeting: d.meeting,
            date: d.date,
          })),
          currentDate: todayISO(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to analyze transcript.");
      }

      const nextDraft: MeetingDraft = {
        title: title.trim() || "Untitled meeting",
        summary: data.summary || "Meeting analyzed.",
        speakers: Array.isArray(data.speakers) ? data.speakers : [],
        tasks: (Array.isArray(data.tasks) ? data.tasks : []).map(
          (t: { title: string; owner: string; deadline: string; priority: Priority }) => ({
            id: createId("dt"),
            selected: true,
            title: t.title,
            owner: t.owner || "Unassigned",
            deadline: t.deadline || "Not specified",
            priority: t.priority || "medium",
          })
        ),
        decisions: (Array.isArray(data.decisions) ? data.decisions : []).map(
          (d: { text: string }) => ({
            id: createId("dd"),
            selected: true,
            text: d.text,
          })
        ),
        conflicts: (Array.isArray(data.conflicts) ? data.conflicts : []).map(
          (c: { newDecision: string; earlierDecision: string; reason: string }) => ({
            id: createId("cf"),
            newDecision: c.newDecision,
            earlierDecision: c.earlierDecision,
            reason: c.reason,
          })
        ),
      };

      setDraft(nextDraft);
      onNotify("Draft ready for human review", "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to analyze meeting.";
      setErrorMsg(msg);
      onNotify(msg, "error");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const updateDraftTask = (
    id: string,
    patch: Partial<{
      selected: boolean;
      title: string;
      owner: string;
      deadline: string;
      priority: Priority;
    }>
  ) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
          }
        : null
    );
  };

  const addDraftTask = () => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            tasks: [
              ...prev.tasks,
              {
                id: createId("dt"),
                selected: true,
                title: "",
                owner: "Unassigned",
                deadline: "Not specified",
                priority: "medium",
              },
            ],
          }
        : null
    );
  };

  const removeDraftTask = (id: string) => {
    setDraft((prev) =>
      prev ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== id) } : null
    );
  };

  const updateDraftDecision = (
    id: string,
    patch: Partial<{ selected: boolean; text: string }>
  ) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            decisions: prev.decisions.map((d) =>
              d.id === id ? { ...d, ...patch } : d
            ),
          }
        : null
    );
  };

  const dismissConflict = (id: string) => {
    setDraft((prev) =>
      prev
        ? { ...prev, conflicts: prev.conflicts.filter((c) => c.id !== id) }
        : null
    );
  };

  const handleConfirmApproval = () => {
    if (!draft) return;
    setConfirmApproveOpen(false);
    onApproveDraft(draft);
    setTitle("");
    setTranscript("");
  };

  return (
    <div className="space-y-8">
      {/* Main Input + Workflow Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Transcript Intake */}
        <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Meeting transcript
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Paste speaker notes, upload a .txt transcript, or load a sample meeting.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleRecording}
                disabled={isTranscribing || isAnalyzing}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isRecording
                    ? "border-rose-500 bg-rose-600 text-white hover:bg-rose-700"
                    : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    Stop ({Math.floor(recordSeconds / 60)}:
                    {String(recordSeconds % 60).padStart(2, "0")})
                  </>
                ) : isTranscribing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Transcribing...
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    Record audio
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                disabled={isTranscribing || isRecording}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Audio file
              </button>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleAudioFileUpload}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload .txt
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,text/plain"
                className="hidden"
                onChange={handleFileUpload}
              />
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="meeting-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Meeting title
              </label>
              <input
                id="meeting-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Product launch planning"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="meeting-transcript"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Transcript
                </label>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {transcript.trim()
                    ? `${transcript.trim().split(/\n+/).length} lines`
                    : "Format: Name: statement"}
                </span>
              </div>
              <textarea
                id="meeting-transcript"
                rows={8}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder={"Asha: We agreed to launch the new website on Friday.\nRahul: I will finish the landing page by Wednesday.\nMaya: I will test the payment flow by Thursday."}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors resize-y"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={isAnalyzing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white transition-colors whitespace-nowrap shrink-0"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing transcript...
                    </>
                  ) : (
                    <>
                      Analyze meeting
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {SAMPLE_TRANSCRIPTS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleLoadSample(s.id)}
                    disabled={isAnalyzing}
                    className="px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              AI extracts explicit facts and checks saved team memory. Always review every action item before approval.
            </p>
          </div>
        </section>

        {/* 5-Step Agent Workflow */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Agent workflow
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              From raw conversation to verified execution.
            </p>
          </div>

          <ol className="divide-y divide-slate-200 dark:divide-slate-800 mt-1">
            {WORKFLOW_STEPS.map((step, idx) => {
              const isCompleted =
                (isAnalyzing && idx < 2) || (Boolean(draft) && idx < 4);
              const isCurrent =
                (isAnalyzing && (idx === 1 || idx === 2)) ||
                (Boolean(draft) && idx === 4);

              return (
                <li key={step.num} className="py-3.5 flex items-start gap-3">
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums mt-0.5 shrink-0 ${
                      isCurrent
                        ? "text-blue-600 dark:text-blue-400"
                        : isCompleted
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {step.num}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-medium ${
                          isCurrent
                            ? "text-slate-900 dark:text-white"
                            : "text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        {step.title}
                      </span>
                      {isCurrent && (
                        <span className="text-xs font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap">
                          {isAnalyzing ? "Running" : "Reviewing"}
                        </span>
                      )}
                      {isCompleted && !isCurrent && (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {step.desc}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Memory context active:
            </span>{" "}
            <span className="font-mono tabular-nums">{decisions.length}</span>{" "}
            approved {decisions.length === 1 ? "decision" : "decisions"} will be
            compared for conflicts.
          </div>
        </aside>
      </div>

      {/* Loading Skeleton while Analyzing */}
      {isAnalyzing && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
            Extracting decisions, owners, deadlines, and checking cross-meeting memory...
          </div>
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
            <div className="lg:col-span-7 space-y-3">
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
            </div>
            <div className="lg:col-span-5 space-y-3">
              <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
              <div className="h-16 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
            </div>
          </div>
        </section>
      )}

      {/* Human-in-the-Loop Draft Review */}
      {!isAnalyzing && draft && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Editable Draft Action Items */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Draft action items
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Verify owners, deadlines, and priority before approving into the tracker.
                </p>
              </div>
              <button
                type="button"
                onClick={addDraftTask}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add item
              </button>
            </div>

            {draft.tasks.length === 0 ? (
              <div className="py-10 text-center">
                <FileText className="w-6 h-6 mx-auto text-slate-400 mb-2" />
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No explicit action items were found in this transcript.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {draft.tasks.map((task) => (
                  <div key={task.id} className="py-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={task.selected}
                        onChange={(e) =>
                          updateDraftTask(task.id, { selected: e.target.checked })
                        }
                        aria-label={`Select action item ${task.title}`}
                        className="mt-2.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                      />
                      <input
                        type="text"
                        value={task.title}
                        onChange={(e) =>
                          updateDraftTask(task.id, { title: e.target.value })
                        }
                        placeholder="Action item description"
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => removeDraftTask(task.id)}
                        aria-label="Remove draft action item"
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="pl-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Owner
                        </label>
                        <input
                          type="text"
                          value={task.owner}
                          onChange={(e) =>
                            updateDraftTask(task.id, { owner: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Deadline
                        </label>
                        <input
                          type="text"
                          value={task.deadline}
                          onChange={(e) =>
                            updateDraftTask(task.id, { deadline: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Priority
                        </label>
                        <select
                          value={task.priority}
                          onChange={(e) =>
                            updateDraftTask(task.id, {
                              priority: e.target.value as Priority,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                        >
                          <option value="high">High priority</option>
                          <option value="medium">Medium priority</option>
                          <option value="low">Low priority</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {selectedTasksCount} tasks · {selectedDecisionsCount} decisions selected
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(null);
                    onNotify("Draft discarded");
                  }}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmApproveOpen(true)}
                  disabled={selectedTasksCount === 0 && selectedDecisionsCount === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="w-4 h-4" />
                  Approve selected actions
                </button>
              </div>
            </div>
          </div>

          {/* Summary, Decisions & Conflict Check */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-6">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Summary and decisions
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {draft.summary}
              </p>
              <div className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                Speakers:{" "}
                <span className="text-slate-700 dark:text-slate-300">
                  {draft.speakers.length > 0
                    ? draft.speakers.join(" · ")
                    : "Not identified"}
                </span>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Extracted decisions ({draft.decisions.length})
              </h4>
              {draft.decisions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No team decisions extracted from this meeting.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {draft.decisions.map((decision) => (
                    <div
                      key={decision.id}
                      className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3"
                    >
                      <input
                        type="checkbox"
                        checked={decision.selected}
                        onChange={(e) =>
                          updateDraftDecision(decision.id, {
                            selected: e.target.checked,
                          })
                        }
                        aria-label="Include decision in team memory"
                        className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                      />
                      <textarea
                        rows={2}
                        value={decision.text}
                        onChange={(e) =>
                          updateDraftDecision(decision.id, { text: e.target.value })
                        }
                        className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none resize-none leading-snug"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Memory conflict check
                </h4>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {draft.conflicts.length}{" "}
                  {draft.conflicts.length === 1 ? "flag" : "flags"}
                </span>
              </div>

              {draft.conflicts.length === 0 ? (
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  No conflicts detected against {decisions.length} saved{" "}
                  {decisions.length === 1 ? "decision" : "decisions"}. Verify
                  critical timeline changes manually.
                </p>
              ) : (
                <div className="space-y-3">
                  {draft.conflicts.map((conflict) => (
                    <div
                      key={conflict.id}
                      className="rounded-lg border border-rose-300 dark:border-rose-900/80 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Conflict detected
                        </span>
                        <button
                          type="button"
                          onClick={() => dismissConflict(conflict.id)}
                          className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                        >
                          Dismiss
                        </button>
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        New: {conflict.newDecision}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Earlier memory: {conflict.earlierDecision}
                      </p>
                      <p className="text-xs text-rose-700 dark:text-rose-300/90">
                        {conflict.reason}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <ConfirmModal
        open={confirmApproveOpen}
        title="Approve meeting actions"
        description={`Save ${selectedTasksCount} ${
          selectedTasksCount === 1 ? "task" : "tasks"
        } to your execution tracker and commit ${selectedDecisionsCount} ${
          selectedDecisionsCount === 1 ? "decision" : "decisions"
        } to local team memory?`}
        confirmLabel="Approve and save"
        onConfirm={handleConfirmApproval}
        onCancel={() => setConfirmApproveOpen(false)}
      />
    </div>
  );
};
