import { useCallback, useEffect, useRef, useState } from "react";
import {
  Brain,
  Download,
  Film,
  Gamepad2,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Phone,
  PhoneOff,
  Settings,
  Smartphone,
  Square,
  Sun,
  Volume2,
} from "lucide-react";
import { usePWAInstall } from "./hooks/usePWAInstall";
import { AudioOrb } from "./components/AudioOrb";
import { ScreenStage } from "./components/ScreenStage";
import { ScreenActionPanel } from "./components/ScreenActionPanel";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { TranscriptPanel } from "./components/TranscriptPanel";
import { VoicesPanel } from "./components/VoicesPanel";
import { AndroidHub } from "./components/AndroidHub";
import { StudioPanel, type StudioTool } from "./components/StudioPanel";
import { NaikaAudioEngine } from "./lib/audioEngine";
import { getServerHtmlDownloadUrl } from "./lib/apkProjectExporter";
import {
  clearEncryptedApiKey,
  clearEncryptedExtraApiKey,
  loadEncryptedApiKey,
  loadEncryptedExtraApiKey,
  loadSettings,
  saveEncryptedApiKey,
  saveEncryptedExtraApiKey,
  saveSettings,
} from "./lib/secureVault";
import {
  addMemory,
  buildMemoryContextBlock,
  clearMemories,
  extractMemoryFromPrompt,
  loadMemories,
  removeMemory,
  type MemoryItem,
} from "./lib/memoryVault";
import type {
  ApiProvider,
  LiveConnectionState,
  NaikaSettings,
  ScreenSource,
  TranscriptEntry,
  VoiceOption,
} from "./types/naika";

type ActiveTab = "stage" | "studio" | "voices" | "android";

const FALLBACK_VOICES: VoiceOption[] = [
  {
    id: "Zephyr",
    display_name: "Zephyr",
    description: "Bright, expressive, futuristic companion voice",
    gender: "female",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "Medium-High",
  },
  {
    id: "Kore",
    display_name: "Kore",
    description: "Clear, calm, articulate assistant voice",
    gender: "female",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "Medium",
  },
  {
    id: "Aoede",
    display_name: "Aoede",
    description: "Warm, natural, conversational voice",
    gender: "female",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "Medium",
  },
  {
    id: "Puck",
    display_name: "Puck",
    description: "Upbeat, playful, lively assistant voice",
    gender: "male",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "Medium-High",
  },
  {
    id: "Charon",
    display_name: "Charon",
    description: "Deep, steady, informative voice",
    gender: "male",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "Low",
  },
  {
    id: "Fenrir",
    display_name: "Fenrir",
    description: "Dynamic, bold, energetic voice",
    gender: "male",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "Medium-Low",
  },
];

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [settings, setSettings] = useState<NaikaSettings>(() => loadSettings());
  const [savedApiKey, setSavedApiKey] = useState("");
  const [savedExtraApiKey, setSavedExtraApiKey] = useState("");
  const [hasServerKey, setHasServerKey] = useState(true);
  const [voices, setVoices] = useState<VoiceOption[]>(FALLBACK_VOICES);

  const activeProvider: ApiProvider =
    settings.activeModelSlot === "extra"
      ? settings.extraModel.apiProvider
      : settings.apiProvider;
  const activeAddress =
    settings.activeModelSlot === "extra"
      ? settings.extraModel.apiAddress
      : settings.apiAddress;
  const activeModel =
    settings.activeModelSlot === "extra"
      ? settings.extraModel.apiModel
      : settings.apiModel;
  const activeApiKey =
    settings.activeModelSlot === "extra" && savedExtraApiKey
      ? savedExtraApiKey
      : savedApiKey;

  const [activeTab, setActiveTab] = useState<ActiveTab>("stage");
  const [studioTool, setStudioTool] = useState<StudioTool>("video");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const { isInstallable, isInstalled, isIOS, install: triggerPwaInstall } = usePWAInstall();

  const [connectionState, setConnectionState] = useState<LiveConnectionState>("idle");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [screenSource, setScreenSource] = useState<ScreenSource>("none");
  const [isAsking, setIsAsking] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [liveModeLabel, setLiveModeLabel] = useState<string>("");
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const frameTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const universalLoopActiveRef = useRef(false);
  const isMicMutedRef = useRef(false);
  isMicMutedRef.current = isMicMuted;

  const activeUserTranscriptIdRef = useRef<string | null>(null);
  const activeNaikaTranscriptIdRef = useRef<string | null>(null);
  const connectionStateRef = useRef<LiveConnectionState>("idle");
  connectionStateRef.current = connectionState;

  const audioEngineRef = useRef<NaikaAudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new NaikaAudioEngine({
      volume: settings.outputVolume,
      onSpeakingChange: (speaking) => setIsSpeaking(speaking),
    });
  }

  // Sync colorMode & accent attributes to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.colorMode === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    root.setAttribute("data-accent", settings.accent);
  }, [settings.colorMode, settings.accent]);

  useEffect(() => {
    audioEngineRef.current?.setVolume(settings.outputVolume);
  }, [settings.outputVolume]);

  // Load encrypted API key, health, and live voices on boot
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [key, extraKey] = await Promise.all([
        loadEncryptedApiKey(),
        loadEncryptedExtraApiKey(),
      ]);
      if (mounted) {
        setSavedApiKey(key);
        setSavedExtraApiKey(extraKey);
      }

      try {
        const res = await fetch("/api/health");
        if (res.ok) {
          const data = (await res.json()) as { hasServerKey?: boolean };
          if (mounted) setHasServerKey(Boolean(data.hasServerKey));
        }
      } catch {
        // ignore offline check
      }

      try {
        const res = await fetch("/api/voices");
        if (res.ok) {
          const data = (await res.json()) as { voices?: VoiceOption[] };
          if (mounted && data.voices && data.voices.length > 0) {
            setVoices(data.voices);
          }
        }
      } catch {
        // keep fallback voices
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    const engine = audioEngineRef.current;
    return () => {
      universalLoopActiveRef.current = false;
      recognitionRef.current?.stop();
      if (frameTimerRef.current !== null) {
        window.clearInterval(frameTimerRef.current);
      }
      if (wsRef.current) wsRef.current.close();
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      engine?.dispose();
    };
  }, []);

  const appendEntry = useCallback(
    (role: TranscriptEntry["role"], text: string, hasSnapshot = false) => {
      setEntries((prev) => [
        ...prev,
        {
          id: makeId(),
          role,
          text,
          timestamp: nowTimeLabel(),
          hasSnapshot,
        },
      ]);
    },
    []
  );

  const upsertStreamingEntry = useCallback(
    (
      ref: React.MutableRefObject<string | null>,
      role: "user" | "naika",
      deltaText: string
    ) => {
      setEntries((prev) => {
        if (!ref.current) {
          const id = makeId();
          ref.current = id;
          return [
            ...prev,
            {
              id,
              role,
              text: deltaText,
              timestamp: nowTimeLabel(),
              isStreaming: true,
            },
          ];
        }
        return prev.map((item) =>
          item.id === ref.current ? { ...item, text: `${item.text}${deltaText}` } : item
        );
      });
    },
    []
  );

  const captureCurrentFrameBase64 = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !mediaStreamRef.current || video.videoWidth === 0) return null;

    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement("canvas");
    }
    const canvas = captureCanvasRef.current;
    const maxW = 1024;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.72);
  }, []);

  const stopFrameStreaming = useCallback(() => {
    if (frameTimerRef.current !== null) {
      window.clearInterval(frameTimerRef.current);
      frameTimerRef.current = null;
    }
  }, []);

  const startFrameStreaming = useCallback(() => {
    stopFrameStreaming();
    const intervalMs = settings.screenFps === 0.5 ? 2000 : 1000;
    frameTimerRef.current = window.setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (connectionStateRef.current !== "live") return;
      if (universalLoopActiveRef.current) return;
      const frame = captureCurrentFrameBase64();
      if (frame) {
        ws.send(JSON.stringify({ type: "video", data: frame }));
      }
    }, intervalMs);
  }, [captureCurrentFrameBase64, settings.screenFps, stopFrameStreaming]);

  useEffect(() => {
    if (connectionState === "live" && screenSource !== "none" && !universalLoopActiveRef.current) {
      startFrameStreaming();
    } else {
      stopFrameStreaming();
    }
  }, [connectionState, screenSource, startFrameStreaming, stopFrameStreaming]);

  const stopMedia = useCallback(() => {
    stopFrameStreaming();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScreenSource("none");
  }, [stopFrameStreaming]);

  const handleStartScreenShare = useCallback(async () => {
    try {
      stopMedia();
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 10, max: 15 } },
        audio: false,
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      const track = stream.getVideoTracks()[0];
      if (track) track.onended = () => stopMedia();
      setScreenSource("screen");
      setNotice(null);
    } catch {
      setNotice("Screen sharing was canceled or blocked by the browser.");
    }
  }, [stopMedia]);

  const handleStartCamera = useCallback(async () => {
    try {
      stopMedia();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      const track = stream.getVideoTracks()[0];
      if (track) track.onended = () => stopMedia();
      setScreenSource("camera");
      setNotice(null);
    } catch {
      setNotice("Camera access was denied or unavailable.");
    }
  }, [stopMedia]);

  const stopUniversalVoiceLoop = useCallback(() => {
    universalLoopActiveRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  const disconnectLive = useCallback(() => {
    stopFrameStreaming();
    stopUniversalVoiceLoop();
    audioEngineRef.current?.stopMic();
    audioEngineRef.current?.stopOutput();
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "close" }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    activeUserTranscriptIdRef.current = null;
    activeNaikaTranscriptIdRef.current = null;
    setLiveModeLabel("");
    setConnectionState("idle");
  }, [stopFrameStreaming, stopUniversalVoiceLoop]);

  const handleAskTextRef = useRef<(promptText: string, forceVoice?: boolean) => Promise<void>>(
    async () => {}
  );

  const startUniversalVoiceLoop = useCallback(
    async (providerLabel: string) => {
      const SR = getSpeechRecognitionCtor();
      if (!SR) {
        setNotice(
          `Connected to ${providerLabel}. Your browser does not support continuous speech recognition, so use the message box or Analyze Screen button.`
        );
        setConnectionState("idle");
        return;
      }

      stopUniversalVoiceLoop();
      universalLoopActiveRef.current = true;
      setLiveModeLabel(`${providerLabel.toUpperCase()} Universal Voice`);
      setConnectionState("live");

      try {
        await audioEngineRef.current?.startMicMonitorOnly();
      } catch {
        // Proceed with SpeechRecognition even if analyser monitor isn't allowed
      }

      const recognition = new SR();
      recognition.lang = settings.preferredLanguage === "ta" ? "ta-IN" : "en-US";
      recognition.continuous = true;
      recognition.interimResults = false;

      recognition.onresult = (event) => {
        if (!universalLoopActiveRef.current || isMicMutedRef.current) return;
        const result = event.results[event.results.length - 1];
        if (result?.isFinal) {
          const spoken = result[0]?.transcript?.trim();
          if (spoken) {
            void handleAskTextRef.current(spoken, true);
          }
        }
      };

      recognition.onerror = (event) => {
        if (event.error === "not-allowed") {
          setNotice("Microphone permission is required for live voice.");
          stopUniversalVoiceLoop();
          setConnectionState("error");
        }
      };

      recognition.onend = () => {
        if (universalLoopActiveRef.current) {
          try {
            recognition.start();
          } catch {
            // ignore restart race
          }
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        // ignore double start
      }

      appendEntry(
        "system",
        `Universal live voice active with ${providerLabel.toUpperCase()} · ${settings.apiModel || "default"}. Speak naturally anytime.`
      );
    },
    [appendEntry, settings.apiModel, settings.preferredLanguage, stopUniversalVoiceLoop]
  );

  const connectLive = useCallback(async () => {
    if (connectionState === "live" || connectionState === "connecting") {
      disconnectLive();
      return;
    }

    setNotice(null);
    setConnectionState("connecting");

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: "setup",
          apiProvider: activeProvider,
          apiKey: activeApiKey || undefined,
          apiAddress: activeAddress || undefined,
          apiModel: activeModel || undefined,
          voice: settings.voiceName,
          voiceStyle: settings.voiceStyle,
          preferredLanguage: settings.preferredLanguage,
          memoryContext: buildMemoryContextBlock(memories),
          systemInstruction: settings.systemInstruction,
        })
      );
    };

    ws.onmessage = async (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === "fallback_mode") {
        // Seamless switch to Universal Voice Loop for OpenAI, OpenRouter, Groq, DeepSeek, Anthropic, Custom
        ws.close();
        if (wsRef.current === ws) wsRef.current = null;
        await startUniversalVoiceLoop(String(msg.provider || "custom"));
        return;
      }

      if (msg.type === "ready") {
        setLiveModeLabel("Gemini Live Native Voice");
        setConnectionState("live");
        try {
          await audioEngineRef.current?.startMic((pcmBase64) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "audio", audio: pcmBase64 }));
            }
          });
          appendEntry(
            "system",
            `Live session started with ${settings.voiceName}. Speak naturally anytime.`
          );
          if (mediaStreamRef.current) {
            const firstFrame = captureCurrentFrameBase64();
            if (firstFrame) {
              ws.send(JSON.stringify({ type: "video", data: firstFrame }));
            }
          }
        } catch (micErr) {
          const text =
            micErr instanceof Error
              ? micErr.message
              : "Microphone permission is required for live voice.";
          setNotice(text);
          appendEntry("system", text);
        }
      } else if (msg.type === "audio" && typeof msg.audio === "string") {
        audioEngineRef.current?.enqueuePcm24k(msg.audio);
      } else if (msg.type === "inputTranscript" && typeof msg.text === "string") {
        activeNaikaTranscriptIdRef.current = null;
        upsertStreamingEntry(activeUserTranscriptIdRef, "user", msg.text);
      } else if (msg.type === "outputTranscript" && typeof msg.text === "string") {
        activeUserTranscriptIdRef.current = null;
        upsertStreamingEntry(activeNaikaTranscriptIdRef, "naika", msg.text);
      } else if (msg.type === "interrupted") {
        audioEngineRef.current?.stopOutput();
        activeNaikaTranscriptIdRef.current = null;
      } else if (msg.type === "turnComplete") {
        activeUserTranscriptIdRef.current = null;
        activeNaikaTranscriptIdRef.current = null;
      } else if (msg.type === "error" && typeof msg.message === "string") {
        setNotice(msg.message);
        appendEntry("system", msg.message);
        setConnectionState("error");
      } else if (msg.type === "closed") {
        stopFrameStreaming();
        if (!universalLoopActiveRef.current) {
          audioEngineRef.current?.stopMic();
          setConnectionState((prev) => (prev === "error" ? "error" : "idle"));
        }
      }
    };

    ws.onerror = () => {
      setNotice("Could not open live voice connection.");
      setConnectionState("error");
    };

    ws.onclose = () => {
      stopFrameStreaming();
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      if (!universalLoopActiveRef.current) {
        audioEngineRef.current?.stopMic();
        setConnectionState((prev) => (prev === "connecting" ? "error" : prev === "live" ? "idle" : prev));
      }
    };
  }, [
    appendEntry,
    captureCurrentFrameBase64,
    connectionState,
    disconnectLive,
    memories,
    savedApiKey,
    settings.apiAddress,
    settings.apiModel,
    settings.apiProvider,
    settings.preferredLanguage,
    settings.systemInstruction,
    settings.voiceName,
    settings.voiceStyle,
    startUniversalVoiceLoop,
    stopFrameStreaming,
    upsertStreamingEntry,
  ]);

  const handleToggleMute = () => {
    setIsMicMuted((prev) => {
      const next = !prev;
      audioEngineRef.current?.setMicMuted(next);
      return next;
    });
  };

  const handleSpeakText = useCallback(
    async (text: string, voiceOverride?: string, styleOverride?: string) => {
      const voice = voiceOverride || settings.voiceName;
      const style = styleOverride || settings.voiceStyle;
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            voice,
            style,
            apiProvider: activeProvider,
            apiKey: activeApiKey || undefined,
            apiAddress: activeAddress || undefined,
            apiModel: activeModel || undefined,
          }),
        });
        const data = (await res.json()) as {
          audioBase64?: string;
          useBrowserVoice?: boolean;
          error?: string;
        };
        if (data.audioBase64) {
          await audioEngineRef.current?.playWavBase64(data.audioBase64);
          return;
        }
        // Universal fallback: speak with browser Web Speech API
        await audioEngineRef.current?.speakWithBrowserVoice(text, voice, {
          rate: settings.speechRate,
        });
      } catch {
        await audioEngineRef.current?.speakWithBrowserVoice(text, voice, {
          rate: settings.speechRate,
        });
      }
    },
    [
      activeAddress,
      activeApiKey,
      activeModel,
      activeProvider,
      settings.speechRate,
      settings.voiceName,
      settings.voiceStyle,
    ]
  );

  const handlePreviewVoice = useCallback(
    async (voiceId: string, style: string) => {
      setPreviewingVoiceId(voiceId);
      setNotice(null);
      try {
        await handleSpeakText(
          `Hello, I'm Naika speaking with the ${voiceId} voice. Share your screen anytime and let's talk through it together.`,
          voiceId,
          style
        );
      } finally {
        setPreviewingVoiceId(null);
      }
    },
    [handleSpeakText]
  );

  const handleAskText = useCallback(
    async (promptText: string, forceVoice = false) => {
      setNotice(null);
      const snapshot = captureCurrentFrameBase64();

      // Auto-detect and persist memories asked in English or Tamil
      const extracted = extractMemoryFromPrompt(promptText);
      let activeMemories = memories;
      if (extracted) {
        activeMemories = addMemory(extracted, "fact");
        setMemories(activeMemories);
        setNotice(`Saved to Memory: "${extracted}"`);
      }
      const memoryContext = buildMemoryContextBlock(activeMemories);

      // Native Gemini Live WebSocket open? Send straight into live session
      if (
        connectionState === "live" &&
        !universalLoopActiveRef.current &&
        wsRef.current &&
        wsRef.current.readyState === WebSocket.OPEN
      ) {
        if (snapshot) {
          wsRef.current.send(JSON.stringify({ type: "video", data: snapshot }));
        }
        wsRef.current.send(JSON.stringify({ type: "text", text: promptText }));
        appendEntry("user", promptText, Boolean(snapshot));
        return;
      }

      // Universal HTTP path — works with ALL providers, keys, addresses, and models
      setIsAsking(true);
      appendEntry("user", promptText, Boolean(snapshot));
      try {
        const res = await fetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: promptText,
            imageBase64: snapshot || undefined,
            systemInstruction: settings.systemInstruction,
            preferredLanguage: settings.preferredLanguage,
            memoryContext: memoryContext || undefined,
            withVoice: forceVoice || settings.autoSpeakReplies,
            voice: settings.voiceName,
            voiceStyle: settings.voiceStyle,
            apiProvider: activeProvider,
            apiKey: activeApiKey || undefined,
            apiAddress: activeAddress || undefined,
            apiModel: activeModel || undefined,
          }),
        });
        const data = (await res.json()) as {
          text?: string;
          audioBase64?: string;
          useBrowserVoice?: boolean;
          note?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Could not get a response from Naika.");
        }
        const replyText = data.text || "No reply returned.";
        appendEntry("naika", replyText);
        if (data.note) setNotice(data.note);

        if (data.audioBase64) {
          await audioEngineRef.current?.playWavBase64(data.audioBase64);
        } else if ((forceVoice || settings.autoSpeakReplies) && data.useBrowserVoice) {
          await audioEngineRef.current?.speakWithBrowserVoice(replyText, settings.voiceName, {
            rate: settings.speechRate,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Request failed.";
        setNotice(msg);
        appendEntry("system", msg);
      } finally {
        setIsAsking(false);
      }
    },
    [
      activeAddress,
      activeApiKey,
      activeModel,
      activeProvider,
      appendEntry,
      captureCurrentFrameBase64,
      connectionState,
      memories,
      settings.autoSpeakReplies,
      settings.preferredLanguage,
      settings.speechRate,
      settings.systemInstruction,
      settings.voiceName,
      settings.voiceStyle,
    ]
  );

  handleAskTextRef.current = handleAskText;

  const handleSaveSettings = async (
    next: NaikaSettings,
    newApiKey: string,
    newExtraApiKey?: string
  ) => {
    saveSettings(next);
    setSettings(next);
    if (newApiKey.trim()) {
      await saveEncryptedApiKey(newApiKey);
      setSavedApiKey(newApiKey.trim());
    }
    if (typeof newExtraApiKey === "string" && newExtraApiKey.trim()) {
      await saveEncryptedExtraApiKey(newExtraApiKey);
      setSavedExtraApiKey(newExtraApiKey.trim());
    }
    if (
      connectionState === "live" &&
      !universalLoopActiveRef.current &&
      wsRef.current &&
      wsRef.current.readyState === WebSocket.OPEN
    ) {
      wsRef.current.send(
        JSON.stringify({
          type: "contextUpdate",
          systemInstruction: [
            next.systemInstruction,
            next.voiceStyle ? `Voice and delivery tone: ${next.voiceStyle}.` : "",
            next.preferredLanguage === "ta"
              ? "Language preference: Reply naturally in Tamil (தமிழ்) using simple everyday words."
              : next.preferredLanguage === "en"
              ? "Language preference: Reply clearly in English."
              : "Language preference: Match the user's language (Tamil, English, or Tanglish).",
            buildMemoryContextBlock(memories),
          ]
            .filter(Boolean)
            .join("\n\n"),
        })
      );
    }
  };

  const handleAddMemory = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const next = addMemory(clean, "note");
    setMemories(next);
    setNotice(`Saved to Memory: "${clean.slice(0, 60)}${clean.length > 60 ? "..." : ""}"`);
  };

  const handleRemoveMemory = (id: string) => {
    setMemories(removeMemory(id));
  };

  const handleClearMemories = () => {
    setMemories(clearMemories());
    setNotice("Persistent memory cleared.");
  };

  const handleChangeLanguage = (lang: "auto" | "ta" | "en") => {
    const next: NaikaSettings = { ...settings, preferredLanguage: lang };
    setSettings(next);
    saveSettings(next);
  };

  const handleClearApiKey = () => {
    clearEncryptedApiKey();
    setSavedApiKey("");
  };

  const handleClearExtraApiKey = () => {
    clearEncryptedExtraApiKey();
    setSavedExtraApiKey("");
  };

  const handleJumpToTool = (target: "video" | "image" | "game" | "voice") => {
    if (target === "voice") {
      setActiveTab("voices");
      return;
    }
    setStudioTool(target === "game" ? "games" : target);
    setActiveTab("studio");
  };

  const handlePlanScreenAction = async (command: string) => {
    const snapshot = captureCurrentFrameBase64();
    try {
      const res = await fetch("/api/screen-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command,
          imageBase64: snapshot || undefined,
          preferredLanguage: settings.preferredLanguage,
          apiProvider: activeProvider,
          apiKey: activeApiKey || undefined,
          apiAddress: activeAddress || undefined,
          apiModel: activeModel || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || "Could not plan screen action.");
        return null;
      }
      return data;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Screen operator request failed.");
      return null;
    }
  };

  const handleTestConnection = async (
    apiProvider: ApiProvider,
    apiKey: string,
    apiAddress: string,
    apiModel: string
  ) => {
    try {
      const res = await fetch("/api/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiProvider,
          apiKey: apiKey.trim() || undefined,
          apiAddress: apiAddress.trim() || undefined,
          apiModel: apiModel.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      return {
        ok: Boolean(data.ok),
        message: data.message || (res.ok ? "Connected." : "Connection failed."),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : "Network error.",
      };
    }
  };

  const handleFetchModels = async (
    apiProvider: ApiProvider,
    apiKey: string,
    apiAddress: string
  ) => {
    try {
      const res = await fetch("/api/settings/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiProvider,
          apiKey: apiKey.trim() || undefined,
          apiAddress: apiAddress.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        provider?: string;
        models?: string[];
        error?: string;
      };
      return {
        ok: Boolean(data.ok),
        provider: data.provider,
        models: data.models || [],
        error: data.error,
      };
    } catch (err) {
      return {
        ok: false,
        models: [],
        error: err instanceof Error ? err.message : "Could not fetch models.",
      };
    }
  };

  const handleToggleColorMode = () => {
    const next: NaikaSettings = {
      ...settings,
      colorMode: settings.colorMode === "dark" ? "light" : "dark",
    };
    setSettings(next);
    saveSettings(next);
  };

  const handleSelectVoice = (voiceId: string) => {
    const next: NaikaSettings = { ...settings, voiceName: voiceId };
    setSettings(next);
    saveSettings(next);
  };

  const handleChangeStyle = (style: string) => {
    const next: NaikaSettings = { ...settings, voiceStyle: style };
    setSettings(next);
    saveSettings(next);
  };

  const isLive = connectionState === "live";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#060912] text-slate-900 dark:text-slate-100 transition-colors duration-200">
      <div className="fixed inset-0 naika-grid-bg opacity-35 dark:opacity-20 pointer-events-none" aria-hidden="true" />

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/80 bg-white/85 dark:bg-[#060912]/85 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab("stage")}
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/pwa-192x192.png"
              alt="Naika app icon"
              className="w-9 h-9 rounded-xl object-cover border border-cyan-500/40 shadow-md"
            />
            <span className="font-display text-xl font-bold tracking-wider text-slate-900 dark:text-white">
              Naika
            </span>
          </button>

          <nav className="hidden sm:flex items-center gap-7 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab("stage")}
              className={`pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "stage"
                  ? "naika-accent-text border-current"
                  : "text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Live Stage
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "studio"
                  ? "naika-accent-text border-current"
                  : "text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("voices")}
              className={`pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "voices"
                  ? "naika-accent-text border-current"
                  : "text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Voices
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("android")}
              className={`pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "android"
                  ? "naika-accent-text border-current"
                  : "text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Android
            </button>
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="pb-0.5 border-b-2 border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Settings
            </button>
          </nav>

          <button
            type="button"
            onClick={() => void connectLive()}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-opacity cursor-pointer whitespace-nowrap shrink-0 ${
              isLive
                ? "bg-rose-600 hover:bg-rose-500 text-white"
                : "text-slate-950 naika-accent-bg hover:opacity-90"
            }`}
          >
            {isLive ? (
              <>
                <PhoneOff className="w-4 h-4" />
                End Session
              </>
            ) : connectionState === "connecting" ? (
              <>
                <Phone className="w-4 h-4" />
                Connecting...
              </>
            ) : (
              <>
                <Phone className="w-4 h-4" />
                Connect Live
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-[1440px] w-full mx-auto px-5 sm:px-8 py-6 pb-28 space-y-6">
        {/* Workspace Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {settings.activeModelSlot === "extra"
                ? settings.extraModel.label || "Extra Model"
                : "Gemini Primary"}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tab uppercase">{activeProvider}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tab">{activeModel || "gemini-4-live"}</span>
            {liveModeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="naika-accent-text">{liveModeLabel}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Quick Language Switcher (Auto TA/EN, தமிழ், EN) */}
            <div
              className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-[#0b1120]"
              role="group"
              aria-label="Language preference"
            >
              {(
                [
                  { id: "auto", label: "Auto" },
                  { id: "ta", label: "தமிழ்" },
                  { id: "en", label: "EN" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleChangeLanguage(item.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.preferredLanguage === item.id
                      ? "naika-accent-bg text-slate-950"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-cyan-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Open saved memory vault"
            >
              <Brain className="w-3.5 h-3.5 naika-accent-text" />
              <span className="font-mono-tab">Memory ({memories.length})</span>
            </button>

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void triggerPwaInstall()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Install App
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleColorMode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Toggle dark or light mode"
            >
              {settings.colorMode === "dark" ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  Light
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  Dark
                </>
              )}
            </button>

            <a
              href={getServerHtmlDownloadUrl(settings)}
              download="naika-online-assistant.html"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download HTML
            </a>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-cyan-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
              API & Settings
            </button>
          </div>
        </div>

        {/* Bottom dock handles main 5-tool navigation cleanly across desktop and mobile */}

        {notice && (
          <div
            role="status"
            className="flex items-center justify-between gap-4 px-4 py-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-semibold underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === "stage" ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8 space-y-6">
              <ScreenStage
                videoRef={videoRef}
                screenSource={screenSource}
                screenFps={settings.screenFps}
                isLive={isLive}
                onStartScreenShare={() => void handleStartScreenShare()}
                onStartCamera={() => void handleStartCamera()}
                onStopMedia={stopMedia}
                onSnapshotAsk={() =>
                  void handleAskText(
                    "Look at my screen and briefly explain what you see and how you can help."
                  )
                }
                isAskingSnapshot={isAsking}
              />

              <div className="flex flex-col md:flex-row items-center justify-between gap-6 px-6 py-6 rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0b1120]">
                <AudioOrb
                  audioEngine={audioEngineRef.current!}
                  connectionState={connectionState}
                  isSpeaking={isSpeaking}
                  isMicMuted={isMicMuted}
                  voiceName={settings.voiceName}
                  compact
                />

                <div className="flex-1 flex flex-col items-center md:items-start text-center md:text-left space-y-4 max-w-md">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                      {isSpeaking
                        ? "Naika is speaking"
                        : isLive
                        ? isMicMuted
                          ? "Microphone muted"
                          : "Listening in real time"
                        : "Ready for live conversation"}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      Works with Gemini native Live API as well as OpenAI, OpenRouter, Groq, DeepSeek, Anthropic Claude, or any custom HTTPS API via universal voice mode.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => void connectLive()}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-opacity cursor-pointer whitespace-nowrap shrink-0 ${
                        isLive
                          ? "bg-rose-600 hover:bg-rose-500 text-white"
                          : "text-slate-950 naika-accent-bg hover:opacity-90"
                      }`}
                    >
                      {isLive ? (
                        <>
                          <PhoneOff className="w-4 h-4" />
                          Stop Live Voice
                        </>
                      ) : connectionState === "connecting" ? (
                        "Connecting..."
                      ) : (
                        <>
                          <Phone className="w-4 h-4" />
                          Start Live Voice
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleMute}
                      disabled={!isLive}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {isMicMuted ? (
                        <>
                          <MicOff className="w-4 h-4 text-amber-500" />
                          Unmute Mic
                        </>
                      ) : (
                        <>
                          <Mic className="w-4 h-4" />
                          Mute Mic
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => audioEngineRef.current?.stopOutput()}
                      disabled={!isSpeaking}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Stop Audio
                    </button>
                  </div>
                </div>
              </div>

              <ScreenActionPanel
                hasScreen={screenSource !== "none"}
                onPlanAction={handlePlanScreenAction}
                onSpeakText={(text) => void handleSpeakText(text)}
                onJumpToTool={handleJumpToTool}
              />
            </div>

            <div className="xl:col-span-4">
              <TranscriptPanel
                entries={entries}
                onSendText={(text) => void handleAskText(text)}
                onClear={() => setEntries([])}
                onSpeakText={(text) => void handleSpeakText(text)}
                onRemember={handleAddMemory}
                isBusy={isAsking}
                isLive={isLive}
                hasVideo={screenSource !== "none"}
              />
            </div>
          </div>
        ) : activeTab === "studio" ? (
          <StudioPanel
            settings={{
              ...settings,
              apiProvider: activeProvider,
              apiAddress: activeAddress,
              apiModel: activeModel,
            }}
            savedApiKey={activeApiKey}
            initialTool={studioTool}
            onSpeakText={(text) => handleSpeakText(text)}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        ) : activeTab === "voices" ? (
          <VoicesPanel
            voices={voices}
            selectedVoice={settings.voiceName}
            voiceStyle={settings.voiceStyle}
            settings={settings}
            savedApiKey={activeApiKey}
            onSelectVoice={handleSelectVoice}
            onChangeStyle={handleChangeStyle}
            onPreviewVoice={handlePreviewVoice}
            previewingVoiceId={previewingVoiceId}
          />
        ) : (
          <AndroidHub
            settings={settings}
            isInstallable={isInstallable}
            isInstalled={isInstalled}
            isIOS={isIOS}
            onInstallPwa={triggerPwaInstall}
            onChangeBundleSize={(mb) => {
              const clamped = Math.max(25, Math.min(500, Math.round(mb)));
              const next: NaikaSettings = { ...settings, apkBundleSizeMb: clamped };
              setSettings(next);
              saveSettings(next);
            }}
          />
        )}
      </main>

      {/* Footer Attribution */}
      <footer className="relative z-10 pb-24 border-t border-slate-200 dark:border-slate-800/70 bg-white/60 dark:bg-[#060912]/60 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>
            <strong className="font-display font-semibold text-slate-900 dark:text-slate-100">
              Naika
            </strong>
            <span className="mx-2" aria-hidden="true">·</span>
            Live Screen Talking Assistant
          </span>
          <span>
            Created by{" "}
            <strong className="font-semibold text-slate-900 dark:text-white naika-accent-text">
              Shivacharan Sir
            </strong>
          </span>
        </div>
      </footer>

      {/* Separate Bottom Tool Dock: Video | Image | Voice | Game | Chat */}
      <nav
        aria-label="Naika tools dock"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#060912]/95 backdrop-blur-xl shadow-2xl"
      >
        <div className="max-w-3xl mx-auto px-2 py-2 grid grid-cols-5 gap-1.5">
          {(
            [
              {
                id: "video",
                label: "Video",
                icon: Film,
                active: activeTab === "studio" && studioTool === "video",
                onClick: () => {
                  setStudioTool("video");
                  setActiveTab("studio");
                },
              },
              {
                id: "image",
                label: "Image",
                icon: ImageIcon,
                active: activeTab === "studio" && studioTool === "image",
                onClick: () => {
                  setStudioTool("image");
                  setActiveTab("studio");
                },
              },
              {
                id: "voice",
                label: "Voice",
                icon: Volume2,
                active: activeTab === "voices",
                onClick: () => setActiveTab("voices"),
              },
              {
                id: "game",
                label: "Game",
                icon: Gamepad2,
                active: activeTab === "studio" && studioTool === "games",
                onClick: () => {
                  setStudioTool("games");
                  setActiveTab("studio");
                },
              },
              {
                id: "chat",
                label: "Chat",
                icon: MessageSquare,
                active: activeTab === "stage",
                onClick: () => setActiveTab("stage"),
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-[11px] font-semibold transition-all cursor-pointer ${
                  item.active
                    ? "naika-accent-bg text-slate-950 shadow-md"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <SettingsDrawer
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        savedApiKey={savedApiKey}
        savedExtraApiKey={savedExtraApiKey}
        voices={voices}
        hasServerKey={hasServerKey}
        memories={memories}
        onAddMemory={handleAddMemory}
        onRemoveMemory={handleRemoveMemory}
        onClearMemories={handleClearMemories}
        onSave={handleSaveSettings}
        onClearApiKey={handleClearApiKey}
        onClearExtraApiKey={handleClearExtraApiKey}
        onTestConnection={handleTestConnection}
        onFetchModels={handleFetchModels}
        onPreviewVoice={(voice, style) => handlePreviewVoice(voice, style)}
        isPreviewingVoice={Boolean(previewingVoiceId)}
        onDownloadHtml={() =>
          setNotice("Download started from server — check your Downloads folder for naika-online-assistant.html.")
        }
      />
    </div>
  );
}
