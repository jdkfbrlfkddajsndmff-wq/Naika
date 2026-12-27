import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  Film,
  Gamepad2,
  History,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  Wand2,
} from "lucide-react";
import {
  createReelRenderer,
  recordVideoReelToBlob,
  type VideoReelSpec,
  type VideoScene,
} from "../lib/videoReelRenderer";
import {
  playPatternLive,
  renderPatternToWavBlob,
  type MusicPatternSpec,
} from "../lib/synthAudioEngine";
import type { NaikaSettings } from "../types/naika";

export type StudioTool = "games" | "video" | "image" | "apps" | "music" | "lab";

interface StudioPanelProps {
  settings: NaikaSettings;
  savedApiKey: string;
  initialTool?: StudioTool;
  onSpeakText: (text: string) => Promise<void>;
  onOpenSettings: () => void;
}

interface GeneratedImage {
  id: string;
  prompt: string;
  style: string;
  aspectRatio: string;
  imageDataUrl: string;
  svg?: string;
  mode: "vector" | "raster";
}

interface CodeRevision {
  id: string;
  version: number;
  title: string;
  note: string;
  html: string;
  createdAt: string;
}

const GAME_REVS_KEY = "naika_studio_game_revisions_v1";
const APP_REVS_KEY = "naika_studio_app_revisions_v1";

function loadRevs(key: string): CodeRevision[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-12) : [];
  } catch {
    return [];
  }
}

function saveRevs(key: string, items: CodeRevision[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(-12)));
  } catch {
    // ignore storage quota
  }
}

const TOOL_TABS: Array<{ id: StudioTool; label: string; icon: typeof Gamepad2 }> = [
  { id: "games", label: "Game Coder", icon: Gamepad2 },
  { id: "video", label: "Video (10–50s)", icon: Film },
  { id: "image", label: "Image Art", icon: ImageIcon },
  { id: "apps", label: "App Builder", icon: Layers },
  { id: "music", label: "Music Lab", icon: Music },
  { id: "lab", label: "Smart Lab", icon: Wand2 },
];

const GAME_PRESETS = [
  "Neon cyberpunk space shooter with bosses, powerups and shield",
  "Cyber snake with glowing trails, speed boosts and portals",
  "Futuristic brick breaker with multi-ball and laser paddle",
  "Neon drone runner dodging laser towers and collecting crystals",
  "Top-down synthwave highway drift car racer",
  "Retro asteroid miner with plasma cannons and thruster physics",
];

const GAME_REVISION_CHIPS = [
  "Add a boss fight every 500 points",
  "Make controls faster & add double jump / dash",
  "Add Tamil + English HUD labels & combo multiplier",
  "Switch colors to crimson red & gold neon",
  "Add glowing particle explosions & screen shake",
];

const VIDEO_PRESETS = [
  "Futuristic Chennai cyberpunk skyline at night with flying drones and neon rain",
  "Epic 50-second cosmic journey through glowing nebula portals and stars",
  "AI assistant Naika awakening inside a crystalline neon command room",
  "Sunset synthwave highway racing over glowing mountain horizons",
];

const VISUAL_TYPES = ["city", "starfield", "waves", "rings", "grid", "mountains", "particles", "portal"];
const CAMERA_TYPES = ["zoom_in", "zoom_out", "pan_right", "pan_left", "orbit"];

const IMAGE_STYLES = [
  "Cyberpunk Neon Vector",
  "Anime Sci-Fi Poster",
  "Minimalist Geometric Logo",
  "Cosmic Nebula Art",
  "Retro Synthwave Sunset",
  "Futuristic Blueprint",
];

const APP_PRESETS = [
  "Scientific calculator with unit converter and calculation history",
  "Pomodoro focus timer with ambient stats and task checklist",
  "Neon drum pad & synthesizer keyboard with recording",
  "Personal expense tracker with monthly budget progress bar",
];

const MUSIC_PRESETS = [
  "Energetic cyberpunk night drive synthwave beat",
  "Calm late-night lo-fi study beat with warm chords",
  "Epic futuristic sci-fi trailer pulse",
  "Upbeat retro arcade chiptune adventure loop",
];

const LAB_MODES = [
  { id: "tamil", label: "Tamil ↔ English", promptPrefix: "Translate cleanly between Tamil and English (detect input language and translate naturally):\n" },
  { id: "code", label: "Code Debugger", promptPrefix: "Find bugs, optimize, and return clean fixed code with brief bullet explanations:\n" },
  { id: "script", label: "50s Video Script", promptPrefix: "Write a tight, engaging 50-second YouTube Shorts / Reels voiceover script in the same language as the prompt:\n" },
  { id: "prompt", label: "Prompt Booster", promptPrefix: "Transform this simple idea into a detailed, cinematic prompt optimized for AI image/video/game generation:\n" },
];

async function triggerServerArtifactDownload(
  content: string,
  filename: string,
  ext: "html" | "svg" | "txt" | "json"
): Promise<{ ok: boolean; url?: string; message: string }> {
  try {
    const res = await fetch("/api/studio/store-artifact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, filename, ext }),
    });
    const data = (await res.json()) as { downloadUrl?: string; filename?: string; error?: string };
    if (!res.ok || !data.downloadUrl) {
      throw new Error(data.error || "Could not prepare download.");
    }
    const a = document.createElement("a");
    a.href = data.downloadUrl;
    a.rel = "noopener";
    a.target = "_blank";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return {
      ok: true,
      url: data.downloadUrl,
      message: `Prepared ${data.filename || filename}. Tap direct link below if download didn't start automatically.`,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Download failed." };
  }
}

export function StudioPanel({
  settings,
  savedApiKey,
  initialTool,
  onSpeakText,
  onOpenSettings,
}: StudioPanelProps) {
  const [tool, setTool] = useState<StudioTool>(initialTool || "video");

  useEffect(() => {
    if (initialTool) {
      setTool(initialTool);
    }
  }, [initialTool]);

  const buildApiPayload = useCallback(
    () => ({
      apiProvider: settings.apiProvider,
      apiKey: savedApiKey || undefined,
      apiAddress: settings.apiAddress || undefined,
      apiModel: settings.apiModel || undefined,
    }),
    [savedApiKey, settings.apiAddress, settings.apiModel, settings.apiProvider]
  );

  // --- Games State (with Live Code IDE + Persistent Revisions) ---
  const [gamePrompt, setGamePrompt] = useState(GAME_PRESETS[0]);
  const [gameRevNote, setGameRevNote] = useState("");
  const [gameBusy, setGameBusy] = useState(false);
  const [gameError, setGameError] = useState<string | null>(null);
  const [gameRevs, setGameRevs] = useState<CodeRevision[]>(() => loadRevs(GAME_REVS_KEY));
  const [activeGameRevId, setActiveGameRevId] = useState<string | null>(() => {
    const list = loadRevs(GAME_REVS_KEY);
    return list[list.length - 1]?.id || null;
  });
  const [gameHtml, setGameHtml] = useState<string>(() => {
    const list = loadRevs(GAME_REVS_KEY);
    return list[list.length - 1]?.html || "";
  });
  const [gameCodeDraft, setGameCodeDraft] = useState<string>(() => {
    const list = loadRevs(GAME_REVS_KEY);
    return list[list.length - 1]?.html || "";
  });
  const [gameTitle, setGameTitle] = useState<string>(() => {
    const list = loadRevs(GAME_REVS_KEY);
    return list[list.length - 1]?.title || "";
  });
  const [gameKey, setGameKey] = useState(0);
  const [gameViewMode, setGameViewMode] = useState<"split" | "play" | "code">("split");
  const [gameFullscreen, setGameFullscreen] = useState(false);
  const [gameDownloadInfo, setGameDownloadInfo] = useState<{ url?: string; message: string } | null>(null);
  const [copiedGame, setCopiedGame] = useState(false);

  // --- Video State (10s / 20s / 30s / 50s + Scene Editor) ---
  const [videoPrompt, setVideoPrompt] = useState(VIDEO_PRESETS[1]);
  const [videoDuration, setVideoDuration] = useState<10 | 20 | 30 | 50>(50);
  const [videoAspect, setVideoAspect] = useState<"16:9" | "9:16">("16:9");
  const [videoEngine, setVideoEngine] = useState<"reel" | "omni">("reel");
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [reelSpec, setReelSpec] = useState<VideoReelSpec | null>(null);
  const [showSceneEditor, setShowSceneEditor] = useState(false);
  const [omniVideoUrl, setOmniVideoUrl] = useState<string | null>(null);
  const [omniDownloadUrl, setOmniDownloadUrl] = useState<string | null>(null);
  const [isPlayingReel, setIsPlayingReel] = useState(false);
  const [reelTime, setReelTime] = useState(0);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<{ url: string; ext: string } | null>(null);
  const reelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const reelRafRef = useRef<number | null>(null);
  const reelLastTsRef = useRef<number | null>(null);

  // --- Image State (Batch 1/2/4 + Gallery) ---
  const [imagePrompt, setImagePrompt] = useState(
    "Futuristic crystalline AI guardian portrait in a neon cyberpunk city with glowing cyan reflections"
  );
  const [imageStyle, setImageStyle] = useState(IMAGE_STYLES[0]);
  const [imageAspect, setImageAspect] = useState<"1:1" | "16:9" | "9:16" | "4:3">("16:9");
  const [imageCount, setImageCount] = useState<1 | 2 | 4>(2);
  const [imageEngine, setImageEngine] = useState<"vector" | "raster">("vector");
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [images, setImages] = useState<GeneratedImage[]>([]);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [imageDownloadInfo, setImageDownloadInfo] = useState<{ url?: string; message: string } | null>(null);

  // --- Apps State (with Live Code + Revisions) ---
  const [appPrompt, setAppPrompt] = useState(APP_PRESETS[0]);
  const [appRevNote, setAppRevNote] = useState("");
  const [appBusy, setAppBusy] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);
  const [appRevs, setAppRevs] = useState<CodeRevision[]>(() => loadRevs(APP_REVS_KEY));
  const [activeAppRevId, setActiveAppRevId] = useState<string | null>(() => {
    const list = loadRevs(APP_REVS_KEY);
    return list[list.length - 1]?.id || null;
  });
  const [appHtml, setAppHtml] = useState(() => {
    const list = loadRevs(APP_REVS_KEY);
    return list[list.length - 1]?.html || "";
  });
  const [appCodeDraft, setAppCodeDraft] = useState(() => {
    const list = loadRevs(APP_REVS_KEY);
    return list[list.length - 1]?.html || "";
  });
  const [appTitle, setAppTitle] = useState(() => {
    const list = loadRevs(APP_REVS_KEY);
    return list[list.length - 1]?.title || "";
  });
  const [appViewMode, setAppViewMode] = useState<"split" | "play" | "code">("split");
  const [appDownloadInfo, setAppDownloadInfo] = useState<{ url?: string; message: string } | null>(null);

  // --- Music State ---
  const [musicPrompt, setMusicPrompt] = useState(MUSIC_PRESETS[0]);
  const [musicDuration, setMusicDuration] = useState<12 | 20 | 30>(20);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [pattern, setPattern] = useState<MusicPatternSpec | null>(null);
  const [isPlayingMusic, setIsPlayingMusic] = useState(false);
  const [activeStep, setActiveStep] = useState(-1);
  const [isRenderingWav, setIsRenderingWav] = useState(false);
  const [wavUrl, setWavUrl] = useState<string | null>(null);
  const stopMusicRef = useRef<(() => void) | null>(null);

  // --- Smart Lab State ---
  const [labMode, setLabMode] = useState(LAB_MODES[0].id);
  const [labInput, setLabInput] = useState("");
  const [labOutput, setLabOutput] = useState("");
  const [labBusy, setLabBusy] = useState(false);
  const [labError, setLabError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      stopMusicRef.current?.();
      if (reelRafRef.current !== null) cancelAnimationFrame(reelRafRef.current);
      if (exportedVideoUrl?.url) URL.revokeObjectURL(exportedVideoUrl.url);
      if (wavUrl) URL.revokeObjectURL(wavUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Video Reel Canvas Playback Loop
  useEffect(() => {
    if (!reelSpec || !reelCanvasRef.current) return;
    const canvas = reelCanvasRef.current;
    const w = reelSpec.aspectRatio === "9:16" ? 540 : 960;
    const h = reelSpec.aspectRatio === "9:16" ? 960 : 540;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const render = createReelRenderer(reelSpec);
    render(ctx, w, h, reelTime);
  }, [reelSpec, reelTime]);

  useEffect(() => {
    if (!isPlayingReel || !reelSpec) {
      if (reelRafRef.current !== null) {
        cancelAnimationFrame(reelRafRef.current);
        reelRafRef.current = null;
      }
      reelLastTsRef.current = null;
      return;
    }

    const tick = (ts: number) => {
      if (reelLastTsRef.current === null) reelLastTsRef.current = ts;
      const dt = (ts - reelLastTsRef.current) / 1000;
      reelLastTsRef.current = ts;

      setReelTime((prev) => {
        const next = prev + dt;
        if (next >= reelSpec.durationSeconds) {
          setIsPlayingReel(false);
          return reelSpec.durationSeconds;
        }
        return next;
      });
      reelRafRef.current = requestAnimationFrame(tick);
    };
    reelRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (reelRafRef.current !== null) cancelAnimationFrame(reelRafRef.current);
    };
  }, [isPlayingReel, reelSpec]);

  // --- Handlers ---
  const handleGenerateGame = async (isRevision = false, customNote?: string) => {
    const revText = (customNote ?? gameRevNote).trim();
    if (isRevision && (!revText || !gameCodeDraft)) return;
    setGameBusy(true);
    setGameError(null);
    setGameDownloadInfo(null);
    try {
      const res = await fetch("/api/studio/game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: gamePrompt,
          currentHtml: isRevision ? gameCodeDraft : undefined,
          revisionNote: isRevision ? revText : undefined,
          ...buildApiPayload(),
        }),
      });
      const data = (await res.json()) as { title?: string; html?: string; error?: string };
      if (!res.ok || !data.html) throw new Error(data.error || "Could not create game.");

      const nextRev: CodeRevision = {
        id: `${Date.now()}`,
        version: isRevision ? gameRevs.length + 1 : gameRevs.length + 1,
        title: data.title || gameTitle || "Naika Game",
        note: isRevision ? revText : gamePrompt.slice(0, 48),
        html: data.html,
        createdAt: new Date().toLocaleTimeString(),
      };
      const updated = [...gameRevs, nextRev].slice(-12);
      setGameRevs(updated);
      saveRevs(GAME_REVS_KEY, updated);
      setActiveGameRevId(nextRev.id);
      setGameTitle(nextRev.title);
      setGameHtml(data.html);
      setGameCodeDraft(data.html);
      setGameKey((k) => k + 1);
      if (isRevision) setGameRevNote("");
    } catch (err) {
      setGameError(err instanceof Error ? err.message : "Game generation failed.");
    } finally {
      setGameBusy(false);
    }
  };

  const handleSelectGameRev = (rev: CodeRevision) => {
    setActiveGameRevId(rev.id);
    setGameTitle(rev.title);
    setGameHtml(rev.html);
    setGameCodeDraft(rev.html);
    setGameKey((k) => k + 1);
  };

  const handleApplyEditedGameCode = () => {
    setGameHtml(gameCodeDraft);
    setGameKey((k) => k + 1);
  };

  const handleGenerateApp = async (isRevision = false) => {
    const revText = appRevNote.trim();
    if (isRevision && (!revText || !appCodeDraft)) return;
    setAppBusy(true);
    setAppError(null);
    setAppDownloadInfo(null);
    try {
      const res = await fetch("/api/studio/app", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: appPrompt,
          currentHtml: isRevision ? appCodeDraft : undefined,
          revisionNote: isRevision ? revText : undefined,
          ...buildApiPayload(),
        }),
      });
      const data = (await res.json()) as { title?: string; html?: string; error?: string };
      if (!res.ok || !data.html) throw new Error(data.error || "Could not create app.");

      const nextRev: CodeRevision = {
        id: `${Date.now()}`,
        version: appRevs.length + 1,
        title: data.title || appTitle || "Naika Mini-App",
        note: isRevision ? revText : appPrompt.slice(0, 48),
        html: data.html,
        createdAt: new Date().toLocaleTimeString(),
      };
      const updated = [...appRevs, nextRev].slice(-12);
      setAppRevs(updated);
      saveRevs(APP_REVS_KEY, updated);
      setActiveAppRevId(nextRev.id);
      setAppTitle(nextRev.title);
      setAppHtml(data.html);
      setAppCodeDraft(data.html);
      if (isRevision) setAppRevNote("");
    } catch (err) {
      setAppError(err instanceof Error ? err.message : "App generation failed.");
    } finally {
      setAppBusy(false);
    }
  };

  const handleGenerateVideo = async () => {
    setVideoBusy(true);
    setVideoError(null);
    setOmniVideoUrl(null);
    setOmniDownloadUrl(null);
    setExportedVideoUrl(null);
    setIsPlayingReel(false);
    setReelTime(0);

    try {
      if (videoEngine === "omni") {
        if (!savedApiKey) {
          throw new Error(
            "Enter your own paid Gemini API key in Settings to use Omni Flash AI video (up to 30s), or use Motion Reel (Free) for instant 10s / 20s / 30s / 50s videos!"
          );
        }
        const safeDur = videoDuration === 50 ? 30 : videoDuration;
        const res = await fetch("/api/studio/video-omni", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: videoPrompt,
            durationSeconds: safeDur,
            aspectRatio: videoAspect,
            resolution: "720p",
            ...buildApiPayload(),
          }),
        });
        const data = (await res.json()) as {
          videoUrl?: string;
          downloadUrl?: string;
          error?: string;
        };
        if (!res.ok || !data.videoUrl) {
          throw new Error(data.error || "Could not generate AI video.");
        }
        setOmniVideoUrl(data.videoUrl);
        setOmniDownloadUrl(data.downloadUrl || `${data.videoUrl}?download=1`);
        setReelSpec(null);
        return;
      }

      const res = await fetch("/api/studio/video-reel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: videoPrompt,
          durationSeconds: videoDuration,
          aspectRatio: videoAspect,
          ...buildApiPayload(),
        }),
      });
      const data = (await res.json()) as VideoReelSpec & { error?: string };
      if (!res.ok || !Array.isArray(data.scenes)) {
        throw new Error(data.error || "Could not build video storyboard.");
      }
      setReelSpec(data);
      setReelTime(0);
      setIsPlayingReel(true);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : "Video generation failed.");
    } finally {
      setVideoBusy(false);
    }
  };

  const handleUpdateScene = (idx: number, patch: Partial<VideoScene>) => {
    setReelSpec((prev) => {
      if (!prev) return prev;
      const scenes = prev.scenes.map((sc, i) => (i === idx ? { ...sc, ...patch } : sc));
      return { ...prev, scenes };
    });
  };

  const handleExportReelVideo = async () => {
    if (!reelSpec) return;
    setIsPlayingReel(false);
    setExportProgress(1);
    setVideoError(null);
    if (exportedVideoUrl?.url) URL.revokeObjectURL(exportedVideoUrl.url);
    setExportedVideoUrl(null);
    try {
      const result = await recordVideoReelToBlob(reelSpec, (pct) => setExportProgress(pct));
      const url = URL.createObjectURL(result.blob);
      setExportedVideoUrl({ url, ext: result.ext });
      const a = document.createElement("a");
      a.href = url;
      a.download = `naika-video-${reelSpec.durationSeconds}s.${result.ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : "Could not export video.");
    } finally {
      setExportProgress(null);
    }
  };

  const handleGenerateImage = async () => {
    setImageBusy(true);
    setImageError(null);
    setImageDownloadInfo(null);
    try {
      const endpoint = imageEngine === "raster" ? "/api/studio/image" : "/api/studio/svg-image";
      if (imageEngine === "raster" && !savedApiKey) {
        throw new Error(
          "Enter your own Gemini or OpenAI API key in Settings for raster photos, or switch to Vector Art (Free) to generate 1, 2, or 4 images instantly!"
        );
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: imagePrompt,
          style: imageStyle,
          aspectRatio: imageAspect,
          count: imageEngine === "vector" ? imageCount : 1,
          ...buildApiPayload(),
        }),
      });
      const data = (await res.json()) as {
        imageDataUrl?: string;
        svg?: string;
        mode?: "vector" | "raster";
        images?: Array<{ imageDataUrl: string; svg?: string; mode?: "vector" | "raster" }>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not generate image.");

      const list = Array.isArray(data.images) && data.images.length > 0
        ? data.images
        : data.imageDataUrl
        ? [{ imageDataUrl: data.imageDataUrl, svg: data.svg, mode: data.mode || imageEngine }]
        : [];
      if (list.length === 0) throw new Error("No images returned.");

      const now = Date.now();
      const created: GeneratedImage[] = list.map((it, idx) => ({
        id: `${now}-${idx}`,
        prompt: imagePrompt,
        style: imageStyle,
        aspectRatio: imageAspect,
        imageDataUrl: it.imageDataUrl,
        svg: it.svg,
        mode: it.mode || imageEngine,
      }));
      setImages((prev) => [...created, ...prev].slice(0, 20));
      setActiveImageId(created[0].id);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "Image generation failed.");
    } finally {
      setImageBusy(false);
    }
  };

  const handleDownloadPngFromImage = async (img: GeneratedImage) => {
    if (img.mode === "raster") {
      const a = document.createElement("a");
      a.href = img.imageDataUrl;
      a.download = `naika-image-${img.id}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    const imageEl = new Image();
    imageEl.onload = () => {
      const canvas = document.createElement("canvas");
      const w = img.aspectRatio === "9:16" ? 720 : img.aspectRatio === "16:9" ? 1280 : 1024;
      const h = img.aspectRatio === "9:16" ? 1280 : img.aspectRatio === "16:9" ? 720 : img.aspectRatio === "4:3" ? 768 : 1024;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(imageEl, 0, 0, w, h);
      const pngUrl = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = `naika-art-${img.id}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };
    imageEl.src = img.imageDataUrl;
  };

  const handleGenerateMusic = async () => {
    stopMusicRef.current?.();
    setIsPlayingMusic(false);
    setActiveStep(-1);
    setMusicBusy(true);
    setMusicError(null);
    if (wavUrl) URL.revokeObjectURL(wavUrl);
    setWavUrl(null);
    try {
      const res = await fetch("/api/studio/music-pattern", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: musicPrompt,
          durationSeconds: musicDuration,
          ...buildApiPayload(),
        }),
      });
      const data = (await res.json()) as MusicPatternSpec & { error?: string };
      if (!res.ok || !Array.isArray(data.bassline)) {
        throw new Error(data.error || "Could not compose music track.");
      }
      setPattern(data);
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : "Music generation failed.");
    } finally {
      setMusicBusy(false);
    }
  };

  const handleTogglePlayMusic = () => {
    if (!pattern) return;
    if (isPlayingMusic) {
      stopMusicRef.current?.();
      stopMusicRef.current = null;
      setIsPlayingMusic(false);
      setActiveStep(-1);
      return;
    }
    setIsPlayingMusic(true);
    stopMusicRef.current = playPatternLive(
      pattern,
      (step) => setActiveStep(step),
      () => {
        setIsPlayingMusic(false);
        setActiveStep(-1);
      }
    );
  };

  const handleDownloadWav = async () => {
    if (!pattern) return;
    setIsRenderingWav(true);
    try {
      const blob = await renderPatternToWavBlob(pattern);
      if (wavUrl) URL.revokeObjectURL(wavUrl);
      const url = URL.createObjectURL(blob);
      setWavUrl(url);
      const a = document.createElement("a");
      a.href = url;
      a.download = `naika-${pattern.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : "WAV export failed.");
    } finally {
      setIsRenderingWav(false);
    }
  };

  const handleRunLab = async () => {
    if (!labInput.trim()) return;
    setLabBusy(true);
    setLabError(null);
    try {
      const mode = LAB_MODES.find((m) => m.id === labMode) || LAB_MODES[0];
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `${mode.promptPrefix}${labInput}`,
          withVoice: false,
          preferredLanguage: settings.preferredLanguage,
          systemInstruction: settings.systemInstruction,
          ...buildApiPayload(),
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Request failed.");
      setLabOutput(data.text || "");
    } catch (err) {
      setLabError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setLabBusy(false);
    }
  };

  const activeImage = images.find((i) => i.id === activeImageId) || images[0] || null;
  const lineCount = gameCodeDraft ? gameCodeDraft.split("\n").length : 0;

  return (
    <div className="space-y-6">
      {/* Studio Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Naika Creative Studio
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            Live game coding with revisions, 10s–50s video builder with scene editor, batch image art, mini-apps, and music lab.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="text-xs font-mono-tab naika-accent-text hover:opacity-80 cursor-pointer whitespace-nowrap shrink-0"
        >
          Active: {settings.apiProvider.toUpperCase()} · {settings.apiModel || "gemini-helium"}
        </button>
      </div>

      {/* Tool Switcher */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TOOL_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTool(id)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tool === id
                ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] text-slate-600 dark:text-slate-400 hover:border-slate-400"
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* 1. GAME CODER + LIVE CODE EDITOR + REVISIONS */}
      {tool === "games" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 naika-accent-text" />
              Game Coder & Revisions
            </h2>

            <textarea
              rows={3}
              value={gamePrompt}
              onChange={(e) => setGamePrompt(e.target.value)}
              placeholder="Describe a new game in Tamil or English..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />

            <div className="flex flex-wrap gap-1.5">
              {GAME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGamePrompt(preset)}
                  className="text-left px-2.5 py-1 rounded-md text-[11px] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-cyan-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={gameBusy}
              onClick={() => void handleGenerateGame(false)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {gameBusy ? "Coding Game..." : "Create New Game"}
            </button>

            {/* Revisions Workbench */}
            {gameHtml && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                  <span className="inline-flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 naika-accent-text" />
                    Revisions ({gameRevs.length})
                  </span>
                  <span className="font-mono-tab text-[11px] text-slate-500">
                    {lineCount} lines
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {gameRevs.map((rev, i) => (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => handleSelectGameRev(rev)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono-tab border cursor-pointer whitespace-nowrap shrink-0 ${
                        rev.id === activeGameRevId
                          ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                          : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                      }`}
                      title={rev.note}
                    >
                      v{i + 1} · {rev.note.slice(0, 14)}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={gameRevNote}
                  onChange={(e) => setGameRevNote(e.target.value)}
                  placeholder="Request revision (e.g. add boss fight, Tamil HUD)..."
                  className="w-full px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                />

                <div className="flex flex-wrap gap-1.5">
                  {GAME_REVISION_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={gameBusy}
                      onClick={() => void handleGenerateGame(true, chip)}
                      className="px-2 py-1 rounded text-[10px] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-emerald-500 cursor-pointer"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={gameBusy || !gameRevNote.trim()}
                  onClick={() => void handleGenerateGame(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Apply Revision (v{gameRevs.length + 1})
                </button>
              </div>
            )}

            {gameError && <p className="text-xs text-rose-600 dark:text-rose-400">{gameError}</p>}
            {gameDownloadInfo && (
              <div className="text-xs text-emerald-700 dark:text-emerald-400 space-y-1">
                <p>{gameDownloadInfo.message}</p>
                {gameDownloadInfo.url && (
                  <a
                    href={gameDownloadInfo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold"
                  >
                    Open Direct Game Download Link
                  </a>
                )}
              </div>
            )}
          </section>

          <section
            className={`xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] overflow-hidden ${
              gameFullscreen ? "fixed inset-4 z-50 flex flex-col shadow-2xl" : ""
            }`}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                {gameTitle || "Game Coding IDE & Arena"}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {gameHtml && (
                  <>
                    {(["split", "play", "code"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setGameViewMode(mode)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer capitalize whitespace-nowrap shrink-0 ${
                          gameViewMode === mode
                            ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                            : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {mode === "split" ? "Split Code+Play" : mode}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleApplyEditedGameCode()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-slate-300 dark:border-slate-700 hover:border-cyan-500 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Run Code
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(gameCodeDraft);
                        setCopiedGame(true);
                        setTimeout(() => setCopiedGame(false), 1600);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-slate-300 dark:border-slate-700 hover:border-cyan-500 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedGame ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedGame ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await triggerServerArtifactDownload(
                          gameCodeDraft,
                          `${gameTitle || "naika-game"}.html`,
                          "html"
                        );
                        setGameDownloadInfo(res);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .html
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameFullscreen((f) => !f)}
                      className="p-1 rounded-md border border-slate-300 dark:border-slate-700 hover:border-cyan-500 cursor-pointer"
                      aria-label="Toggle fullscreen"
                    >
                      {gameFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                    </button>
                  </>
                )}
              </div>
            </div>

            {!gameHtml ? (
              <div className="h-[520px] flex flex-col items-center justify-center text-center p-8 space-y-3 text-slate-400 bg-[#060912]">
                <Gamepad2 className="w-10 h-10 opacity-60" />
                <p className="text-sm font-medium text-slate-200">
                  Live Game Coding Arena with full editable code & version revisions (v1 → v2 → v3...).
                </p>
                <p className="text-xs max-w-md">
                  Pick a game idea on the left and click Create New Game — Naika shows the exact game code right beside the playable canvas so you can inspect, edit, revise, or download anytime.
                </p>
              </div>
            ) : (
              <div
                className={`grid ${
                  gameViewMode === "split" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
                } ${gameFullscreen ? "flex-1 min-h-0" : "h-[540px]"}`}
              >
                {gameViewMode !== "code" && (
                  <div className="bg-[#060912] h-full min-h-[280px]">
                    <iframe
                      key={gameKey}
                      title={gameTitle || "Naika Game"}
                      srcDoc={gameHtml}
                      sandbox="allow-scripts"
                      className="w-full h-full border-0"
                    />
                  </div>
                )}
                {gameViewMode !== "play" && (
                  <div className="flex flex-col h-full border-t lg:border-t-0 lg:border-l border-slate-800 bg-[#040710]">
                    <div className="px-3 py-1.5 text-[11px] font-mono-tab text-cyan-300/90 border-b border-slate-800 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5">
                        <Code2 className="w-3.5 h-3.5" />
                        Editable Game Source ({lineCount} lines)
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyEditedGameCode}
                        className="text-emerald-400 hover:underline cursor-pointer"
                      >
                        Apply & Replay
                      </button>
                    </div>
                    <textarea
                      value={gameCodeDraft}
                      onChange={(e) => setGameCodeDraft(e.target.value)}
                      spellCheck={false}
                      className="flex-1 w-full p-3 bg-[#040710] text-slate-200 font-mono-tab text-[11px] leading-relaxed focus:outline-none resize-none"
                      aria-label="Editable game source code"
                    />
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 2. VIDEO STUDIO (10s / 20s / 30s / 50s + Scene Editor) */}
      {tool === "video" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Film className="w-5 h-5 naika-accent-text" />
              Video Build Studio (10–50s)
            </h2>

            <textarea
              rows={3}
              value={videoPrompt}
              onChange={(e) => setVideoPrompt(e.target.value)}
              placeholder="Describe your 10s, 20s, 30s or 50s video (Tamil or English)..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />

            <div className="grid grid-cols-4 gap-1.5">
              {([10, 20, 30, 50] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setVideoDuration(sec)}
                  className={`py-2 rounded-lg text-xs font-mono-tab font-semibold border cursor-pointer ${
                    videoDuration === sec
                      ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                      : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(["16:9", "9:16"] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setVideoAspect(ratio)}
                  className={`py-2 rounded-lg text-xs font-mono-tab border cursor-pointer ${
                    videoAspect === ratio
                      ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                      : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {ratio === "16:9" ? "16:9 Wide" : "9:16 Reels"}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVideoEngine("reel")}
                className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  videoEngine === "reel"
                    ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                Motion Reel (Free)
              </button>
              <button
                type="button"
                onClick={() => setVideoEngine("omni")}
                className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  videoEngine === "omni"
                    ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                Omni AI (BYO Key)
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {videoEngine === "reel"
                ? `Builds a ${videoDuration}s multi-scene cinematic video (${videoDuration === 50 ? "10 scenes" : videoDuration === 30 ? "6 scenes" : videoDuration === 20 ? "4 scenes" : "3 scenes"}) with soundtrack — edit any scene and export real downloadable video immediately.`
                : "Uses your own paid Gemini key from Settings to render chained video up to 30s via gemini-omni-1.2-flash."}
            </p>

            <div className="flex flex-wrap gap-1.5">
              {VIDEO_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setVideoPrompt(p)}
                  className="text-left px-2.5 py-1 rounded-md text-[11px] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-cyan-500 cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={videoBusy}
              onClick={() => void handleGenerateVideo()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Film className="w-4 h-4" />
              {videoBusy
                ? `Building ${videoDuration}s Video...`
                : `Build ${videoDuration}s Video`}
            </button>

            {videoError && <p className="text-xs text-rose-600 dark:text-rose-400">{videoError}</p>}
          </section>

          <section className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-5 space-y-4">
            {omniVideoUrl ? (
              <div className="space-y-4">
                <video
                  src={omniVideoUrl}
                  controls
                  autoPlay
                  loop
                  className="w-full max-h-[520px] rounded-lg bg-black object-contain"
                />
                {omniDownloadUrl && (
                  <a
                    href={omniDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    <Download className="w-4 h-4" />
                    Download MP4 Video
                  </a>
                )}
              </div>
            ) : reelSpec ? (
              <div className="space-y-4">
                <div className="flex justify-center bg-[#04070f] rounded-lg p-3 overflow-hidden">
                  <canvas
                    ref={reelCanvasRef}
                    className={`rounded-md shadow-2xl ${
                      reelSpec.aspectRatio === "9:16"
                        ? "max-h-[480px] w-auto"
                        : "w-full max-w-[960px] h-auto"
                    }`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (reelTime >= reelSpec.durationSeconds) setReelTime(0);
                      setIsPlayingReel((p) => !p);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isPlayingReel ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {isPlayingReel ? "Pause" : "Play"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReelTime(0);
                      setIsPlayingReel(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-slate-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSceneEditor((s) => !s)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-slate-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {showSceneEditor ? "Hide Scene Editor" : `Edit Scenes (${reelSpec.scenes.length})`}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={reelSpec.durationSeconds}
                    step={0.1}
                    value={reelTime}
                    onChange={(e) => {
                      setIsPlayingReel(false);
                      setReelTime(Number(e.target.value));
                    }}
                    className="flex-1 min-w-[120px] accent-cyan-400"
                    aria-label="Video timeline"
                  />
                  <span className="font-mono-tab text-xs text-slate-500 dark:text-slate-400">
                    {reelTime.toFixed(1)}s / {reelSpec.durationSeconds}s
                  </span>
                </div>

                {showSceneEditor && (
                  <div className="space-y-2 max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50 dark:bg-[#060912]">
                    {reelSpec.scenes.map((sc, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center pb-2 border-b border-slate-200 dark:border-slate-800/70 last:border-b-0">
                        <span className="sm:col-span-1 text-[11px] font-mono-tab text-slate-500">
                          #{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={sc.headline}
                          onChange={(e) => handleUpdateScene(idx, { headline: e.target.value })}
                          className="sm:col-span-4 px-2 py-1 rounded text-xs bg-white dark:bg-[#0b1120] border border-slate-300 dark:border-slate-700"
                          placeholder="Headline"
                        />
                        <input
                          type="text"
                          value={sc.subline}
                          onChange={(e) => handleUpdateScene(idx, { subline: e.target.value })}
                          className="sm:col-span-3 px-2 py-1 rounded text-xs bg-white dark:bg-[#0b1120] border border-slate-300 dark:border-slate-700"
                          placeholder="Subline"
                        />
                        <select
                          value={sc.visual}
                          onChange={(e) => handleUpdateScene(idx, { visual: e.target.value })}
                          className="sm:col-span-2 px-2 py-1 rounded text-xs bg-white dark:bg-[#0b1120] border border-slate-300 dark:border-slate-700"
                        >
                          {VISUAL_TYPES.map((v) => <option key={v} value={v}>{v}</option>)}
                        </select>
                        <select
                          value={sc.camera}
                          onChange={(e) => handleUpdateScene(idx, { camera: e.target.value })}
                          className="sm:col-span-2 px-2 py-1 rounded text-xs bg-white dark:bg-[#0b1120] border border-slate-300 dark:border-slate-700"
                        >
                          {CAMERA_TYPES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={exportProgress !== null}
                    onClick={() => void handleExportReelVideo()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {exportProgress !== null
                      ? `Recording Video... ${exportProgress}%`
                      : `Export & Download ${reelSpec.durationSeconds}s Video`}
                  </button>

                  {exportedVideoUrl && (
                    <a
                      href={exportedVideoUrl.url}
                      download={`naika-video-${reelSpec.durationSeconds}s.${exportedVideoUrl.ext}`}
                      className="text-xs font-semibold naika-accent-text underline"
                    >
                      Save .{exportedVideoUrl.ext.toUpperCase()} Again
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-[460px] flex flex-col items-center justify-center text-center p-8 space-y-3 text-slate-400 bg-[#060912] rounded-lg">
                <Film className="w-10 h-10 opacity-60" />
                <p className="text-sm font-medium text-slate-200">
                  Build 10s, 20s, 30s, or 50s animated videos with editable scenes & soundtrack.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 3. IMAGE ART STUDIO (Batch 1 / 2 / 4) */}
      {tool === "image" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-5 h-5 naika-accent-text" />
              Text-to-Image Art Studio
            </h2>
            <textarea
              rows={3}
              value={imagePrompt}
              onChange={(e) => setImagePrompt(e.target.value)}
              placeholder="Describe the image you want to create..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {IMAGE_STYLES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setImageStyle(st)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer whitespace-nowrap shrink-0 ${
                    imageStyle === st
                      ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                      : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(["1:1", "16:9", "9:16", "4:3"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setImageAspect(r)}
                  className={`py-1.5 rounded-lg text-xs font-mono-tab border cursor-pointer ${
                    imageAspect === r
                      ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                      : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setImageEngine("vector")}
                className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  imageEngine === "vector"
                    ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                Vector Art (Free)
              </button>
              <button
                type="button"
                onClick={() => setImageEngine("raster")}
                className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  imageEngine === "raster"
                    ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                Photo AI (BYO Key)
              </button>
            </div>
            {imageEngine === "vector" && (
              <div className="grid grid-cols-3 gap-2">
                {([1, 2, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setImageCount(cnt)}
                    className={`py-1.5 rounded-lg text-xs font-mono-tab font-semibold border cursor-pointer ${
                      imageCount === cnt
                        ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                        : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {cnt} {cnt === 1 ? "Image" : "Images"}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              disabled={imageBusy}
              onClick={() => void handleGenerateImage()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {imageBusy
                ? `Creating ${imageEngine === "vector" ? imageCount : 1} Artwork...`
                : `Generate ${imageEngine === "vector" ? imageCount : 1} ${imageCount > 1 && imageEngine === "vector" ? "Images" : "Image"}`}
            </button>
            {imageError && <p className="text-xs text-rose-600 dark:text-rose-400">{imageError}</p>}
            {imageDownloadInfo && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{imageDownloadInfo.message}</p>
            )}
          </section>

          <section className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-5 space-y-4">
            {activeImage ? (
              <div className="space-y-4">
                <div className="flex justify-center bg-[#04070f] rounded-lg p-3">
                  <img
                    src={activeImage.imageDataUrl}
                    alt={activeImage.prompt}
                    className="max-h-[440px] w-auto rounded-md object-contain"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleDownloadPngFromImage(activeImage)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PNG
                  </button>
                  {activeImage.svg && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await triggerServerArtifactDownload(
                          activeImage.svg!,
                          `naika-vector-${activeImage.id}.svg`,
                          "svg"
                        );
                        setImageDownloadInfo(res);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:border-cyan-500 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download SVG
                    </button>
                  )}
                </div>
                {images.length > 1 && (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 pt-2">
                    {images.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveImageId(item.id)}
                        className={`aspect-video rounded-lg overflow-hidden border cursor-pointer ${
                          item.id === activeImage.id
                            ? "naika-neon-border"
                            : "border-slate-700 opacity-75 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={item.imageDataUrl}
                          alt={item.prompt}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="h-[460px] flex flex-col items-center justify-center text-center p-8 space-y-3 text-slate-400 bg-[#060912] rounded-lg">
                <ImageIcon className="w-10 h-10 opacity-60" />
                <p className="text-sm font-medium text-slate-200">
                  Generate 1, 2, or 4 crisp vector posters at once — guaranteed output with procedural neon engine fallback!
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 4. MINI-APP BUILDER + LIVE CODE + REVISIONS */}
      {tool === "apps" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-5 h-5 naika-accent-text" />
              Mini-App Builder & Revisions
            </h2>
            <textarea
              rows={3}
              value={appPrompt}
              onChange={(e) => setAppPrompt(e.target.value)}
              placeholder="Describe any app, dashboard, calculator, or tool..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {APP_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setAppPrompt(p)}
                  className="text-left px-2.5 py-1 rounded-md text-[11px] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-cyan-500 cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={appBusy}
              onClick={() => void handleGenerateApp(false)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {appBusy ? "Building Mini-App..." : "Build Live Mini-App"}
            </button>

            {appHtml && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                  {appRevs.map((rev, i) => (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => {
                        setActiveAppRevId(rev.id);
                        setAppTitle(rev.title);
                        setAppHtml(rev.html);
                        setAppCodeDraft(rev.html);
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-mono-tab border cursor-pointer ${
                        rev.id === activeAppRevId
                          ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                          : "border-slate-300 dark:border-slate-700 text-slate-500"
                      }`}
                    >
                      v{i + 1}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={appRevNote}
                  onChange={(e) => setAppRevNote(e.target.value)}
                  placeholder="Request app upgrade / revision..."
                  className="w-full px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700"
                />
                <button
                  type="button"
                  disabled={appBusy || !appRevNote.trim()}
                  onClick={() => void handleGenerateApp(true)}
                  className="w-full py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 cursor-pointer"
                >
                  Apply Revision (v{appRevs.length + 1})
                </button>
              </div>
            )}

            {appError && <p className="text-xs text-rose-600 dark:text-rose-400">{appError}</p>}
            {appDownloadInfo && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{appDownloadInfo.message}</p>
            )}
          </section>

          <section className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                {appTitle || "App Sandbox"}
              </span>
              {appHtml && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["split", "play", "code"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAppViewMode(m)}
                      className={`px-2.5 py-1 rounded text-xs border cursor-pointer capitalize ${
                        appViewMode === m
                          ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                          : "border-slate-300 dark:border-slate-700 text-slate-500"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAppHtml(appCodeDraft)}
                    className="px-2.5 py-1 rounded text-xs border border-slate-300 dark:border-slate-700 cursor-pointer"
                  >
                    Run Code
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await triggerServerArtifactDownload(
                        appCodeDraft,
                        `${appTitle || "naika-app"}.html`,
                        "html"
                      );
                      setAppDownloadInfo(res);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download HTML
                  </button>
                </div>
              )}
            </div>
            {!appHtml ? (
              <div className="h-[520px] flex flex-col items-center justify-center text-center p-8 space-y-3 text-slate-400 bg-[#060912]">
                <Layers className="w-10 h-10 opacity-60" />
                <p className="text-sm font-medium text-slate-200">
                  Build working web apps with live editable code & version revisions.
                </p>
              </div>
            ) : (
              <div className={`grid ${appViewMode === "split" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"} h-[520px]`}>
                {appViewMode !== "code" && (
                  <iframe
                    title={appTitle || "Naika Mini-App"}
                    srcDoc={appHtml}
                    sandbox="allow-scripts"
                    className="w-full h-full border-0 bg-[#060912]"
                  />
                )}
                {appViewMode !== "play" && (
                  <textarea
                    value={appCodeDraft}
                    onChange={(e) => setAppCodeDraft(e.target.value)}
                    spellCheck={false}
                    className="w-full h-full p-3 bg-[#040710] text-slate-200 font-mono-tab text-[11px] leading-relaxed border-t lg:border-t-0 lg:border-l border-slate-800 resize-none focus:outline-none"
                  />
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 5. MUSIC & BEAT LAB */}
      {tool === "music" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Music className="w-5 h-5 naika-accent-text" />
              Music & Beat Lab
            </h2>
            <textarea
              rows={3}
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              placeholder="Describe genre, energy, mood..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <div className="grid grid-cols-3 gap-2">
              {([12, 20, 30] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setMusicDuration(sec)}
                  className={`py-2 rounded-lg text-xs font-mono-tab border cursor-pointer ${
                    musicDuration === sec
                      ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                      : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MUSIC_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setMusicPrompt(p)}
                  className="text-left px-2.5 py-1.5 rounded-md text-[11px] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-cyan-500 cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={musicBusy}
              onClick={() => void handleGenerateMusic()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {musicBusy ? "Composing Track..." : "Compose Track"}
            </button>
            {musicError && <p className="text-xs text-rose-600 dark:text-rose-400">{musicError}</p>}
          </section>

          <section className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-6 space-y-5">
            {pattern ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                      {pattern.title}
                    </h3>
                    <p className="text-xs font-mono-tab text-slate-500 dark:text-slate-400">
                      {pattern.genre.toUpperCase()} · {pattern.bpm} BPM · {pattern.durationSeconds}s
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTogglePlayMusic}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg cursor-pointer"
                    >
                      {isPlayingMusic ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {isPlayingMusic ? "Stop" : "Play Track"}
                    </button>
                    <button
                      type="button"
                      disabled={isRenderingWav}
                      onClick={() => void handleDownloadWav()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {isRenderingWav ? "Rendering..." : "Download WAV"}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 font-mono-tab">
                    <span>Tempo (BPM)</span>
                    <span>{pattern.bpm}</span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={155}
                    value={pattern.bpm}
                    onChange={(e) => setPattern({ ...pattern, bpm: Number(e.target.value) })}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div className="space-y-2.5 overflow-x-auto pb-1">
                  {[
                    { label: "Melody", row: pattern.melody, color: "bg-cyan-400" },
                    { label: "Bass", row: pattern.bassline, color: "bg-violet-400" },
                    { label: "Kick", row: pattern.kick, color: "bg-rose-400" },
                    { label: "Snare", row: pattern.snare, color: "bg-amber-400" },
                    { label: "Hat", row: pattern.hat, color: "bg-emerald-400" },
                  ].map((track) => (
                    <div key={track.label} className="flex items-center gap-2 min-w-[540px]">
                      <span className="w-14 text-[11px] font-mono-tab text-slate-500 dark:text-slate-400 shrink-0">
                        {track.label}
                      </span>
                      <div className="grid grid-cols-16 gap-1 flex-1">
                        {track.row.map((val, idx) => (
                          <div
                            key={idx}
                            className={`h-7 rounded border transition-transform ${
                              val > 0
                                ? `${track.color} border-transparent opacity-85`
                                : "bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                            } ${activeStep === idx ? "scale-110 ring-2 ring-white/80" : ""}`}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="h-[360px] flex flex-col items-center justify-center text-center p-8 space-y-3 text-slate-400 bg-[#060912] rounded-lg">
                <Music className="w-10 h-10 opacity-60" />
                <p className="text-sm font-medium text-slate-200">
                  Compose original synthwave, lo-fi, or cinematic beats and download them as real WAV audio.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 6. SMART LAB */}
      {tool === "lab" && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-6 space-y-5 max-w-4xl">
          <div className="flex flex-wrap gap-2">
            {LAB_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setLabMode(m.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${
                  labMode === m.id
                    ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <textarea
            rows={4}
            value={labInput}
            onChange={(e) => setLabInput(e.target.value)}
            placeholder="Paste text, code, or an idea in Tamil or English..."
            className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={labBusy}
              onClick={() => void handleRunLab()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Wand2 className="w-4 h-4" />
              {labBusy ? "Processing..." : "Run Tool"}
            </button>
            {labOutput && (
              <button
                type="button"
                onClick={() => void onSpeakText(labOutput)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:border-cyan-500 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                Speak Reply
              </button>
            )}
          </div>
          {labError && <p className="text-xs text-rose-600 dark:text-rose-400">{labError}</p>}
          {labOutput && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060912] p-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-slate-100">
              {labOutput}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
