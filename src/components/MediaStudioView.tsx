import React, { useRef, useState } from "react";
import {
  Image as ImageIcon,
  Film,
  Clapperboard,
  Upload,
  Loader2,
  Download,
  X,
} from "lucide-react";

interface MediaStudioViewProps {
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

type StudioTab = "image" | "video-text" | "video-animate";

function readImageAsBase64(
  file: File
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const comma = dataUrl.indexOf(",");
      resolve({
        dataUrl,
        base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
        mimeType: file.type || "image/png",
      });
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

export const MediaStudioView: React.FC<MediaStudioViewProps> = ({
  onNotify,
}) => {
  const [tab, setTab] = useState<StudioTab>("image");

  // Image Create / Edit state (gemini-nano-banana-2.1)
  const [imgPrompt, setImgPrompt] = useState("");
  const [imgAspect, setImgAspect] = useState("16:9");
  const [imgSize, setImgSize] = useState("1K");
  const [editSource, setEditSource] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [generatedCaption, setGeneratedCaption] = useState("");
  const [isGeneratingImg, setIsGeneratingImg] = useState(false);

  // Text-to-Video state (gemini-omni-1.2-flash)
  const [vidPrompt, setVidPrompt] = useState("");
  const [vidAspect, setVidAspect] = useState<"16:9" | "9:16">("16:9");
  const [vidDuration, setVidDuration] = useState("6s");
  const [vidResolution, setVidResolution] = useState<"720p" | "1080p">("720p");
  const [generatedVideo, setGeneratedVideo] = useState<string | null>(null);
  const [isGeneratingVid, setIsGeneratingVid] = useState(false);

  // Animate Image state (gemini-omni-1.2-flash)
  const [animSource, setAnimSource] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [animPrompt, setAnimPrompt] = useState("");
  const [animAspect, setAnimAspect] = useState<"16:9" | "9:16">("16:9");
  const [animatedVideo, setAnimatedVideo] = useState<string | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);

  const editFileRef = useRef<HTMLInputElement>(null);
  const animFileRef = useRef<HTMLInputElement>(null);

  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imgPrompt.trim()) {
      onNotify("Enter a prompt to generate or edit an image", "error");
      return;
    }
    setIsGeneratingImg(true);
    try {
      const res = await fetch("/api/media/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: imgPrompt.trim(),
          imageBase64: editSource?.base64,
          imageMimeType: editSource?.mimeType,
          aspectRatio: imgAspect,
          imageSize: imgSize,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Image generation failed.");
      setGeneratedImage(data.imageUrl);
      setGeneratedCaption(data.caption || "");
      onNotify("Image generated with Gemini Nano Banana 2.1", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Unable to generate image",
        "error"
      );
    } finally {
      setIsGeneratingImg(false);
    }
  };

  const handleGenerateTextVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vidPrompt.trim()) {
      onNotify("Enter a prompt describing the video scene", "error");
      return;
    }
    setIsGeneratingVid(true);
    try {
      const res = await fetch("/api/media/video-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: vidPrompt.trim(),
          aspectRatio: vidAspect,
          duration: vidDuration,
          resolution: vidResolution,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Video generation failed.");
      setGeneratedVideo(data.videoUrl);
      onNotify("Video generated with Gemini Omni 1.2 Flash", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Unable to generate video",
        "error"
      );
    } finally {
      setIsGeneratingVid(false);
    }
  };

  const handleAnimateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!animSource) {
      onNotify("Upload a photo to animate first", "error");
      return;
    }
    setIsAnimating(true);
    try {
      const res = await fetch("/api/media/video-animate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: animSource.base64,
          imageMimeType: animSource.mimeType,
          prompt: animPrompt.trim(),
          aspectRatio: animAspect,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Image animation failed.");
      setAnimatedVideo(data.videoUrl);
      onNotify("Animated video ready", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Unable to animate image",
        "error"
      );
    } finally {
      setIsAnimating(false);
    }
  };

  const sendGeneratedToAnimate = () => {
    if (!generatedImage) return;
    const match = generatedImage.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return;
    setAnimSource({
      dataUrl: generatedImage,
      mimeType: match[1],
      base64: match[2],
    });
    setTab("video-animate");
    onNotify("Loaded generated image into Animate studio");
  };

  return (
    <section className="space-y-6">
      {/* Studio Mode Switcher */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        {(
          [
            { id: "image", label: "Create & edit images", icon: ImageIcon },
            { id: "video-text", label: "Generate video", icon: Film },
            { id: "video-animate", label: "Animate photo", icon: Clapperboard },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Create & Edit Images (gemini-nano-banana-2.1) */}
      {tab === "image" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleGenerateImage}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Create or edit visual assets
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Powered by gemini-nano-banana-2.1. Upload a photo optionally to edit it.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Prompt
              </label>
              <textarea
                rows={4}
                value={imgPrompt}
                onChange={(e) => setImgPrompt(e.target.value)}
                placeholder="e.g. Clean architectural slide illustration of a modern product launch roadmap on warm slate..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reference image (optional for editing)
                </label>
                {editSource && (
                  <button
                    type="button"
                    onClick={() => setEditSource(null)}
                    className="inline-flex items-center gap-1 text-xs text-rose-500 hover:underline"
                  >
                    <X className="w-3 h-3" /> Remove
                  </button>
                )}
              </div>
              {editSource ? (
                <img
                  src={editSource.dataUrl}
                  alt="Reference for editing"
                  className="w-full h-36 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => editFileRef.current?.click()}
                  className="w-full py-3 px-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload image to edit
                </button>
              )}
              <input
                ref={editFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setEditSource(await readImageAsBase64(file));
                  e.target.value = "";
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Aspect ratio
                </label>
                <select
                  value={imgAspect}
                  onChange={(e) => setImgAspect(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="4:3">4:3 Presentation</option>
                  <option value="3:4">3:4 Portrait</option>
                  <option value="9:16">9:16 Vertical</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Resolution
                </label>
                <select
                  value={imgSize}
                  onChange={(e) => setImgSize(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="1K">1K</option>
                  <option value="2K">2K</option>
                  <option value="4K">4K</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={isGeneratingImg}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors"
            >
              {isGeneratingImg && <Loader2 className="w-4 h-4 animate-spin" />}
              {isGeneratingImg
                ? "Rendering image..."
                : editSource
                ? "Edit image"
                : "Generate image"}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 min-h-[420px] flex flex-col justify-between">
            {generatedImage ? (
              <div className="space-y-4">
                <img
                  src={generatedImage}
                  alt="Generated visual asset"
                  className="w-full max-h-[480px] object-contain rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950/30"
                />
                {generatedCaption && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {generatedCaption}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={generatedImage}
                    download="meetmind-visual.png"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PNG
                  </a>
                  <button
                    type="button"
                    onClick={sendGeneratedToAnimate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    Animate into video
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
                <ImageIcon className="w-8 h-8 mb-3 text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Your generated or edited image will appear here
                </p>
                <p className="text-xs mt-1 max-w-sm">
                  Create presentation artwork, diagrams, or edit uploaded product screenshots.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Generate Video from Text (gemini-omni-1.2-flash) */}
      {tab === "video-text" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleGenerateTextVideo}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Generate video from text
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Powered by gemini-omni-1.2-flash via Interactions API.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Scene description
              </label>
              <textarea
                rows={4}
                value={vidPrompt}
                onChange={(e) => setVidPrompt(e.target.value)}
                placeholder="e.g. Smooth tracking shot across a sunlit architectural design studio as blueprints unfold on a glass desk..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Aspect ratio
                </label>
                <select
                  value={vidAspect}
                  onChange={(e) =>
                    setVidAspect(e.target.value as "16:9" | "9:16")
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Portrait</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Duration
                </label>
                <select
                  value={vidDuration}
                  onChange={(e) => setVidDuration(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="5s">5 seconds</option>
                  <option value="6s">6 seconds</option>
                  <option value="10s">10 seconds</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Resolution
                </label>
                <select
                  value={vidResolution}
                  onChange={(e) =>
                    setVidResolution(e.target.value as "720p" | "1080p")
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={isGeneratingVid}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors"
            >
              {isGeneratingVid && <Loader2 className="w-4 h-4 animate-spin" />}
              {isGeneratingVid ? "Generating video..." : "Generate video"}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 min-h-[420px] flex flex-col justify-center">
            {generatedVideo ? (
              <div className="space-y-4">
                <video
                  src={generatedVideo}
                  controls
                  autoPlay
                  loop
                  className="w-full max-h-[480px] rounded-lg border border-slate-200 dark:border-slate-800 bg-black"
                />
                <a
                  href={generatedVideo}
                  download="meetmind-video.mp4"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download MP4
                </a>
              </div>
            ) : (
              <div className="text-center text-slate-500 dark:text-slate-400">
                <Film className="w-8 h-8 mx-auto mb-3 text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Generated video will appear here
                </p>
                <p className="text-xs mt-1">
                  Supports 16:9 landscape and 9:16 portrait clips.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Animate Photo into Video (gemini-omni-1.2-flash) */}
      {tab === "video-animate" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAnimateImage}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Animate photo into video
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Upload a starting frame and direct camera motion with gemini-omni-1.2-flash.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Starting photo
                </label>
                {animSource && (
                  <button
                    type="button"
                    onClick={() => setAnimSource(null)}
                    className="inline-flex items-center gap-1 text-xs text-rose-500 hover:underline"
                  >
                    <X className="w-3 h-3" /> Change
                  </button>
                )}
              </div>
              {animSource ? (
                <img
                  src={animSource.dataUrl}
                  alt="Starting frame to animate"
                  className="w-full h-44 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => animFileRef.current?.click()}
                  className="w-full py-8 px-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors inline-flex flex-col items-center justify-center gap-2"
                >
                  <Upload className="w-5 h-5" />
                  <span>Upload a photo to animate</span>
                </button>
              )}
              <input
                ref={animFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setAnimSource(await readImageAsBase64(file));
                  e.target.value = "";
                }}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Motion prompt
              </label>
              <textarea
                rows={3}
                value={animPrompt}
                onChange={(e) => setAnimPrompt(e.target.value)}
                placeholder="e.g. Slow cinematic dolly-in while soft morning light shifts across the room..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Output aspect ratio
              </label>
              <select
                value={animAspect}
                onChange={(e) =>
                  setAnimAspect(e.target.value as "16:9" | "9:16")
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="16:9">16:9 Landscape</option>
                <option value="9:16">9:16 Portrait</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={isAnimating || !animSource}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors"
            >
              {isAnimating && <Loader2 className="w-4 h-4 animate-spin" />}
              {isAnimating ? "Animating photo..." : "Animate photo"}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 min-h-[420px] flex flex-col justify-center">
            {animatedVideo ? (
              <div className="space-y-4">
                <video
                  src={animatedVideo}
                  controls
                  autoPlay
                  loop
                  className="w-full max-h-[480px] rounded-lg border border-slate-200 dark:border-slate-800 bg-black"
                />
                <a
                  href={animatedVideo}
                  download="meetmind-animated.mp4"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download MP4
                </a>
              </div>
            ) : (
              <div className="text-center text-slate-500 dark:text-slate-400">
                <Clapperboard className="w-8 h-8 mx-auto mb-3 text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Animated clip will appear here
                </p>
                <p className="text-xs mt-1">
                  Upload any photo or send an image from the Create & Edit tab.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
