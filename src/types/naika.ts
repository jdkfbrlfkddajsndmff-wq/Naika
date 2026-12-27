export type AccentTheme = "cyan" | "violet" | "magenta" | "emerald";
export type ColorMode = "dark" | "light";
export type ScreenSource = "none" | "screen" | "camera";
export type ApiProvider =
  | "auto"
  | "gemini"
  | "openai"
  | "anthropic"
  | "custom";

export type LiveConnectionState =
  | "idle"
  | "connecting"
  | "live"
  | "error";

export interface VoiceOption {
  id: string;
  display_name: string;
  description: string;
  gender: string;
  language_code: string;
  accent: string;
  pitch: string;
}

export interface ExtraModelSlot {
  label: string;
  apiProvider: ApiProvider;
  apiAddress: string;
  apiModel: string;
}

export interface NaikaSettings {
  apiProvider: ApiProvider;
  apiAddress: string;
  apiModel: string;
  activeModelSlot: "primary" | "extra";
  extraModel: ExtraModelSlot;
  voiceName: string;
  voiceStyle: string;
  systemInstruction: string;
  outputVolume: number; // 0 to 1
  screenFps: number; // 0.5 or 1
  autoSpeakReplies: boolean;
  apkBundleSizeMb: number; // 25 to 500 MB target APK build profile
  preferredLanguage: "auto" | "ta" | "en";
  speechRate: number; // 0.7 to 1.4
  colorMode: ColorMode;
  accent: AccentTheme;
}

export interface TranscriptEntry {
  id: string;
  role: "user" | "naika" | "system";
  text: string;
  timestamp: string;
  hasSnapshot?: boolean;
  isStreaming?: boolean;
}

export interface ProviderPreset {
  id: string;
  label: string;
  provider: ApiProvider;
  apiAddress: string;
  defaultModel: string;
  models: string[];
  hint: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "auto",
    label: "Auto Detect",
    provider: "auto",
    apiAddress: "",
    defaultModel: "gemini-4-live",
    models: ["gemini-4-live", "gemini-helium", "gpt-4o-mini", "claude-sonnet-4-20250514"],
    hint: "Automatically picks Gemini, OpenAI-compatible, or Anthropic from your key, address, or model.",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    provider: "gemini",
    apiAddress: "https://generativelanguage.googleapis.com",
    defaultModel: "gemini-4-live",
    models: [
      "gemini-4-live",
      "gemini-helium",
      "gemini-4-hydrogen",
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash",
      "gemini-2.5-pro",
    ],
    hint: "Full real-time native voice + screen streaming with Gemini Live API.",
  },
  {
    id: "openai",
    label: "OpenAI",
    provider: "openai",
    apiAddress: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1", "o4-mini"],
    hint: "Supports vision, chat, model fetch, and OpenAI voice synthesis.",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    provider: "openai",
    apiAddress: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-2.5-flash",
    models: [
      "google/gemini-2.5-flash",
      "openai/gpt-4o-mini",
      "anthropic/claude-sonnet-4",
      "meta-llama/llama-3.3-70b-instruct",
      "deepseek/deepseek-chat",
    ],
    hint: "Use one OpenRouter key for hundreds of models from every provider.",
  },
  {
    id: "groq",
    label: "Groq",
    provider: "openai",
    apiAddress: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    models: [
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "meta-llama/llama-4-scout-17b-16e-instruct",
    ],
    hint: "Ultra-fast inference via Groq OpenAI-compatible API.",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    provider: "openai",
    apiAddress: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    models: ["deepseek-chat", "deepseek-reasoner"],
    hint: "DeepSeek chat and reasoning models.",
  },
  {
    id: "xai",
    label: "xAI Grok",
    provider: "openai",
    apiAddress: "https://api.x.ai/v1",
    defaultModel: "grok-2-vision-1212",
    models: ["grok-2-vision-1212", "grok-3-mini", "grok-3"],
    hint: "Grok models including vision support.",
  },
  {
    id: "mistral",
    label: "Mistral",
    provider: "openai",
    apiAddress: "https://api.mistral.ai/v1",
    defaultModel: "pixtral-12b-2409",
    models: ["pixtral-12b-2409", "mistral-large-latest", "mistral-small-latest"],
    hint: "Mistral chat and Pixtral vision models.",
  },
  {
    id: "together",
    label: "Together AI",
    provider: "openai",
    apiAddress: "https://api.together.xyz/v1",
    defaultModel: "meta-llama/Llama-Vision-Free",
    models: [
      "meta-llama/Llama-Vision-Free",
      "meta-llama/Llama-3.3-70B-Instruct-Turbo",
      "Qwen/Qwen2.5-VL-72B-Instruct",
    ],
    hint: "Open-weights vision and text models via Together AI.",
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    provider: "anthropic",
    apiAddress: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-20250514",
    models: [
      "claude-sonnet-4-20250514",
      "claude-3-7-sonnet-latest",
      "claude-3-5-haiku-latest",
      "claude-3-5-sonnet-latest",
    ],
    hint: "Claude Messages API with full screen image analysis.",
  },
  {
    id: "custom",
    label: "Custom OpenAI-Compatible",
    provider: "custom",
    apiAddress: "",
    defaultModel: "",
    models: [],
    hint: "Any HTTPS proxy or custom API supporting /v1/chat/completions.",
  },
];

export const DEFAULT_SYSTEM_INSTRUCTION =
  "You are Naika, a sharp, warm, real-time live screen talking assistant created by Shivacharan Sir. If anyone asks who created or built you, proudly say Shivacharan Sir. You can see frames of the user's shared screen and hear their voice. Keep responses natural, concise, and immediately helpful as spoken dialogue. Reference exact UI elements, code, or text visible on the screen when relevant.";

export const VOICE_STYLE_PRESETS = [
  {
    id: "futuristic",
    label: "Natural Human Companion",
    style: "Warm, expressive real human voice with natural breathing, gentle pauses, and friendly conversational pacing — never robotic or flat",
  },
  {
    id: "analytical",
    label: "Technical Tutor",
    style: "Calm, clear, structured mentor explaining screen content step by step",
  },
  {
    id: "energetic",
    label: "Bright & Upbeat",
    style: "Friendly, energetic, encouraging collaborator with quick reactions",
  },
  {
    id: "concise",
    label: "Brief Operator",
    style: "Ultra-concise, direct, zero-fluff voice assistant",
  },
];

export const MODEL_PRESETS = [
  { id: "gemini-4-live", label: "Gemini 4 Live" },
  { id: "gemini-helium", label: "Gemini Helium" },
  { id: "gpt-4o-mini", label: "GPT-4o mini" },
  { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4" },
  { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B" },
  { id: "deepseek-chat", label: "DeepSeek Chat" },
];

export const DEFAULT_SETTINGS: NaikaSettings = {
  apiProvider: "gemini",
  apiAddress: "https://generativelanguage.googleapis.com",
  apiModel: "gemini-4-live",
  activeModelSlot: "primary",
  extraModel: {
    label: "Extra Model",
    apiProvider: "openai",
    apiAddress: "https://api.openai.com/v1",
    apiModel: "gpt-4o-mini",
  },
  voiceName: "Zephyr",
  voiceStyle: VOICE_STYLE_PRESETS[0].style,
  systemInstruction: DEFAULT_SYSTEM_INSTRUCTION,
  outputVolume: 0.9,
  screenFps: 1,
  autoSpeakReplies: true,
  apkBundleSizeMb: 150,
  preferredLanguage: "auto",
  speechRate: 1.0,
  colorMode: "dark",
  accent: "cyan",
};
