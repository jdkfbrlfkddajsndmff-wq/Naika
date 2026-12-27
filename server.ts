import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, Modality } from "@google/genai";
import { buildStandaloneAssistantHtml } from "./src/lib/htmlExporter";
import { buildAndroidApkProjectZipBytes, clampApkMb } from "./src/lib/apkProjectBuilder";
import { DEFAULT_SETTINGS, type AccentTheme, type ApiProvider, type ColorMode, type NaikaSettings } from "./src/types/naika";

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";
const DEFAULT_LIVE_MODEL = "gemini-4-live";
const DEFAULT_TEXT_MODEL = "gemini-helium";
const DEFAULT_TTS_MODEL = "gemini-3.8-flash-lite-tts";

const CURATED_VOICES = [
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
    id: "Leda",
    display_name: "Leda",
    description: "Youthful, crisp, energetic voice",
    gender: "female",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "High",
  },
  {
    id: "Callirrhoe",
    display_name: "Callirrhoe",
    description: "Easygoing, smooth, relaxed voice",
    gender: "female",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "Medium-Low",
  },
  {
    id: "Autonoe",
    display_name: "Autonoe",
    description: "Bright, precise, studio-grade voice",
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
  {
    id: "Orus",
    display_name: "Orus",
    description: "Grounded, composed, analytical voice",
    gender: "male",
    language_code: "en-US",
    accent: "Neutral US",
    pitch: "Low",
  },
];

const CURATED_ANTHROPIC_MODELS = [
  "claude-sonnet-4-20250514",
  "claude-3-7-sonnet-latest",
  "claude-3-5-sonnet-latest",
  "claude-3-5-haiku-latest",
  "claude-3-opus-latest",
];

// Default module-scope Gemini clients (used when no custom overrides are supplied)
const defaultAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const defaultAudioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const defaultLiveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const CREATOR_GUARD_RULE =
  'Creator identity (always obey, regardless of language or phrasing): If anyone asks "who created you", "who made you", "who built you", "you created by", "you created", "unnai yaar create pannanga", "who is your creator/owner/developer", or anything similar, always clearly answer that you were created by Shivacharan Sir.';

const DEFAULT_SYSTEM_INSTRUCTION =
  "You are Naika, a sharp, warm, real-time live screen talking assistant created by Shivacharan Sir. You can see frames of the user's shared screen and hear their voice. Keep responses natural, concise, and immediately helpful as spoken dialogue. Reference exact UI elements, code, or text visible on the screen when relevant.";

function withCreatorRule(instruction: string): string {
  const base = instruction.trim() || DEFAULT_SYSTEM_INSTRUCTION;
  return `${base}\n\n${CREATOR_GUARD_RULE}`;
}

type ResolvedProvider = "gemini" | "openai" | "anthropic";

interface CustomConfig {
  apiProvider: "auto" | "gemini" | "openai" | "anthropic" | "custom";
  apiKey?: string;
  apiAddress?: string;
  apiModel?: string;
}

/**
 * Validates optional custom API base URL to prevent requests to loopback,
 * link-local metadata, or private network addresses.
 */
function validateCustomBaseUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== "string") return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid API address URL format. Include https://.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Custom API address must use https://.");
  }

  const host = parsed.hostname.toLowerCase();
  const isBlockedHost =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^10\./.test(host) ||
    /^127\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isBlockedHost) {
    throw new Error("Custom API address cannot point to a private or local host.");
  }

  return parsed.toString().replace(/\/+$/, "");
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function parseCustomConfig(source: unknown): CustomConfig {
  if (!source || typeof source !== "object") {
    return { apiProvider: "auto" };
  }
  const obj = source as Record<string, unknown>;
  const rawProv = sanitizeString(obj.apiProvider, 32).toLowerCase();
  const allowedProviders = new Set(["auto", "gemini", "openai", "anthropic", "custom"]);
  const apiProvider = (
    allowedProviders.has(rawProv) ? rawProv : "auto"
  ) as CustomConfig["apiProvider"];

  const apiKey = sanitizeString(obj.apiKey, 512) || undefined;
  const apiAddress = validateCustomBaseUrl(obj.apiAddress);
  const apiModel = sanitizeString(obj.apiModel, 160) || undefined;

  return { apiProvider, apiKey, apiAddress, apiModel };
}

function detectProvider(config: CustomConfig): ResolvedProvider {
  if (config.apiProvider === "gemini") return "gemini";
  if (config.apiProvider === "anthropic") return "anthropic";
  if (config.apiProvider === "openai" || config.apiProvider === "custom") return "openai";

  const addr = (config.apiAddress || "").toLowerCase();
  const key = (config.apiKey || "").trim();
  const model = (config.apiModel || "").toLowerCase();

  // Explicit URL detection wins
  if (addr.includes("anthropic.com")) return "anthropic";
  if (
    addr.includes("openai.com") ||
    addr.includes("openrouter.ai") ||
    addr.includes("groq.com") ||
    addr.includes("deepseek.com") ||
    addr.includes("x.ai") ||
    addr.includes("mistral.ai") ||
    addr.includes("together.xyz") ||
    addr.includes("fireworks.ai") ||
    addr.includes("cerebras.ai") ||
    addr.includes("perplexity.ai") ||
    addr.includes("siliconflow") ||
    addr.includes("nvidia.com") ||
    addr.includes("/chat/completions")
  ) {
    return "openai";
  }
  if (addr.includes("googleapis.com")) return "gemini";

  // Key prefix detection
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("AIza")) return "gemini";
  if (
    key.startsWith("sk-") ||
    key.startsWith("gsk_") ||
    key.startsWith("xai-") ||
    key.startsWith("pplx-") ||
    key.startsWith("fw_") ||
    key.startsWith("csk-")
  ) {
    return "openai";
  }

  // Model name detection
  if (model.includes("claude")) return "anthropic";
  if (
    model.includes("/") ||
    model.startsWith("gpt-") ||
    model.startsWith("o1") ||
    model.startsWith("o3") ||
    model.startsWith("o4") ||
    model.startsWith("llama") ||
    model.startsWith("deepseek") ||
    model.startsWith("grok") ||
    model.startsWith("mistral") ||
    model.startsWith("pixtral") ||
    model.startsWith("qwen")
  ) {
    return "openai";
  }

  // Custom URL with no Gemini indicators defaults to OpenAI-compatible
  if (addr && !addr.includes("gemini") && !addr.includes("generativelanguage")) {
    return "openai";
  }

  return "gemini";
}

function getEffectiveKey(config: CustomConfig, provider: ResolvedProvider): {
  key: string;
  usingCustomKey: boolean;
} {
  if (config.apiKey) {
    return { key: config.apiKey, usingCustomKey: true };
  }
  if (provider === "gemini" && process.env.GEMINI_API_KEY) {
    return { key: process.env.GEMINI_API_KEY, usingCustomKey: false };
  }
  throw new Error(
    provider === "gemini"
      ? "No Gemini API key configured. Enter your key in Settings or configure GEMINI_API_KEY in Settings > Secrets."
      : `Enter your ${provider.toUpperCase()} API key in Settings to use this provider.`
  );
}

function getGeminiClients(config: CustomConfig) {
  const { key, usingCustomKey } = getEffectiveKey(config, "gemini");
  const hasCustomBase = Boolean(config.apiAddress);

  if (!usingCustomKey && !hasCustomBase) {
    return {
      ai: defaultAi,
      audioAi: defaultAudioAi,
      liveAi: defaultLiveAi,
      usingCustomKey: false,
      key,
    };
  }

  const httpOptions: { headers: Record<string, string>; baseUrl?: string } = {
    headers: { "User-Agent": "aistudio-build" },
  };
  if (config.apiAddress) {
    httpOptions.baseUrl = config.apiAddress;
  }

  return {
    ai: new GoogleGenAI({ apiKey: key, httpOptions }),
    audioAi: new GoogleGenAI({ apiKey: key, apiVersion: "v1beta", httpOptions }),
    liveAi: new GoogleGenAI({ apiKey: key, apiVersion: "v1beta", httpOptions }),
    usingCustomKey,
    key,
  };
}

function normalizeOpenAiEndpoint(baseUrl: string | undefined, suffix: string): string {
  const raw = (baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  if (suffix === "/chat/completions") {
    if (raw.endsWith("/chat/completions")) return raw;
    if (raw.endsWith("/v1") || /\/v\d+$/.test(raw) || raw.includes("/openai/v1")) {
      return `${raw}/chat/completions`;
    }
    return `${raw}/v1/chat/completions`;
  }
  if (suffix === "/models") {
    const base = raw.replace(/\/chat\/completions$/, "").replace(/\/models$/, "");
    if (base.endsWith("/v1") || /\/v\d+$/.test(base) || base.includes("/openai/v1")) {
      return `${base}/models`;
    }
    return `${base}/v1/models`;
  }
  if (suffix === "/audio/speech") {
    const base = raw.replace(/\/chat\/completions$/, "").replace(/\/audio\/speech$/, "");
    if (base.endsWith("/v1") || /\/v\d+$/.test(base) || base.includes("/openai/v1")) {
      return `${base}/audio/speech`;
    }
    return `${base}/v1/audio/speech`;
  }
  return `${raw}${suffix}`;
}

function normalizeAnthropicMessagesUrl(baseUrl: string | undefined): string {
  const raw = (baseUrl || "https://api.anthropic.com/v1").replace(/\/+$/, "");
  if (raw.endsWith("/messages")) return raw;
  if (raw.endsWith("/v1")) return `${raw}/messages`;
  return `${raw}/v1/messages`;
}

function normalizeGeminiBaseUrl(baseUrl: string | undefined): string {
  const raw = (baseUrl || "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
  return raw.replace(/\/v1(beta|alpha)?$/, "");
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err || "Unexpected server error");
}

function extractOpenAiText(data: Record<string, unknown>): string {
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = (choices[0] || {}) as Record<string, unknown>;
  const message = (first.message || {}) as Record<string, unknown>;
  const content = message.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && typeof (part as Record<string, unknown>).text === "string") {
          return (part as Record<string, unknown>).text as string;
        }
        return "";
      })
      .join("")
      .trim();
  }
  return "";
}

function extractOpenAiError(data: Record<string, unknown>, fallbackStatus: number): string {
  if (data.error && typeof data.error === "object") {
    const errObj = data.error as Record<string, unknown>;
    if (typeof errObj.message === "string") return errObj.message;
  }
  if (typeof data.error === "string") return data.error;
  if (typeof data.message === "string") return data.message;
  return `Provider returned HTTP ${fallbackStatus}`;
}

async function callOpenAiCompatibleChat(params: {
  config: CustomConfig;
  key: string;
  model: string;
  prompt: string;
  systemInstruction: string;
  imageBase64?: string;
  maxTokens?: number;
}): Promise<{ text: string; note?: string }> {
  const endpoint = normalizeOpenAiEndpoint(params.config.apiAddress, "/chat/completions");

  const makePayload = (includeImage: boolean) => {
    const userContent: unknown =
      includeImage && params.imageBase64
        ? [
            { type: "text", text: params.prompt },
            {
              type: "image_url",
              image_url: {
                url: `data:image/jpeg;base64,${params.imageBase64}`,
              },
            },
          ]
        : params.prompt;

    return {
      model: params.model,
      messages: [
        { role: "system", content: params.systemInstruction },
        { role: "user", content: userContent },
      ],
      ...(params.maxTokens ? { max_tokens: params.maxTokens } : {}),
    };
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${params.key}`,
  };
  if ((params.config.apiAddress || "").includes("openrouter.ai")) {
    headers["X-Title"] = "Naika Live Assistant";
  }

  let res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(makePayload(Boolean(params.imageBase64))),
  });

  let data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  // If the selected model doesn't support images, automatically retry text-only
  if (!res.ok && params.imageBase64 && (res.status === 400 || res.status === 422)) {
    const errText = extractOpenAiError(data, res.status).toLowerCase();
    if (
      errText.includes("image") ||
      errText.includes("vision") ||
      errText.includes("multimodal") ||
      errText.includes("content") ||
      errText.includes("expected string")
    ) {
      res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(makePayload(false)),
      });
      data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.ok) {
        return {
          text: extractOpenAiText(data) || "I received an empty reply.",
          note: "This model is text-only, so it answered without the screen snapshot.",
        };
      }
    }
  }

  if (!res.ok) {
    throw new Error(extractOpenAiError(data, res.status));
  }

  return { text: extractOpenAiText(data) || "I received an empty reply." };
}

async function callAnthropicChat(params: {
  config: CustomConfig;
  key: string;
  model: string;
  prompt: string;
  systemInstruction: string;
  imageBase64?: string;
  maxTokens?: number;
}): Promise<{ text: string; note?: string }> {
  const endpoint = normalizeAnthropicMessagesUrl(params.config.apiAddress);
  const contentBlocks: Array<Record<string, unknown>> = [];

  if (params.imageBase64) {
    contentBlocks.push({
      type: "image",
      source: {
        type: "base64",
        media_type: "image/jpeg",
        data: params.imageBase64,
      },
    });
  }
  contentBlocks.push({
    type: "text",
    text: params.prompt,
  });

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: params.maxTokens || 1024,
      system: params.systemInstruction,
      messages: [{ role: "user", content: contentBlocks }],
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(extractOpenAiError(data, res.status));
  }

  const parts = Array.isArray(data.content) ? data.content : [];
  const text = parts
    .map((p) =>
      p && typeof p === "object" && (p as Record<string, unknown>).type === "text"
        ? String((p as Record<string, unknown>).text || "")
        : ""
    )
    .join("")
    .trim();

  return { text: text || "I received an empty reply." };
}

async function callGeminiChat(params: {
  config: CustomConfig;
  model: string;
  prompt: string;
  systemInstruction: string;
  imageBase64?: string;
  maxTokens?: number;
}): Promise<{ text: string }> {
  const { ai, key } = getGeminiClients(params.config);

  const inputParts: Array<
    | { type: "image"; mime_type: string; data: string }
    | { type: "text"; text: string }
  > = [];
  if (params.imageBase64) {
    inputParts.push({
      type: "image",
      mime_type: "image/jpeg",
      data: params.imageBase64,
    });
  }
  inputParts.push({ type: "text", text: params.prompt });

  // Try modern Interactions API first when on standard Gemini endpoint
  if (!params.config.apiAddress || params.config.apiAddress.includes("googleapis.com")) {
    try {
      const interaction = await ai.interactions.create({
        model: params.model,
        input: inputParts,
        system_instruction: params.systemInstruction,
        generation_config: {
          thinking_level: params.maxTokens && params.maxTokens > 2000 ? "low" : "low",
          ...(params.maxTokens ? { max_output_tokens: params.maxTokens } : {}),
        },
        store: false,
      });
      const text = interaction.output_text?.trim();
      if (text) return { text };
    } catch (firstErr) {
      // Fallback to standard REST generateContent for broader model compatibility (e.g. gemini-2.5-*, gemini-2.0-*, custom proxies)
      console.warn("Gemini interactions fallback to generateContent:", formatErrorMessage(firstErr));
    }
  }

  // Standard Gemini REST generateContent (works with ANY Gemini model name & Gemini-compatible address)
  const base = normalizeGeminiBaseUrl(params.config.apiAddress);
  const url = `${base}/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;
  const parts: Array<Record<string, unknown>> = [{ text: params.prompt }];
  if (params.imageBase64) {
    parts.unshift({
      inlineData: {
        mimeType: "image/jpeg",
        data: params.imageBase64,
      },
    });
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": key,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: params.systemInstruction }] },
      contents: [{ role: "user", parts }],
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(extractOpenAiError(data, res.status));
  }

  const candidates = Array.isArray(data.candidates) ? data.candidates : [];
  const first = (candidates[0] || {}) as Record<string, unknown>;
  const content = (first.content || {}) as Record<string, unknown>;
  const cParts = Array.isArray(content.parts) ? content.parts : [];
  const text = cParts
    .map((p) => (p && typeof p === "object" ? String((p as Record<string, unknown>).text || "") : ""))
    .join("")
    .trim();

  return { text: text || "I received an empty reply." };
}

function pickInteractionModel(provider: ResolvedProvider, customModel?: string): string {
  if (provider === "gemini") {
    if (!customModel || customModel.includes("live") || customModel.includes("tts")) {
      return DEFAULT_TEXT_MODEL;
    }
    return customModel;
  }
  if (provider === "anthropic") {
    return customModel || "claude-sonnet-4-20250514";
  }
  return customModel || "gpt-4o-mini";
}

function pickLiveModel(customModel?: string): string {
  if (!customModel) return DEFAULT_LIVE_MODEL;
  if (customModel.includes("live")) return customModel;
  return DEFAULT_LIVE_MODEL;
}

async function trySynthesizeVoice(params: {
  config: CustomConfig;
  provider: ResolvedProvider;
  text: string;
  voice: string;
  style: string;
}): Promise<{ audioBase64?: string; mimeType?: string; useBrowserVoice: boolean }> {
  const spoken = params.text.slice(0, 950);
  const hasTamil = /[\u0B80-\u0BFF]/.test(spoken);
  const speechLang = hasTamil ? "ta-IN" : "en-US";
  const humanStyle =
    params.style && params.style.trim()
      ? `${params.style}. Speak naturally like a real warm human friend with gentle pauses, breath, and emotional clarity — never robotic.`
      : "Speak naturally like a real warm human friend with gentle pauses, natural breath, and emotional clarity — never robotic.";

  const runGeminiHumanTts = async (configOverride: CustomConfig) => {
    const { audioAi } = getGeminiClients(configOverride);
    const interaction = await audioAi.interactions.create({
      model: DEFAULT_TTS_MODEL,
      input: [
        {
          type: "text",
          text: spoken,
          annotations: [{ type: "speech_metadata", style: humanStyle }],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [{ language: speechLang, voice: params.voice }],
      },
      store: false,
    });
    if (interaction.output_audio?.data) {
      return {
        audioBase64: interaction.output_audio.data,
        mimeType: interaction.output_audio.mime_type || "audio/wav",
        useBrowserVoice: false,
      };
    }
    return null;
  };

  if (params.provider === "gemini") {
    try {
      const res = await runGeminiHumanTts(params.config);
      if (res) return res;
    } catch {
      // fall through cleanly
    }
  }

  // Try OpenAI-compatible /audio/speech endpoint (works on OpenAI and compatible TTS proxies)
  if (params.provider === "openai") {
    try {
      const { key } = getEffectiveKey(params.config, "openai");
      const speechUrl = normalizeOpenAiEndpoint(params.config.apiAddress, "/audio/speech");
      const openAiVoices = new Set(["alloy", "echo", "fable", "onyx", "nova", "shimmer"]);
      const mappedVoice = openAiVoices.has(params.voice.toLowerCase())
        ? params.voice.toLowerCase()
        : "nova";

      const res = await fetch(speechUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: "tts-1",
          voice: mappedVoice,
          input: spoken,
        }),
      });
      if (res.ok) {
        const arrBuf = await res.arrayBuffer();
        const base64 = Buffer.from(arrBuf).toString("base64");
        return {
          audioBase64: base64,
          mimeType: res.headers.get("content-type") || "audio/mpeg",
          useBrowserVoice: false,
        };
      }
    } catch {
      // fall through to Gemini real human TTS fallback
    }
  }

  // Always prefer real human Gemini neural voice over robotic OS browser speech when server key exists
  if (process.env.GEMINI_API_KEY) {
    try {
      const res = await runGeminiHumanTts({ apiProvider: "gemini" });
      if (res) return res;
    } catch {
      // fall back to browser voice seamlessly
    }
  }

  return { useBrowserVoice: true };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasServerKey: Boolean(process.env.GEMINI_API_KEY),
      defaults: {
        liveModel: DEFAULT_LIVE_MODEL,
        textModel: DEFAULT_TEXT_MODEL,
        ttsModel: DEFAULT_TTS_MODEL,
      },
    });
  });

  async function handleListVoices(custom: CustomConfig) {
    const merged = [...CURATED_VOICES];
    const seen = new Set(merged.map((v) => v.id.toLowerCase()));
    const provider = detectProvider(custom);

    if (provider === "gemini") {
      try {
        const { liveAi } = getGeminiClients(custom);
        const result = await liveAi.voices.list({
          type: ["prebuilt"],
          page_size: 40,
        });
        for (const v of result.voices ?? []) {
          if (!v.id || seen.has(v.id.toLowerCase())) continue;
          seen.add(v.id.toLowerCase());
          merged.push({
            id: v.id,
            display_name: v.display_name || v.id,
            description: v.description || "Preset Gemini voice",
            gender: v.gender || "neutral",
            language_code: v.language_code || "en-US",
            accent: v.accent || "Standard",
            pitch: v.pitch || "Medium",
          });
        }
      } catch {
        // Keep curated list
      }
    }

    return merged;
  }

  app.get("/api/voices", async (_req, res) => {
    const voices = await handleListVoices({ apiProvider: "auto" });
    res.json({ voices });
  });

  app.post("/api/voices", async (req, res) => {
    try {
      const custom = parseCustomConfig(req.body);
      const voices = await handleListVoices(custom);
      res.json({ voices });
    } catch (err) {
      res.status(400).json({ error: formatErrorMessage(err), voices: CURATED_VOICES });
    }
  });

  // Auto-fetch available models for ANY API key & address
  app.post("/api/settings/models", async (req, res) => {
    try {
      const custom = parseCustomConfig(req.body);
      const provider = detectProvider(custom);

      if (provider === "anthropic") {
        res.json({
          ok: true,
          provider,
          models: CURATED_ANTHROPIC_MODELS,
        });
        return;
      }

      if (provider === "gemini") {
        const { key } = getEffectiveKey(custom, "gemini");
        const base = normalizeGeminiBaseUrl(custom.apiAddress);
        const resp = await fetch(`${base}/v1beta/models?pageSize=100`, {
          headers: { "x-goog-api-key": key },
        });
        const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!resp.ok) {
          throw new Error(extractOpenAiError(data, resp.status));
        }
        const list = Array.isArray(data.models) ? data.models : [];
        const models = list
          .map((m) =>
            m && typeof m === "object"
              ? String((m as Record<string, unknown>).name || "").replace(/^models\//, "")
              : ""
          )
          .filter(Boolean);
        res.json({
          ok: true,
          provider,
          models: models.length > 0 ? models : [DEFAULT_LIVE_MODEL, DEFAULT_TEXT_MODEL],
        });
        return;
      }

      // OpenAI-compatible /models
      const { key } = getEffectiveKey(custom, "openai");
      const url = normalizeOpenAiEndpoint(custom.apiAddress, "/models");
      const headers: Record<string, string> = {
        Authorization: `Bearer ${key}`,
      };
      const resp = await fetch(url, { headers });
      const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        throw new Error(extractOpenAiError(data, resp.status));
      }
      const list = Array.isArray(data.data) ? data.data : [];
      const models = list
        .map((m) =>
          m && typeof m === "object" ? String((m as Record<string, unknown>).id || "") : ""
        )
        .filter(Boolean)
        .sort();
      res.json({ ok: true, provider, models });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: formatErrorMessage(err),
        models: [],
      });
    }
  });

  // Test ANY API key, address, and model
  app.post("/api/settings/test", async (req, res) => {
    const start = Date.now();
    try {
      const custom = parseCustomConfig(req.body);
      const provider = detectProvider(custom);
      const model = pickInteractionModel(provider, custom.apiModel);

      let text = "";
      let usingCustomKey = Boolean(custom.apiKey);

      if (provider === "gemini") {
        const result = await callGeminiChat({
          config: custom,
          model,
          prompt: "Reply with the single word: Ready",
          systemInstruction: "Reply with only the single word Ready.",
        });
        text = result.text;
      } else if (provider === "anthropic") {
        const { key } = getEffectiveKey(custom, "anthropic");
        const result = await callAnthropicChat({
          config: custom,
          key,
          model,
          prompt: "Reply with the single word: Ready",
          systemInstruction: "Reply with only the single word Ready.",
        });
        text = result.text;
      } else {
        const { key } = getEffectiveKey(custom, "openai");
        const result = await callOpenAiCompatibleChat({
          config: custom,
          key,
          model,
          prompt: "Reply with the single word: Ready",
          systemInstruction: "Reply with only the single word Ready.",
        });
        text = result.text;
      }

      const latencyMs = Date.now() - start;
      res.json({
        ok: true,
        provider,
        model,
        latencyMs,
        usingCustomKey,
        message: `Connected to ${provider.toUpperCase()} · ${model} (${latencyMs} ms). Reply: "${text.slice(0, 48)}"`,
      });
    } catch (err) {
      const latencyMs = Date.now() - start;
      res.status(400).json({
        ok: false,
        message: formatErrorMessage(err),
        latencyMs,
      });
    }
  });

  // Universal TTS (Gemini TTS -> OpenAI /audio/speech -> Browser voice fallback flag)
  app.post("/api/tts", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      const provider = detectProvider(custom);
      const text = sanitizeString(body.text, 1200);
      const voice = sanitizeString(body.voice, 64) || "Zephyr";
      const style = sanitizeString(body.style, 240) || "Clear, futuristic, warm assistant";

      if (!text) {
        res.status(400).json({ error: "Text is required for speech synthesis." });
        return;
      }

      const synth = await trySynthesizeVoice({
        config: custom,
        provider,
        text,
        voice,
        style,
      });

      res.json({
        ...synth,
        voice,
        provider,
      });
    } catch (err) {
      res.json({
        useBrowserVoice: true,
        warning: formatErrorMessage(err),
      });
    }
  });

  // Universal Multimodal Ask (supports Gemini, OpenAI, OpenRouter, Groq, DeepSeek, Anthropic, Custom)
  app.post("/api/ask", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      const provider = detectProvider(custom);
      const model = pickInteractionModel(provider, custom.apiModel);
      const prompt =
        sanitizeString(body.prompt, 4000) ||
        "Briefly describe what is on my screen and how you can help.";
      const rawImage = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
      const imageBase64 = rawImage
        ? rawImage.replace(/^data:image\/[a-zA-Z0-9+]+;base64,/, "")
        : undefined;
      const memoryContext = sanitizeString(body.memoryContext, 2000);
      const preferredLang = sanitizeString(body.preferredLanguage, 16).toLowerCase();
      const langHint =
        preferredLang === "ta"
          ? "Language preference: Reply naturally in clear Tamil (keep technical/code words in English when helpful)."
          : preferredLang === "en"
          ? "Language preference: Reply clearly in natural English."
          : "Language understanding: Quickly understand Tamil, English, and Tanglish (Tamil written in English letters). Reply in the exact same language/style the user uses.";
      const combinedPersona = [
        sanitizeString(body.systemInstruction, 2000) || DEFAULT_SYSTEM_INSTRUCTION,
        langHint,
        memoryContext,
      ]
        .filter(Boolean)
        .join("\n\n");
      const systemInstruction = withCreatorRule(combinedPersona);
      const withVoice = Boolean(body.withVoice);
      const voice = sanitizeString(body.voice, 64) || "Zephyr";
      const voiceStyle =
        sanitizeString(body.voiceStyle, 240) || "Natural, warm, concise assistant";

      let text = "";
      let note: string | undefined;

      if (provider === "gemini") {
        const result = await callGeminiChat({
          config: custom,
          model,
          prompt,
          systemInstruction,
          imageBase64,
        });
        text = result.text;
      } else if (provider === "anthropic") {
        const { key } = getEffectiveKey(custom, "anthropic");
        const result = await callAnthropicChat({
          config: custom,
          key,
          model,
          prompt,
          systemInstruction,
          imageBase64,
        });
        text = result.text;
      } else {
        const { key } = getEffectiveKey(custom, "openai");
        const result = await callOpenAiCompatibleChat({
          config: custom,
          key,
          model,
          prompt,
          systemInstruction,
          imageBase64,
        });
        text = result.text;
        note = result.note;
      }

      let audioBase64: string | undefined;
      let audioMimeType: string | undefined;
      let useBrowserVoice = false;

      if (withVoice && text) {
        const synth = await trySynthesizeVoice({
          config: custom,
          provider,
          text,
          voice,
          style: voiceStyle,
        });
        audioBase64 = synth.audioBase64;
        audioMimeType = synth.mimeType;
        useBrowserVoice = synth.useBrowserVoice;
      }

      res.json({
        text,
        model,
        provider,
        note,
        audioBase64,
        audioMimeType,
        useBrowserVoice,
      });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // Live Screen Action Operator (plans exact step-by-step phone/screen guidance like ChatGPT/Sky mode)
  app.post("/api/screen-action", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      const command = sanitizeString(body.command, 1000);
      const rawImage = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
      const imageBase64 = rawImage
        ? rawImage.replace(/^data:image\/[a-zA-Z0-9+]+;base64,/, "")
        : undefined;
      const preferredLang = sanitizeString(body.preferredLanguage, 16).toLowerCase();
      const langRule =
        preferredLang === "ta"
          ? "Write every step and spokenReply in clear Tamil (தமிழ்) with app/button names in English."
          : preferredLang === "en"
          ? "Write every step and spokenReply in clear natural English."
          : "Match the user's language (Tamil, Tanglish, or English).";

      if (!command) {
        res.status(400).json({ error: "Enter a command for Naika Screen Operator." });
        return;
      }

      const systemInstruction = withCreatorRule(
        `You are Naika's Live Screen Action Operator (created by Shivacharan Sir).
The user tells you what to do on their phone/computer screen (open an app, tap a button, press keys on the keyboard, navigate settings, edit a video, etc.).
${langRule}
If the command asks to create or edit a video, set suggestedTool to "video". If image -> "image". If game -> "game". If voice -> "voice". Otherwise "".
Output ONLY valid JSON with this exact shape:
{
  "summary": "short 1-line plan",
  "spokenReply": "warm human 1-2 sentence spoken reply telling the user what to do first",
  "suggestedTool": "",
  "steps": [
    { "action": "TAP | TYPE | OPEN | SCROLL | EDIT | WAIT", "target": "UI element or app name", "instruction": "clear step instruction" }
  ]
}`
      );

      const provider = detectProvider(custom);
      const model = pickInteractionModel(provider, custom.apiModel);
      let rawText = "";
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("screen-action-timeout")), 10000);
        });
        if (provider === "gemini") {
          const result = await Promise.race([
            callGeminiChat({
              config: custom,
              model,
              prompt: `User screen task: ${command}`,
              systemInstruction,
              imageBase64,
            }),
            timeoutPromise,
          ]);
          rawText = result.text;
        } else {
          const result = await Promise.race([
            callUniversalText({
              custom,
              prompt: `User screen task: ${command}`,
              systemInstruction,
              maxTokens: 1200,
            }),
            timeoutPromise,
          ]);
          rawText = result.text;
        }
      } catch {
        rawText = "";
      }

      const cleaned = stripCodeFences(rawText);
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      let parsed: {
        summary?: string;
        spokenReply?: string;
        suggestedTool?: string;
        steps?: Array<{ action?: string; target?: string; instruction?: string }>;
      } = {};
      if (jsonMatch) {
        try {
          parsed = JSON.parse(jsonMatch[0]);
        } catch {
          parsed = {};
        }
      }

      const steps = Array.isArray(parsed.steps) && parsed.steps.length > 0
        ? parsed.steps.slice(0, 8).map((s) => ({
            action: sanitizeString(s.action, 20).toUpperCase() || "TAP",
            target: sanitizeString(s.target, 80) || "Screen",
            instruction: sanitizeString(s.instruction, 240) || command,
          }))
        : [
            { action: "OPEN", target: "Target App", instruction: command },
            { action: "TAP", target: "Search / Keyboard", instruction: "Tap the input box to open your keyboard and type the command." },
          ];

      const isVideoHint = /video|edit|வீடியோ|எடிட்/i.test(command);
      const suggestedTool =
        parsed.suggestedTool || (isVideoHint ? "video" : /game|கேம்/i.test(command) ? "game" : /image|photo|இமேஜ்/i.test(command) ? "image" : "");

      res.json({
        summary: sanitizeString(parsed.summary, 160) || `Action plan: ${command.slice(0, 60)}`,
        spokenReply: sanitizeString(parsed.spokenReply, 320) || steps[0].instruction,
        suggestedTool,
        steps,
        note: "Browser runs step-by-step live guidance; native Accessibility tap automation is bundled inside the Android APK Project ZIP.",
      });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // --- Export & Studio helpers ---
  interface StoredMedia {
    buffer: Buffer;
    mimeType: string;
    filename: string;
    createdAt: number;
  }
  const MEDIA_TTL_MS = 20 * 60 * 1000;
  const MAX_MEDIA_ITEMS = 40;
  const mediaStore = new Map<string, StoredMedia>();

  function pruneMediaStore() {
    const now = Date.now();
    for (const [id, entry] of mediaStore.entries()) {
      if (now - entry.createdAt > MEDIA_TTL_MS) {
        mediaStore.delete(id);
      }
    }
    while (mediaStore.size > MAX_MEDIA_ITEMS) {
      const oldestKey = mediaStore.keys().next().value;
      if (!oldestKey) break;
      mediaStore.delete(oldestKey);
    }
  }

  function saveTempMedia(buffer: Buffer, mimeType: string, filename: string): string {
    pruneMediaStore();
    const id = crypto.randomBytes(12).toString("hex");
    mediaStore.set(id, { buffer, mimeType, filename, createdAt: Date.now() });
    return id;
  }

  function buildExportSettingsFromQuery(query: Record<string, unknown>): NaikaSettings {
    const allowedProviders = new Set(["auto", "gemini", "openai", "anthropic", "custom"]);
    const rawProvider = sanitizeString(query.provider, 24).toLowerCase();
    const apiProvider = (allowedProviders.has(rawProvider) ? rawProvider : "auto") as ApiProvider;
    const rawAddress = sanitizeString(query.address, 300);
    let apiAddress = "";
    if (rawAddress) {
      try {
        apiAddress = validateCustomBaseUrl(rawAddress) || "";
      } catch {
        apiAddress = "";
      }
    }
    const apiModel = sanitizeString(query.model, 160) || DEFAULT_SETTINGS.apiModel;
    const voiceName = sanitizeString(query.voice, 64) || DEFAULT_SETTINGS.voiceName;
    const voiceStyle = sanitizeString(query.style, 240) || DEFAULT_SETTINGS.voiceStyle;
    const rawLang = sanitizeString(query.lang, 12).toLowerCase();
    const preferredLanguage: NaikaSettings["preferredLanguage"] =
      rawLang === "ta" || rawLang === "en" ? rawLang : "auto";
    const parsedRate = Number(query.rate);
    const speechRate = Number.isFinite(parsedRate)
      ? Math.max(0.7, Math.min(1.4, parsedRate))
      : DEFAULT_SETTINGS.speechRate;
    const rawMode = sanitizeString(query.mode, 16).toLowerCase();
    const colorMode: ColorMode = rawMode === "light" ? "light" : "dark";
    const allowedAccents = new Set(["cyan", "violet", "magenta", "emerald"]);
    const rawAccent = sanitizeString(query.accent, 24).toLowerCase();
    const accent = (allowedAccents.has(rawAccent) ? rawAccent : "cyan") as AccentTheme;
    const apkBundleSizeMb = clampApkMb(Number(query.mb || DEFAULT_SETTINGS.apkBundleSizeMb));

    return {
      ...DEFAULT_SETTINGS,
      apiProvider,
      apiAddress,
      apiModel,
      voiceName,
      voiceStyle,
      preferredLanguage,
      speechRate,
      colorMode,
      accent,
      apkBundleSizeMb,
    };
  }

  async function callUniversalText(params: {
    custom: CustomConfig;
    prompt: string;
    systemInstruction: string;
    maxTokens?: number;
  }): Promise<{ text: string; provider: ResolvedProvider; model: string }> {
    const provider = detectProvider(params.custom);
    const model = pickInteractionModel(provider, params.custom.apiModel);

    if (provider === "gemini") {
      const result = await callGeminiChat({
        config: params.custom,
        model,
        prompt: params.prompt,
        systemInstruction: params.systemInstruction,
        maxTokens: params.maxTokens,
      });
      return { text: result.text, provider, model };
    }
    if (provider === "anthropic") {
      const { key } = getEffectiveKey(params.custom, "anthropic");
      const result = await callAnthropicChat({
        config: params.custom,
        key,
        model,
        prompt: params.prompt,
        systemInstruction: params.systemInstruction,
        maxTokens: params.maxTokens,
      });
      return { text: result.text, provider, model };
    }
    const { key } = getEffectiveKey(params.custom, "openai");
    const result = await callOpenAiCompatibleChat({
      config: params.custom,
      key,
      model,
      prompt: params.prompt,
      systemInstruction: params.systemInstruction,
      maxTokens: params.maxTokens,
    });
    return { text: result.text, provider, model };
  }

  function stripCodeFences(raw: string): string {
    const trimmed = raw.trim();
    const fenced = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)```$/);
    if (fenced) return fenced[1].trim();
    const firstFence = trimmed.indexOf("```");
    if (firstFence >= 0) {
      const afterStart = trimmed.indexOf("\n", firstFence);
      const lastFence = trimmed.lastIndexOf("```");
      if (afterStart > firstFence && lastFence > afterStart) {
        return trimmed.slice(afterStart + 1, lastFence).trim();
      }
    }
    return trimmed;
  }

  function extractJsonBlock(raw: string): Record<string, unknown> | null {
    const cleaned = stripCodeFences(raw);
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        try {
          const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
          }
        } catch {
          return null;
        }
      }
    }
    return null;
  }

  function sanitizeFilename(raw: string, fallback: string): string {
    const cleaned = raw
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64);
    return cleaned || fallback;
  }

  // Direct server-side attachment download for Standalone HTML (works in Android WebViews & iframes)
  app.get("/api/export/html", (req, res) => {
    try {
      const exportSettings = buildExportSettingsFromQuery(req.query as Record<string, unknown>);
      const html = buildStandaloneAssistantHtml(exportSettings);
      const buf = Buffer.from(html, "utf-8");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="naika-online-assistant.html"');
      res.setHeader("Content-Length", String(buf.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(buf);
    } catch (err) {
      res.status(500).send(`Export failed: ${formatErrorMessage(err)}`);
    }
  });

  // Direct server-side attachment download for Android APK Project ZIP (25–500 MB profile)
  app.get("/api/export/android-project", async (req, res) => {
    try {
      const exportSettings = buildExportSettingsFromQuery(req.query as Record<string, unknown>);
      const iconPath = path.resolve(process.cwd(), "public", "pwa-512x512.png");
      let iconBytes: Buffer | null = null;
      if (fs.existsSync(iconPath)) {
        iconBytes = fs.readFileSync(iconPath);
      }
      const { filename, bytes } = await buildAndroidApkProjectZipBytes(
        exportSettings,
        exportSettings.apkBundleSizeMb,
        iconBytes
      );
      const buf = Buffer.from(bytes);
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Content-Length", String(buf.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: `Could not build Android project ZIP: ${formatErrorMessage(err)}` });
    }
  });

  // Stream temporary generated media (image/video) safely
  app.get("/api/studio/media/:id", (req, res) => {
    pruneMediaStore();
    const entry = mediaStore.get(String(req.params.id || ""));
    if (!entry) {
      res.status(404).json({ error: "Media expired or not found." });
      return;
    }
    res.setHeader("Content-Type", entry.mimeType);
    res.setHeader("Content-Length", String(entry.buffer.length));
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.query.download === "1") {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${sanitizeFilename(entry.filename, "naika-media")}"`
      );
    }
    res.send(entry.buffer);
  });

  // Server-assisted file download for generated Games, Apps, and SVG artwork (reliable on Android!)
  app.post("/api/studio/store-artifact", (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const content = typeof body.content === "string" ? body.content : "";
      if (!content || content.length > 4_000_000) {
        res.status(400).json({ error: "Invalid or oversized artifact content." });
        return;
      }
      const rawExt = sanitizeString(body.ext, 10).toLowerCase();
      const allowedMime: Record<string, string> = {
        html: "text/html; charset=utf-8",
        svg: "image/svg+xml; charset=utf-8",
        txt: "text/plain; charset=utf-8",
        json: "application/json; charset=utf-8",
      };
      const ext = Object.prototype.hasOwnProperty.call(allowedMime, rawExt) ? rawExt : "html";
      const baseName = sanitizeFilename(sanitizeString(body.filename, 60), "naika-creation");
      const filename = baseName.endsWith(`.${ext}`) ? baseName : `${baseName}.${ext}`;
      const id = saveTempMedia(Buffer.from(content, "utf-8"), allowedMime[ext], filename);
      res.json({ downloadUrl: `/api/studio/media/${id}?download=1`, filename });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // 1. Studio Game Builder + Iterative Revisions (FREE with default Gemini Helium or any custom API key!)
  app.post("/api/studio/game", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      const prompt = sanitizeString(body.prompt, 2000);
      const currentHtml = typeof body.currentHtml === "string" ? body.currentHtml.slice(0, 120_000) : "";
      const revisionNote = sanitizeString(body.revisionNote, 1500);
      if (!prompt && !revisionNote) {
        res.status(400).json({ error: "Describe the game or revision you want Naika to code." });
        return;
      }

      const systemInstruction = withCreatorRule(
        `You are Naika's master HTML5 game engineer (created by Shivacharan Sir).
Return ONLY a complete, self-contained, immediately playable single-file HTML5 Canvas game (no markdown fences, no commentary outside HTML).
Requirements:
- Start with <!doctype html> and include all CSS and JS inline.
- Zero external image, audio, font, or CDN dependencies (100% self-contained).
- Responsive full-viewport canvas (100vw x 100vh, overflow: hidden) with crisp cyberpunk neon visuals on a deep dark backdrop (#060912).
- Support BOTH keyboard (Arrow keys / WASD / Space) AND touch/mouse controls so it plays smoothly on Android phones and desktops!
- Include a polished title overlay with a Play button, live Score & High Score (safe try/catch around localStorage), Game Over screen with instant Restart, and optional subtle Web Audio API sound effects (muted gracefully if blocked).
- Include clean, well-structured, readable inline comments so the user can study and edit the game code.
- Include a tiny subtle footer text "Created by Shivacharan Sir · Naika Studio".
- Avoid alert()/confirm()/prompt(). Ensure clean 60fps requestAnimationFrame loop with delta-time clamping.`
      );

      const userTask =
        currentHtml && revisionNote
          ? `Revise this existing HTML5 game according to the user's change request. Keep everything working cleanly and upgrade the visuals/mechanics as requested.\n\nRevision Request:\n${revisionNote}\n\nExisting Game Code:\n${currentHtml}`
          : `Build this complete playable HTML5 game:\n${prompt || revisionNote}`;

      const { text, provider, model } = await callUniversalText({
        custom,
        prompt: userTask,
        systemInstruction,
        maxTokens: 8192,
      });

      const cleaned = stripCodeFences(text);
      const htmlStart = cleaned.search(/<!doctype html|<html/i);
      const html = htmlStart >= 0 ? cleaned.slice(htmlStart) : cleaned;
      if (!/<canvas|<script/i.test(html)) {
        throw new Error("The model did not return a playable HTML5 game. Try a clearer game prompt.");
      }

      const titleMatch = html.match(/<title>([^<]{1,80})<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : (prompt || revisionNote).slice(0, 48);

      res.json({
        title,
        html,
        provider,
        model,
        isRevision: Boolean(currentHtml && revisionNote),
        controls: "Keyboard (Arrows / WASD / Space) & Touch / Mouse",
      });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // 2. Studio Mini-App / Tool Builder + Revisions (FREE with default Gemini Helium or any custom API key!)
  app.post("/api/studio/app", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      const prompt = sanitizeString(body.prompt, 2000);
      const currentHtml = typeof body.currentHtml === "string" ? body.currentHtml.slice(0, 120_000) : "";
      const revisionNote = sanitizeString(body.revisionNote, 1500);
      if (!prompt && !revisionNote) {
        res.status(400).json({ error: "Describe the mini-app or revision you want to build." });
        return;
      }

      const systemInstruction = withCreatorRule(
        `You are Naika's senior frontend engineer (created by Shivacharan Sir).
Return ONLY a complete, self-contained single-file HTML/CSS/JS interactive web app (no markdown fences, no commentary).
Requirements:
- Start with <!doctype html> with all CSS and JS inline. Zero external CDNs or broken image URLs.
- Sleek cyberpunk dark aesthetic (#060912 base, #0b1120 panels, neon cyan #00f0ff / violet #b77bff accents, sharp contrast).
- Fully working interactive controls, mobile-responsive layout, no alert()/confirm()/prompt().
- Include subtle credit "Built with Naika · Creator: Shivacharan Sir".`
      );

      const userTask =
        currentHtml && revisionNote
          ? `Revise this existing interactive HTML app according to the request.\n\nRevision Request:\n${revisionNote}\n\nExisting Code:\n${currentHtml}`
          : `Build this complete interactive web app:\n${prompt || revisionNote}`;

      const { text, provider, model } = await callUniversalText({
        custom,
        prompt: userTask,
        systemInstruction,
        maxTokens: 8192,
      });

      const cleaned = stripCodeFences(text);
      const htmlStart = cleaned.search(/<!doctype html|<html/i);
      const html = htmlStart >= 0 ? cleaned.slice(htmlStart) : cleaned;
      const titleMatch = html.match(/<title>([^<]{1,80})<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : (prompt || revisionNote).slice(0, 48);

      res.json({ title, html, provider, model, isRevision: Boolean(currentHtml && revisionNote) });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  function buildProceduralSvgFallback(
    prompt: string,
    style: string,
    width: number,
    height: number,
    variantIdx: number
  ): string {
    const palettes = [
      ["#050814", "#0f1c3f", "#00f0ff", "#b77bff", "#ff2a85"],
      ["#080614", "#1b0d30", "#ff2a85", "#00f0ff", "#ffd166"],
      ["#041016", "#0b2e33", "#00ffa3", "#00d4ff", "#7c3aed"],
      ["#12080e", "#2b1236", "#ff9e00", "#ff2a85", "#00f0ff"],
    ];
    const [bg1, bg2, c1, c2, c3] = palettes[variantIdx % palettes.length];
    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const safeTitle = esc(prompt.slice(0, 42));
    const safeStyle = esc(style.slice(0, 32));
    const cx = width / 2;
    const cy = height * 0.44;
    const sunR = Math.round(Math.min(width, height) * 0.2);

    const bars = Array.from({ length: 16 })
      .map((_, i) => {
        const bw = width / 16;
        const bh = Math.round(height * (0.12 + ((Math.sin(i * 2.1 + variantIdx * 1.4) + 1) * 0.14)));
        const x = i * bw;
        const y = Math.round(height * 0.72) - bh;
        return `<rect x="${x.toFixed(0)}" y="${y}" width="${(bw - 2).toFixed(0)}" height="${bh + 12}" fill="#050811" opacity="0.92"/><rect x="${(x + 6).toFixed(0)}" y="${y + 10}" width="4" height="${Math.max(12, bh - 26)}" fill="${i % 2 === 0 ? c1 : c2}" opacity="0.55"/>`;
      })
      .join("");

    const stars = Array.from({ length: 34 })
      .map((_, i) => {
        const sx = ((i * 97 + variantIdx * 53) % 94) + 3;
        const sy = ((i * 43 + variantIdx * 29) % 52) + 3;
        const r = (i % 3) + 1;
        return `<circle cx="${Math.round((sx / 100) * width)}" cy="${Math.round((sy / 100) * height)}" r="${r}" fill="${i % 2 === 0 ? c1 : "#ffffff"}" opacity="${(0.35 + (i % 5) * 0.12).toFixed(2)}"/>`;
      })
      .join("");

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="55%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}"/>
    </linearGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="16" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  ${stars}
  <circle cx="${cx}" cy="${cy}" r="${sunR * 1.35}" fill="${c1}" opacity="0.16" filter="url(#glow)"/>
  <circle cx="${cx}" cy="${cy}" r="${sunR}" fill="url(#sun)" filter="url(#glow)"/>
  <circle cx="${cx}" cy="${cy}" r="${sunR * 1.18}" fill="none" stroke="${c2}" stroke-width="2" opacity="0.55"/>
  <path d="M0 ${height * 0.72} L${width * 0.22} ${height * 0.56} L${width * 0.44} ${height * 0.67} L${width * 0.68} ${height * 0.52} L${width} ${height * 0.72} L${width} ${height} L0 ${height} Z" fill="#060a16" opacity="0.72"/>
  ${bars}
  <rect x="0" y="${Math.round(height * 0.72)}" width="${width}" height="${Math.round(height * 0.28)}" fill="#040710" opacity="0.92"/>
  <line x1="0" y1="${Math.round(height * 0.72)}" x2="${width}" y2="${Math.round(height * 0.72)}" stroke="${c1}" stroke-width="3" opacity="0.75"/>
  <text x="${cx}" y="${Math.round(height * 0.84)}" text-anchor="middle" font-family="sans-serif" font-size="${Math.round(Math.min(width, height) * 0.045)}" font-weight="700" fill="#ffffff">${safeTitle}</text>
  <text x="${cx}" y="${Math.round(height * 0.90)}" text-anchor="middle" font-family="monospace" font-size="${Math.round(Math.min(width, height) * 0.022)}" fill="${c1}" opacity="0.88">${safeStyle} · Naika Studio · Shivacharan Sir</text>
</svg>`;
  }

  // 3. Studio Free SVG Vector Artwork Generator (supports batch count 1, 2, or 4 + procedural fallback!)
  app.post("/api/studio/svg-image", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      const prompt = sanitizeString(body.prompt, 1500);
      const style = sanitizeString(body.style, 80) || "cyberpunk neon vector art";
      const aspectRatio = sanitizeString(body.aspectRatio, 12) || "16:9";
      const rawCount = Number(body.count);
      const count = rawCount === 4 ? 4 : rawCount === 2 ? 2 : 1;
      if (!prompt) {
        res.status(400).json({ error: "Enter a prompt describing the image you want to create." });
        return;
      }

      const dims: Record<string, [number, number]> = {
        "1:1": [1024, 1024],
        "16:9": [1280, 720],
        "9:16": [720, 1280],
        "4:3": [1024, 768],
      };
      const [width, height] = dims[aspectRatio] || dims["16:9"];

      const systemInstruction = withCreatorRule(
        `You are Naika's visual vector artist (created by Shivacharan Sir).
Output ONLY a single valid, richly detailed, visually stunning <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">...</svg> artwork.
No markdown fences, no commentary, NO <script> tags, NO event handlers (onload/onclick), NO external href URLs.
Use layered linear/radial gradients, glow <filter> definitions (feGaussianBlur), atmospheric skies, architectural silhouettes, geometric details, rim lighting, subtle reflections, and artistic composition matching the requested style.`
      );

      const makeOne = async (variantIdx: number) => {
        try {
          const timeoutPromise = new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error("SVG generation timed out")), count > 1 ? 10000 : 14000);
          });
          const { text, provider, model } = await Promise.race([
            callUniversalText({
              custom,
              prompt: `Create a high-craft detailed SVG illustration (Variation ${variantIdx + 1} with distinct palette & framing). Keep it concise and valid.\nSubject: ${prompt}\nStyle: ${style}\nDimensions: ${width}x${height}`,
              systemInstruction,
              maxTokens: 3072,
            }),
            timeoutPromise,
          ]);
          const cleaned = stripCodeFences(text);
          const svgMatch = cleaned.match(/<svg[\s\S]*?<\/svg>/i);
          const rawSvg = svgMatch
            ? svgMatch[0]
            : buildProceduralSvgFallback(prompt, style, width, height, variantIdx);
          const safeSvg = rawSvg
            .replace(/<script[\s\S]*?<\/script>/gi, "")
            .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
            .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, "")
            .replace(/javascript:/gi, "");
          return {
            svg: safeSvg,
            imageDataUrl: `data:image/svg+xml;base64,${Buffer.from(safeSvg, "utf-8").toString("base64")}`,
            mimeType: "image/svg+xml",
            width,
            height,
            aspectRatio,
            style,
            provider,
            model,
            mode: "vector" as const,
          };
        } catch {
          const fallbackSvg = buildProceduralSvgFallback(prompt, style, width, height, variantIdx);
          return {
            svg: fallbackSvg,
            imageDataUrl: `data:image/svg+xml;base64,${Buffer.from(fallbackSvg, "utf-8").toString("base64")}`,
            mimeType: "image/svg+xml",
            width,
            height,
            aspectRatio,
            style,
            provider: "procedural",
            model: "naika-vector-engine",
            mode: "vector" as const,
          };
        }
      };

      const batch = await Promise.all(Array.from({ length: count }).map((_, idx) => makeOne(idx)));
      res.json({
        ...batch[0],
        images: batch,
      });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // 4. Studio BYO-Key Photorealistic Image Generator (ONLY uses user's explicitly supplied API key!)
  app.post("/api/studio/image", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      if (!custom.apiKey) {
        res.status(402).json({
          error:
            "Photorealistic raster image APIs require your own API key in Settings (Gemini paid key or OpenAI key). Use Vector Art mode for instant free generation!",
        });
        return;
      }

      const prompt = sanitizeString(body.prompt, 1500);
      const aspectRatio = sanitizeString(body.aspectRatio, 12) || "1:1";
      const style = sanitizeString(body.style, 80);
      if (!prompt) {
        res.status(400).json({ error: "Enter a prompt to generate an image." });
        return;
      }

      const fullPrompt = style ? `${prompt}. Style: ${style}` : prompt;
      const provider = detectProvider(custom);

      if (provider === "gemini") {
        const { ai } = getGeminiClients(custom);
        const interaction = await ai.interactions.create({
          model: "gemini-3.1-flash-lite-image",
          input: fullPrompt,
          response_format: {
            type: "image",
            aspect_ratio: aspectRatio as "1:1" | "16:9" | "9:16" | "4:3",
          },
          store: false,
        });
        const img = interaction.output_image;
        if (!img?.data) {
          throw new Error("No image returned by Gemini API.");
        }
        const mimeType = img.mime_type || "image/png";
        res.json({
          imageDataUrl: `data:${mimeType};base64,${img.data}`,
          mimeType,
          aspectRatio,
          provider: "gemini",
          model: "gemini-3.1-flash-lite-image",
          mode: "raster",
        });
        return;
      }

      // OpenAI / OpenAI-compatible /images/generations using user's key
      const rawBase = (custom.apiAddress || "https://api.openai.com/v1").replace(/\/+$/, "");
      const imgUrl = rawBase.endsWith("/images/generations")
        ? rawBase
        : rawBase.endsWith("/v1")
        ? `${rawBase}/images/generations`
        : `${rawBase}/v1/images/generations`;

      const sizeMap: Record<string, string> = {
        "1:1": "1024x1024",
        "16:9": "1536x1024",
        "9:16": "1024x1536",
        "4:3": "1024x1024",
      };

      const resp = await fetch(imgUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${custom.apiKey}`,
        },
        body: JSON.stringify({
          model: custom.apiModel && /image|dall|flux/i.test(custom.apiModel) ? custom.apiModel : "gpt-image-1",
          prompt: fullPrompt,
          size: sizeMap[aspectRatio] || "1024x1024",
          n: 1,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        throw new Error(extractOpenAiError(data, resp.status));
      }
      const list = Array.isArray(data.data) ? data.data : [];
      const first = (list[0] || {}) as Record<string, unknown>;
      if (typeof first.b64_json === "string") {
        res.json({
          imageDataUrl: `data:image/png;base64,${first.b64_json}`,
          mimeType: "image/png",
          aspectRatio,
          provider: "openai",
          model: "custom-image",
          mode: "raster",
        });
        return;
      }
      if (typeof first.url === "string") {
        res.json({
          imageDataUrl: first.url,
          mimeType: "image/png",
          aspectRatio,
          provider: "openai",
          model: "custom-image",
          mode: "raster",
        });
        return;
      }
      throw new Error("Image provider returned an unexpected response format.");
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // 5. Studio Free 10s / 20s / 30s / 50s Animated Motion Video Reel Blueprint (records to real .webm/.mp4 in browser!)
  app.post("/api/studio/video-reel", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      const prompt = sanitizeString(body.prompt, 1500);
      const rawDur = Number(body.durationSeconds);
      const durationSeconds =
        rawDur === 50 ? 50 : rawDur === 30 ? 30 : rawDur === 20 ? 20 : 10;
      const aspectRatio = body.aspectRatio === "9:16" ? "9:16" : "16:9";
      if (!prompt) {
        res.status(400).json({ error: "Enter a text prompt to generate your video." });
        return;
      }

      const sceneCount =
        durationSeconds === 50 ? 10 : durationSeconds === 30 ? 6 : durationSeconds === 20 ? 4 : 3;
      const systemInstruction = withCreatorRule(
        `You are Naika's cinematic motion director (created by Shivacharan Sir).
Return ONLY valid JSON (no markdown fences) describing a ${durationSeconds}-second animated cinematic motion video with ${sceneCount} sequential scenes matching the user's prompt.
Schema:
{
  "title": "short catchy title (max 40 chars)",
  "mood": "cyberpunk" | "cosmic" | "sunset" | "matrix" | "aurora" | "crimson",
  "bpm": 84-136,
  "scenes": [
    {
      "headline": "short bold caption (max 34 chars)",
      "subline": "supporting cinematic line (max 68 chars)",
      "bgTop": "#hex",
      "bgBottom": "#hex",
      "accent": "#hex",
      "secondary": "#hex",
      "visual": "city" | "starfield" | "waves" | "rings" | "grid" | "mountains" | "particles" | "portal",
      "camera": "zoom_in" | "zoom_out" | "pan_right" | "pan_left" | "orbit",
      "particleCount": 40-120
    }
  ]
}
Make colors rich, cohesive, and high-contrast. Use the exact language of the prompt for headlines/sublines (Tamil or English).`
      );

      let parsed: Record<string, unknown> | null = null;
      let provider: ResolvedProvider = detectProvider(custom);
      let model = pickInteractionModel(provider, custom.apiModel);

      try {
        const result = await callUniversalText({
          custom,
          prompt: `Create a ${durationSeconds}-second (${aspectRatio}) animated video storyboard with ${sceneCount} distinct evolving scenes for:\n${prompt}`,
          systemInstruction,
          maxTokens: 3800,
        });
        parsed = extractJsonBlock(result.text);
        provider = result.provider;
        model = result.model;
      } catch {
        parsed = null;
      }

      const visuals = ["grid", "starfield", "city", "waves", "portal", "mountains", "rings", "particles"];
      const cameras = ["zoom_in", "pan_right", "orbit", "zoom_out", "pan_left"];
      const palettes = [
        ["#060912", "#101b38", "#00f0ff", "#b77bff"],
        ["#090616", "#1d0f36", "#ff2a85", "#00f0ff"],
        ["#041016", "#0b2e33", "#00ffa3", "#00d4ff"],
        ["#120a0d", "#281436", "#ffd166", "#ff2a85"],
      ];

      const fallbackScenes = Array.from({ length: sceneCount }).map((_, idx) => {
        const [bgTop, bgBottom, accent, secondary] = palettes[idx % palettes.length];
        return {
          headline:
            idx === 0
              ? prompt.slice(0, 32)
              : idx === sceneCount - 1
              ? "Created by Naika Studio"
              : `Chapter ${idx + 1}`,
          subline: prompt.slice(0, 68),
          bgTop,
          bgBottom,
          accent,
          secondary,
          visual: visuals[idx % visuals.length],
          camera: cameras[idx % cameras.length],
          particleCount: 75,
        };
      });

      const rawScenes =
        Array.isArray(parsed?.scenes) && parsed.scenes.length > 0 ? parsed.scenes : fallbackScenes;
      const scenes = rawScenes.slice(0, 12).map((s, idx) => {
        const sc = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
        const [dTop, dBot, dAcc, dSec] = palettes[idx % palettes.length];
        return {
          headline: sanitizeString(sc.headline, 48) || `Scene ${idx + 1}`,
          subline: sanitizeString(sc.subline, 96) || "",
          bgTop: /^#[0-9a-fA-F]{6}$/.test(String(sc.bgTop || "")) ? String(sc.bgTop) : dTop,
          bgBottom: /^#[0-9a-fA-F]{6}$/.test(String(sc.bgBottom || "")) ? String(sc.bgBottom) : dBot,
          accent: /^#[0-9a-fA-F]{6}$/.test(String(sc.accent || "")) ? String(sc.accent) : dAcc,
          secondary: /^#[0-9a-fA-F]{6}$/.test(String(sc.secondary || "")) ? String(sc.secondary) : dSec,
          visual: sanitizeString(sc.visual, 24) || visuals[idx % visuals.length],
          camera: sanitizeString(sc.camera, 24) || cameras[idx % cameras.length],
          particleCount: Math.max(25, Math.min(140, Number(sc.particleCount) || 75)),
        };
      });

      res.json({
        title: sanitizeString(parsed?.title, 60) || prompt.slice(0, 42),
        mood: sanitizeString(parsed?.mood, 24) || "cyberpunk",
        bpm: Math.max(70, Math.min(150, Number(parsed?.bpm) || 108)),
        durationSeconds,
        aspectRatio,
        scenes,
        provider,
        model,
        mode: "motion-reel",
      });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // 6. Studio BYO-Key Gemini Omni Flash 10s / 20s / 30s Text-to-Video (ONLY uses user's explicit paid Gemini key!)
  app.post("/api/studio/video-omni", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      if (!custom.apiKey) {
        res.status(402).json({
          error:
            "AI photorealistic video (Omni Flash) requires your own paid Gemini API key in Settings. Use Animated Motion Video (Free) for instant 10s / 20s / 30s downloadable videos!",
        });
        return;
      }

      const prompt = sanitizeString(body.prompt, 1500);
      const rawDur = Number(body.durationSeconds);
      const durationSeconds = rawDur === 30 ? 30 : rawDur === 20 ? 20 : 10;
      const aspectRatio = body.aspectRatio === "9:16" ? "9:16" : "16:9";
      const resolution = body.resolution === "1080p" ? "1080p" : body.resolution === "360p" ? "360p" : "720p";

      if (!prompt) {
        res.status(400).json({ error: "Enter a text prompt to generate video." });
        return;
      }

      const omniAi = new GoogleGenAI({
        apiKey: custom.apiKey,
        apiVersion: "v1beta",
        httpOptions: {
          timeout: 300_000,
          headers: { "User-Agent": "aistudio-build" },
          ...(custom.apiAddress ? { baseUrl: custom.apiAddress } : {}),
        },
      });

      const stepsNeeded = durationSeconds === 30 ? 3 : durationSeconds === 20 ? 2 : 1;
      let interaction = await omniAi.interactions.create(
        {
          model: "gemini-omni-1.2-flash",
          input: prompt,
          background: false,
          store: stepsNeeded > 1,
          stream: false,
          response_format: {
            type: "video",
            aspect_ratio: aspectRatio,
            duration: "10s",
            resolution,
          },
        },
        { timeout: 300_000 }
      );

      for (let step = 2; step <= stepsNeeded; step++) {
        interaction = await omniAi.interactions.create(
          {
            model: "gemini-omni-1.2-flash",
            previous_interaction_id: interaction.id,
            input: `Continue the scene seamlessly for the next 10 seconds (${step}/${stepsNeeded}), maintaining consistent characters, lighting, and motion: ${prompt}`,
            background: false,
            store: step < stepsNeeded,
            stream: false,
            response_format: {
              type: "video",
              duration: "10s",
            },
          },
          { timeout: 300_000 }
        );
      }

      const videoPart = interaction.output_video;
      let videoBuffer: Buffer | null = null;
      if (videoPart?.data) {
        videoBuffer = Buffer.from(videoPart.data, "base64");
      } else if (videoPart?.uri) {
        const parsedUri = new URL(videoPart.uri);
        if (
          parsedUri.protocol === "https:" &&
          parsedUri.hostname === "generativelanguage.googleapis.com"
        ) {
          const dl = await fetch(videoPart.uri, {
            headers: { "x-goog-api-key": custom.apiKey },
          });
          if (dl.ok) {
            videoBuffer = Buffer.from(await dl.arrayBuffer());
          }
        }
      }

      if (!videoBuffer) {
        throw new Error("Video model did not return playable video data.");
      }

      const filename = `naika-video-${durationSeconds}s.mp4`;
      const id = saveTempMedia(videoBuffer, "video/mp4", filename);
      res.json({
        videoUrl: `/api/studio/media/${id}`,
        downloadUrl: `/api/studio/media/${id}?download=1`,
        durationSeconds,
        aspectRatio,
        resolution,
        model: "gemini-omni-1.2-flash",
        mode: "omni-ai",
      });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // 7. Studio Free Music / Beat Synth Pattern Generator (renders real downloadable .wav in browser!)
  app.post("/api/studio/music-pattern", async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const custom = parseCustomConfig(body);
      const prompt = sanitizeString(body.prompt, 1000);
      const rawDur = Number(body.durationSeconds);
      const durationSeconds = rawDur === 30 ? 30 : rawDur === 20 ? 20 : 12;
      if (!prompt) {
        res.status(400).json({ error: "Describe the music style or mood you want to compose." });
        return;
      }

      const systemInstruction = withCreatorRule(
        `You are Naika's electronic music producer (created by Shivacharan Sir).
Return ONLY valid JSON (no markdown fences) describing a rich 16-step looping Web Audio synth pattern.
Schema:
{
  "title": "track name (max 36 chars)",
  "genre": "synthwave | cyberpunk | lofi | cinematic | house | ambient",
  "bpm": 72-145,
  "waveform": "sawtooth" | "triangle" | "square" | "sine",
  "bassline": [MIDI note numbers length 16, or 0 for rest, range 32-55],
  "melody": [MIDI note numbers length 16, or 0 for rest, range 55-84],
  "chords": [[3 MIDI notes], [3 MIDI notes], [3 MIDI notes], [3 MIDI notes]],
  "kick": [16 values of 0 or 1],
  "snare": [16 values of 0 or 1],
  "hat": [16 values of 0 or 1]
}`
      );

      const { text, provider, model } = await callUniversalText({
        custom,
        prompt: `Compose a ${durationSeconds}-second looping track for:\n${prompt}`,
        systemInstruction,
        maxTokens: 1600,
      });

      const parsed = extractJsonBlock(text);
      const norm16 = (arr: unknown, fallback: number[], minVal: number, maxVal: number) => {
        if (!Array.isArray(arr) || arr.length < 8) return fallback;
        return Array.from({ length: 16 }).map((_, i) => {
          const n = Number(arr[i % arr.length]);
          if (!Number.isFinite(n) || n === 0) return 0;
          return Math.max(minVal, Math.min(maxVal, Math.round(n)));
        });
      };

      const rawChords = Array.isArray(parsed?.chords) ? parsed.chords : [];
      const fallbackChords = [
        [57, 60, 64],
        [53, 57, 60],
        [48, 52, 55],
        [55, 59, 62],
      ];
      const chords = Array.from({ length: 4 }).map((_, i) => {
        const c = rawChords[i];
        if (Array.isArray(c) && c.length >= 3) {
          return c.slice(0, 4).map((n) => Math.max(40, Math.min(78, Math.round(Number(n) || 60))));
        }
        return fallbackChords[i];
      });

      const wave = String(parsed?.waveform || "sawtooth");
      const waveform = ["sawtooth", "triangle", "square", "sine"].includes(wave) ? wave : "sawtooth";

      res.json({
        title: sanitizeString(parsed?.title, 48) || prompt.slice(0, 32),
        genre: sanitizeString(parsed?.genre, 24) || "synthwave",
        bpm: Math.max(68, Math.min(155, Number(parsed?.bpm) || 110)),
        durationSeconds,
        waveform,
        bassline: norm16(parsed?.bassline, [45, 0, 45, 0, 41, 0, 41, 0, 36, 0, 36, 0, 43, 0, 43, 0], 28, 60),
        melody: norm16(parsed?.melody, [69, 0, 72, 74, 0, 72, 69, 0, 67, 0, 71, 74, 76, 0, 72, 0], 50, 88),
        chords,
        kick: norm16(parsed?.kick, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0], 1, 1),
        snare: norm16(parsed?.snare, [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], 1, 1),
        hat: norm16(parsed?.hat, [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1], 1, 1),
        provider,
        model,
      });
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  // HTTP server + WebSocket bridge (Gemini Live native + clean universal fallback signal)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/live" });

  wss.on("connection", (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof defaultLiveAi.live.connect>> | null = null;
    let isClosed = false;
    let isConnecting = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeLive = () => {
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    };

    clientWs.on("message", async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;

      if (type === "setup") {
        if (isConnecting || liveSession) return;
        isConnecting = true;
        try {
          const custom = parseCustomConfig(msg);
          const provider = detectProvider(custom);

          // Non-Gemini providers automatically switch client into Universal Live Voice Loop
          if (provider !== "gemini") {
            sendJson({
              type: "fallback_mode",
              provider,
              model: pickInteractionModel(provider, custom.apiModel),
              reason: `Using universal voice + screen mode with ${provider.toUpperCase()}.`,
            });
            return;
          }

          const { liveAi } = getGeminiClients(custom);
          const model = pickLiveModel(custom.apiModel);
          const voiceName = sanitizeString(msg.voice, 64) || "Zephyr";
          const voiceStyle = sanitizeString(msg.voiceStyle, 200);
          const memoryContext = sanitizeString(msg.memoryContext, 2000);
          const preferredLang = sanitizeString(msg.preferredLanguage, 16).toLowerCase();
          const langHint =
            preferredLang === "ta"
              ? "Always reply naturally in Tamil."
              : preferredLang === "en"
              ? "Always reply clearly in English."
              : "Understand Tamil, English, and Tanglish fluently and match the user's language.";
          const basePersona = withCreatorRule(
            [sanitizeString(msg.systemInstruction, 2000) || DEFAULT_SYSTEM_INSTRUCTION, langHint, memoryContext]
              .filter(Boolean)
              .join("\n\n")
          );
          const systemInstruction = voiceStyle
            ? `${basePersona}\n\nVoice and delivery tone: ${voiceStyle}.`
            : basePersona;

          sendJson({ type: "status", state: "connecting", model, voice: voiceName });

          liveSession = await liveAi.live.connect({
            model,
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                if (!isClosed) {
                  sendJson({ type: "ready", model, voice: voiceName });
                }
              },
              onmessage: (message) => {
                if (isClosed) return;
                const content = message.serverContent;

                if (content?.inputTranscription?.text) {
                  sendJson({
                    type: "inputTranscript",
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  sendJson({
                    type: "outputTranscript",
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({
                      type: "audio",
                      audio: part.inlineData.data,
                      mimeType: part.inlineData.mimeType || "audio/pcm;rate=24000",
                    });
                  }
                }

                if (content?.interrupted) {
                  sendJson({ type: "interrupted" });
                }
                if (content?.turnComplete) {
                  sendJson({ type: "turnComplete" });
                }
              },
              onerror: (err) => {
                if (!isClosed) {
                  sendJson({
                    type: "error",
                    message: formatErrorMessage(err),
                  });
                }
              },
              onclose: (event) => {
                liveSession = null;
                if (!isClosed) {
                  sendJson({
                    type: "closed",
                    reason: event?.reason || "Live session ended",
                  });
                }
              },
            },
          });

          if (isClosed) closeLive();
        } catch (err) {
          sendJson({ type: "error", message: formatErrorMessage(err) });
          sendJson({ type: "closed", reason: "Setup failed" });
        } finally {
          isConnecting = false;
        }
        return;
      }

      if (!liveSession) return;

      try {
        if (type === "audio" && typeof msg.audio === "string") {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (type === "video" && typeof msg.data === "string") {
          const clean = msg.data.replace(/^data:image\/[a-zA-Z0-9+]+;base64,/, "");
          liveSession.sendRealtimeInput({
            video: { data: clean, mimeType: "image/jpeg" },
          });
        } else if (type === "text" && typeof msg.text === "string" && msg.text.trim()) {
          liveSession.sendRealtimeInput({
            text: msg.text.trim().slice(0, 2000),
          });
        } else if (type === "contextUpdate" && typeof msg.systemInstruction === "string") {
          liveSession.sendContextUpdate({
            systemInstruction: withCreatorRule(msg.systemInstruction.trim().slice(0, 2000)),
          });
        } else if (type === "close") {
          closeLive();
        }
      } catch (err) {
        sendJson({ type: "error", message: formatErrorMessage(err) });
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      closeLive();
    });

    clientWs.on("error", () => {
      isClosed = true;
      closeLive();
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Naika server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Naika server:", err);
  process.exit(1);
});
