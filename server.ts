import "dotenv/config";
import http from "http";
import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Type,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_MODEL = "gemini-4-hydrogen";

const ALLOWED_CHAT_MODELS = new Set([
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-4-neon",
  "gemini-4-carbon",
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error("Gemini API key is not configured. Please check Settings > Secrets."),
      { status: 500 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; code?: number; message?: string };
  const status =
    typeof e?.status === "number"
      ? e.status
      : typeof e?.code === "number"
      ? e.code
      : 500;
  const rawMessage = e?.message || "Unexpected error while calling Gemini API.";

  if (
    status === 403 ||
    (status === 400 && /API_KEY_INVALID|permission/i.test(rawMessage))
  ) {
    return {
      status,
      message:
        "Gemini API authorization failed. Check your API key in Settings > Secrets.",
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      status: 429,
      message:
        "Gemini API quota exceeded. For paid models, select a billing-enabled API key in Settings > Secrets.",
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

interface ExistingDecisionInput {
  text: string;
  meeting?: string;
  date?: string;
}

interface TaskInput {
  title: string;
  owner: string;
  deadline: string;
  priority: string;
  done: boolean;
  meeting?: string;
}

interface ChatTurnInput {
  role: "user" | "model";
  text: string;
}

async function createServerApp() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // 1. Analyze meeting transcript & detect cross-meeting conflicts
  app.post("/api/analyze-meeting", async (req, res) => {
    try {
      const { title, transcript, existingDecisions, currentDate } = req.body as {
        title?: string;
        transcript?: string;
        existingDecisions?: ExistingDecisionInput[];
        currentDate?: string;
      };

      if (!transcript || !transcript.trim()) {
        return res
          .status(400)
          .json({ error: "Please provide a meeting transcript to analyze." });
      }

      const ai = getGeminiClient();
      const todayIso = currentDate || new Date().toISOString().slice(0, 10);
      const memoryContext =
        Array.isArray(existingDecisions) && existingDecisions.length > 0
          ? JSON.stringify(existingDecisions.slice(-40))
          : "[]";

      const prompt = [
        `Today's date: ${todayIso}`,
        `Meeting title: ${title?.trim() || "Untitled meeting"}`,
        `Earlier approved team decisions (team memory): ${memoryContext}`,
        `Transcript:\n${transcript.trim()}`,
      ].join("\n\n");

      const response = await ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            "You are MeetMind, a careful meeting-to-execution analyst. Extract only explicit facts stated in the transcript—never invent tasks, people, or deadlines. Distinguish firm team decisions from individual action items. Use 'Unassigned' if no task owner is named and 'Not specified' if no deadline is mentioned. Compare newly extracted decisions against the earlier approved team decisions provided; only report genuine conflicts, reversals, timeline shifts, or contradictory commitments in conflicts.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: "Concise 1-2 sentence factual summary of the meeting.",
              },
              speakers: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Unique speaker names identified in the transcript.",
              },
              decisions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: {
                      type: Type.STRING,
                      description:
                        "Clear statement of a decision agreed upon in the meeting.",
                    },
                  },
                  required: ["text"],
                },
              },
              tasks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: "Actionable task description.",
                    },
                    owner: {
                      type: Type.STRING,
                      description: "Assigned owner name or 'Unassigned'.",
                    },
                    deadline: {
                      type: Type.STRING,
                      description:
                        "Deadline string (YYYY-MM-DD or explicit phrase) or 'Not specified'.",
                    },
                    priority: {
                      type: Type.STRING,
                      description: "One of: high, medium, low.",
                    },
                  },
                  required: ["title", "owner", "deadline", "priority"],
                },
              },
              conflicts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    newDecision: {
                      type: Type.STRING,
                      description:
                        "The new decision from this transcript that conflicts.",
                    },
                    earlierDecision: {
                      type: Type.STRING,
                      description:
                        "The earlier approved decision from team memory.",
                    },
                    reason: {
                      type: Type.STRING,
                      description:
                        "Brief explanation of what changed or contradicts.",
                    },
                  },
                  required: ["newDecision", "earlierDecision", "reason"],
                },
              },
            },
            required: ["summary", "speakers", "decisions", "tasks", "conflicts"],
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);

      const normalizedTasks = Array.isArray(parsed.tasks)
        ? parsed.tasks.map((t: Record<string, unknown>) => {
            const p = String(t.priority || "medium").toLowerCase();
            return {
              title: String(t.title || "").trim(),
              owner: String(t.owner || "Unassigned").trim() || "Unassigned",
              deadline:
                String(t.deadline || "Not specified").trim() || "Not specified",
              priority: p === "high" || p === "low" ? p : "medium",
            };
          })
        : [];

      const normalizedDecisions = Array.isArray(parsed.decisions)
        ? parsed.decisions
            .map((d: Record<string, unknown>) => ({
              text: String(d.text || "").trim(),
            }))
            .filter((d: { text: string }) => d.text.length > 0)
        : [];

      const normalizedConflicts = Array.isArray(parsed.conflicts)
        ? parsed.conflicts
            .map((c: Record<string, unknown>) => ({
              newDecision: String(c.newDecision || "").trim(),
              earlierDecision: String(c.earlierDecision || "").trim(),
              reason: String(c.reason || "").trim(),
            }))
            .filter(
              (c: { newDecision: string; earlierDecision: string }) =>
                c.newDecision && c.earlierDecision
            )
        : [];

      return res.json({
        summary: String(parsed.summary || "Meeting analyzed."),
        speakers: Array.isArray(parsed.speakers)
          ? parsed.speakers.map(String)
          : [],
        decisions: normalizedDecisions,
        tasks: normalizedTasks,
        conflicts: normalizedConflicts,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Audio Transcription using gemini-3.5-transcribe
  app.post("/api/transcribe-audio", async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64) {
        return res.status(400).json({ error: "No audio recording provided." });
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || "audio/webm",
                data: audioBase64,
              },
            },
            {
              text: "Transcribe this meeting audio accurately. If distinct speakers are audible, format lines cleanly as 'Speaker 1: ...' or use spoken names when stated.",
            },
          ],
        },
      });

      return res.json({ transcript: (response.text ?? "").trim() });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Multi-turn Gemini Chatbot with Search Grounding & Maps Grounding
  app.post("/api/chat", async (req, res) => {
    try {
      const {
        history,
        message,
        model,
        groundingMode,
        location,
        workspaceContext,
      } = req.body as {
        history?: ChatTurnInput[];
        message?: string;
        model?: string;
        groundingMode?: "none" | "search" | "maps";
        location?: { latitude: number; longitude: number } | null;
        workspaceContext?: {
          openTasksCount: number;
          decisionsCount: number;
          recentTasks: string[];
          recentDecisions: string[];
        };
      };

      if (!message || !message.trim()) {
        return res.status(400).json({ error: "Please enter a message." });
      }

      const ai = getGeminiClient();
      const mode =
        groundingMode === "search" || groundingMode === "maps"
          ? groundingMode
          : "none";

      // Grounding modes always use gemini-4-hydrogen per spec
      const selectedModel =
        mode !== "none"
          ? "gemini-4-hydrogen"
          : model && ALLOWED_CHAT_MODELS.has(model)
          ? model
          : "gemini-4-hydrogen";

      const ctxLines = workspaceContext
        ? [
            `Workspace snapshot: ${workspaceContext.openTasksCount} open tasks, ${workspaceContext.decisionsCount} approved decisions.`,
            workspaceContext.recentTasks.length > 0
              ? `Recent tasks: ${workspaceContext.recentTasks.join(" | ")}`
              : "",
            workspaceContext.recentDecisions.length > 0
              ? `Recent decisions: ${workspaceContext.recentDecisions.join(" | ")}`
              : "",
          ]
            .filter(Boolean)
            .join("\n")
        : "";

      const systemInstruction = [
        "You are MeetMind Copilot, an executive operations and execution assistant inside the MeetMind workspace.",
        "Be concise, structured, and grounded in facts. When answering about tasks or decisions, rely strictly on the provided workspace snapshot.",
        ctxLines,
      ]
        .filter(Boolean)
        .join("\n\n");

      const priorTurns = Array.isArray(history)
        ? history.slice(-16).map((turn) => ({
            role: turn.role,
            parts: [{ text: turn.text }],
          }))
        : [];

      const contents = [
        ...priorTurns,
        { role: "user", parts: [{ text: message.trim() }] },
      ];

      const config: Record<string, unknown> = {
        systemInstruction,
      };

      if (mode === "search") {
        config.tools = [{ googleSearch: {} }];
      } else if (mode === "maps") {
        config.tools = [{ googleMaps: {} }];
        if (
          location &&
          typeof location.latitude === "number" &&
          typeof location.longitude === "number"
        ) {
          config.toolConfig = {
            retrievalConfig: {
              latLng: {
                latitude: location.latitude,
                longitude: location.longitude,
              },
            },
          };
        }
      }

      const response = await ai.models.generateContent({
        model: selectedModel,
        contents,
        config,
      });

      const groundingChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

      const links: {
        title: string;
        uri: string;
        kind: "web" | "maps";
        snippets?: string[];
      }[] = [];

      for (const chunk of groundingChunks as Array<Record<string, unknown>>) {
        const web = chunk.web as { uri?: string; title?: string } | undefined;
        if (web?.uri) {
          links.push({
            title: web.title || web.uri,
            uri: web.uri,
            kind: "web",
          });
        }
        const maps = chunk.maps as
          | {
              uri?: string;
              title?: string;
              placeAnswerSources?: {
                reviewSnippets?: Array<{
                  content?: string;
                  googleMapsUri?: string;
                }>;
              };
            }
          | undefined;
        if (maps?.uri) {
          const snippets = (maps.placeAnswerSources?.reviewSnippets ?? [])
            .map((r) => r.content)
            .filter((s): s is string => Boolean(s));
          links.push({
            title: maps.title || "View on Google Maps",
            uri: maps.uri,
            kind: "maps",
            snippets: snippets.length > 0 ? snippets : undefined,
          });
        }
      }

      return res.json({
        reply: (response.text ?? "").trim(),
        model: selectedModel,
        groundingMode: mode,
        links,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Create & Edit Images using gemini-nano-banana-2.1
  app.post("/api/media/image", async (req, res) => {
    try {
      const { prompt, imageBase64, imageMimeType, aspectRatio, imageSize } =
        req.body as {
          prompt?: string;
          imageBase64?: string;
          imageMimeType?: string;
          aspectRatio?: string;
          imageSize?: string;
        };

      if (!prompt || !prompt.trim()) {
        return res
          .status(400)
          .json({ error: "Please provide a prompt for image generation or editing." });
      }

      const ai = getGeminiClient();
      const parts: Array<Record<string, unknown>> = [];

      if (imageBase64) {
        parts.push({
          inlineData: {
            data: imageBase64,
            mimeType: imageMimeType || "image/png",
          },
        });
      }
      parts.push({ text: prompt.trim() });

      const response = await ai.models.generateContent({
        model: "gemini-nano-banana-2.1",
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: aspectRatio || "1:1",
            imageSize: imageSize || "1K",
          },
        },
      });

      let imageUrl: string | null = null;
      let caption = "";
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || "image/png";
          imageUrl = `data:${mime};base64,${part.inlineData.data}`;
        } else if (part.text) {
          caption += part.text;
        }
      }

      if (!imageUrl) {
        return res.status(502).json({
          error:
            caption.trim() ||
            "The model did not return an image. Try refining your prompt.",
        });
      }

      return res.json({ imageUrl, caption: caption.trim() });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Generate Video from Text using gemini-omni-1.2-flash (Interactions API)
  app.post("/api/media/video-text", async (req, res) => {
    try {
      const { prompt, aspectRatio, duration, resolution } = req.body as {
        prompt?: string;
        aspectRatio?: "16:9" | "9:16";
        duration?: string;
        resolution?: "360p" | "720p" | "1080p";
      };

      if (!prompt || !prompt.trim()) {
        return res
          .status(400)
          .json({ error: "Please enter a prompt describing the video." });
      }

      const ai = getGeminiClient();
      const safeAspect = aspectRatio === "9:16" ? "9:16" : "16:9";
      const safeResolution =
        resolution === "360p" || resolution === "1080p" ? resolution : "720p";

      const interaction = (await ai.interactions.create(
        {
          model: "gemini-omni-1.2-flash",
          input: prompt.trim(),
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: "video",
            aspect_ratio: safeAspect,
            duration: duration || "6s",
            resolution: safeResolution,
          },
        } as Parameters<typeof ai.interactions.create>[0],
        { timeout: 300000 }
      )) as { output_video?: { data?: string; mime_type?: string } };

      const videoPart = interaction.output_video;
      if (!videoPart?.data) {
        return res
          .status(502)
          .json({ error: "Video generation completed without video data." });
      }

      const mime = videoPart.mime_type || "video/mp4";
      return res.json({
        videoUrl: `data:${mime};base64,${videoPart.data}`,
        aspectRatio: safeAspect,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. Animate Image into Video using gemini-omni-1.2-flash (Interactions API)
  app.post("/api/media/video-animate", async (req, res) => {
    try {
      const { imageBase64, imageMimeType, prompt, aspectRatio } = req.body as {
        imageBase64?: string;
        imageMimeType?: string;
        prompt?: string;
        aspectRatio?: "16:9" | "9:16";
      };

      if (!imageBase64) {
        return res
          .status(400)
          .json({ error: "Please upload a starting image to animate." });
      }

      const ai = getGeminiClient();
      const safeAspect = aspectRatio === "9:16" ? "9:16" : "16:9";

      const interaction = (await ai.interactions.create(
        {
          model: "gemini-omni-1.2-flash",
          input: [
            {
              type: "image",
              mime_type: imageMimeType || "image/png",
              data: imageBase64,
            },
            {
              type: "text",
              text:
                prompt?.trim() ||
                "Subtle, cinematic camera motion bringing this scene smoothly to life.",
            },
          ],
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: "video",
            aspect_ratio: safeAspect,
          },
        } as Parameters<typeof ai.interactions.create>[0],
        { timeout: 300000 }
      )) as { output_video?: { data?: string; mime_type?: string } };

      const videoPart = interaction.output_video;
      if (!videoPart?.data) {
        return res
          .status(502)
          .json({ error: "Image animation completed without video data." });
      }

      const mime = videoPart.mime_type || "video/mp4";
      return res.json({
        videoUrl: `data:${mime};base64,${videoPart.data}`,
        aspectRatio: safeAspect,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7. Generate polished weekly team digest
  app.post("/api/generate-digest", async (req, res) => {
    try {
      const { tasks, decisions } = req.body as {
        tasks?: TaskInput[];
        decisions?: ExistingDecisionInput[];
      };

      const taskList = Array.isArray(tasks) ? tasks : [];
      const decisionList = Array.isArray(decisions) ? decisions : [];

      if (taskList.length === 0 && decisionList.length === 0) {
        return res
          .status(400)
          .json({ error: "No tasks or decisions available to summarize." });
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents: `Tasks:\n${JSON.stringify(taskList, null, 2)}\n\nRecent Approved Decisions:\n${JSON.stringify(decisionList.slice(-15), null, 2)}`,
        config: {
          systemInstruction:
            "You are an executive operations assistant. Write a concise, plain-text weekly team execution digest ready to paste into Slack or email. Group tasks cleanly by owner, highlight any overdue or high-priority items first, and end with a brief Key Decisions section. Do not use markdown asterisks or decorative emojis; use clean headings, dashes, and line breaks.",
        },
      });

      return res.json({ digest: (response.text ?? "").trim() });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 8. Generate build-in-public LinkedIn update
  app.post("/api/generate-post", async (req, res) => {
    try {
      const { notes, tone, stats } = req.body as {
        notes?: string;
        tone?: "concise" | "story" | "technical";
        stats?: { meetings: number; tasks: number; decisions: number };
      };

      if (!notes || !notes.trim()) {
        return res
          .status(400)
          .json({ error: "Please write a quick note about what you built today." });
      }

      const ai = getGeminiClient();
      const toneGuide =
        tone === "technical"
          ? "Focus on engineering craft, architecture decisions, structured extraction, and human-in-the-loop reliability."
          : tone === "story"
          ? "Write a grounded, human founder narrative focusing on the real team problem being solved."
          : "Keep it crisp, scannable, and under 160 words with short paragraphs.";

      const statsLine = stats
        ? `Optional workspace context (only mention if relevant): ${stats.meetings} meetings analyzed, ${stats.tasks} tasks tracked, ${stats.decisions} decisions logged.`
        : "";

      const response = await ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents: `Progress notes:\n${notes.trim()}\n\n${statsLine}`,
        config: {
          systemInstruction: `You write authentic, grounded build-in-public LinkedIn updates for someone building MeetMind AI (a meeting-to-execution agent with cross-meeting memory, conflict checks, and human-in-the-loop approval). ${toneGuide} Avoid cringe hype, clichés, and excessive emojis. Include 3-4 relevant hashtags at the very end. Return only the ready-to-edit post text.`,
        },
      });

      return res.json({ post: (response.text ?? "").trim() });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  // Create HTTP server so we can attach WebSocketServer for Gemini Live API (/live)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/live" });

  wss.on("connection", async (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null =
      null;

    try {
      const ai = getGeminiClient();
      liveSession = await ai.live.connect({
        model: "gemini-3.8-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction:
            "You are MeetMind Voice, a sharp, concise executive meeting assistant. Help users brainstorm decisions, rehearse updates, clarify action items, and review priorities in natural spoken conversation.",
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ status: "connected" }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const sc = message.serverContent;
            for (const part of sc?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (sc?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  inputTranscript: sc.inputTranscription.text,
                })
              );
            }
            if (sc?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  outputTranscript: sc.outputTranscription.text,
                })
              );
            }
            if (sc?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
            if (sc?.turnComplete) {
              clientWs.send(JSON.stringify({ turnComplete: true }));
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              const formatted = formatGeminiError(err);
              clientWs.send(JSON.stringify({ error: formatted.message }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ status: "closed" }));
            }
          },
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: formatted.message }));
        clientWs.close();
      }
      return;
    }

    clientWs.on("message", (raw) => {
      if (!liveSession) return;
      try {
        const payload = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
        };
        if (payload.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: payload.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (payload.text) {
          liveSession.sendRealtimeInput({ text: payload.text });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on("close", () => {
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    });
  });

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, "0.0.0.0", () => {
    console.log(`MeetMind AI server running on http://0.0.0.0:${port}`);
  });
}

createServerApp();
