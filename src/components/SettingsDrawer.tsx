import { useEffect, useState } from "react";
import {
  Brain,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  describeApkBundleSize,
  getServerAndroidZipDownloadUrl,
  getServerHtmlDownloadUrl,
} from "../lib/apkProjectExporter";
import { usePWAInstall } from "../hooks/usePWAInstall";
import {
  PROVIDER_PRESETS,
  VOICE_STYLE_PRESETS,
  type AccentTheme,
  type ApiProvider,
  type NaikaSettings,
  type ProviderPreset,
  type VoiceOption,
} from "../types/naika";
import { hasStoredApiKey } from "../lib/secureVault";
import type { MemoryItem } from "../lib/memoryVault";

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  settings: NaikaSettings;
  savedApiKey: string;
  savedExtraApiKey?: string;
  voices: VoiceOption[];
  hasServerKey: boolean;
  onSave: (next: NaikaSettings, newApiKey: string, newExtraApiKey?: string) => Promise<void>;
  onClearApiKey: () => void;
  onClearExtraApiKey?: () => void;
  onTestConnection: (
    apiProvider: ApiProvider,
    apiKey: string,
    apiAddress: string,
    apiModel: string
  ) => Promise<{
    ok: boolean;
    message: string;
  }>;
  onFetchModels: (
    apiProvider: ApiProvider,
    apiKey: string,
    apiAddress: string
  ) => Promise<{
    ok: boolean;
    provider?: string;
    models: string[];
    error?: string;
  }>;
  onPreviewVoice: (voiceName: string, style: string) => Promise<void>;
  isPreviewingVoice: boolean;
  onDownloadHtml: (settings: NaikaSettings) => void;
  memories?: MemoryItem[];
  onAddMemory?: (text: string) => void;
  onRemoveMemory?: (id: string) => void;
  onClearMemories?: () => void;
}

const ACCENTS: Array<{ id: AccentTheme; label: string; swatch: string }> = [
  { id: "cyan", label: "Cyber Cyan", swatch: "#00f0ff" },
  { id: "violet", label: "Neon Violet", swatch: "#b77bff" },
  { id: "magenta", label: "Pulse Magenta", swatch: "#ff2a85" },
  { id: "emerald", label: "Matrix Mint", swatch: "#00ffa3" },
];

export function SettingsDrawer({
  isOpen,
  onClose,
  settings,
  savedApiKey,
  savedExtraApiKey = "",
  voices,
  hasServerKey,
  onSave,
  onClearApiKey,
  onClearExtraApiKey,
  onTestConnection,
  onFetchModels,
  onPreviewVoice,
  isPreviewingVoice,
  onDownloadHtml,
  memories = [],
  onAddMemory,
  onRemoveMemory,
  onClearMemories,
}: SettingsDrawerProps) {
  const [draft, setDraft] = useState<NaikaSettings>(settings);
  const [apiKeyInput, setApiKeyInput] = useState(savedApiKey);
  const [extraApiKeyInput, setExtraApiKeyInput] = useState(savedExtraApiKey);
  const [showExtraKey, setShowExtraKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [modelsNote, setModelsNote] = useState<string | null>(null);
  const [apkNote, setApkNote] = useState<string | null>(null);
  const [memoryDraft, setMemoryDraft] = useState("");
  const { isInstallable, isInstalled, isIOS, install: triggerPwaInstall } = usePWAInstall();
  const [selectedPresetId, setSelectedPresetId] = useState<string>(settings.apiProvider || "auto");
  const [testState, setTestState] = useState<{
    running: boolean;
    ok?: boolean;
    message?: string;
  }>({ running: false });
  const [keyMeta, setKeyMeta] = useState(() => hasStoredApiKey());

  useEffect(() => {
    if (isOpen) {
      setDraft(settings);
      setApiKeyInput(savedApiKey);
      setExtraApiKeyInput(savedExtraApiKey);
      setKeyMeta(hasStoredApiKey());
      setSaveMessage(null);
      setTestState({ running: false });
      setModelsNote(null);
      const matchingPreset = PROVIDER_PRESETS.find(
        (p) =>
          p.provider === settings.apiProvider &&
          (p.apiAddress === settings.apiAddress || !p.apiAddress)
      );
      setSelectedPresetId(matchingPreset?.id || settings.apiProvider || "auto");
    }
  }, [isOpen, settings, savedApiKey, savedExtraApiKey]);

  if (!isOpen) return null;

  const activePreset: ProviderPreset =
    PROVIDER_PRESETS.find((p) => p.id === selectedPresetId) || PROVIDER_PRESETS[0];

  const handleSelectPreset = (presetId: string) => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setFetchedModels([]);
    setModelsNote(null);
    setTestState({ running: false });
    setDraft((prev) => ({
      ...prev,
      apiProvider: preset.provider,
      apiAddress: preset.apiAddress,
      apiModel: preset.defaultModel || prev.apiModel,
    }));
  };

  const handleFetchModels = async () => {
    setIsFetchingModels(true);
    setModelsNote(null);
    try {
      const res = await onFetchModels(draft.apiProvider, apiKeyInput, draft.apiAddress);
      if (res.ok && res.models.length > 0) {
        setFetchedModels(res.models);
        setModelsNote(
          `Loaded ${res.models.length} models from ${(res.provider || draft.apiProvider).toUpperCase()}.`
        );
      } else {
        setModelsNote(res.error || "No models returned by this endpoint.");
      }
    } finally {
      setIsFetchingModels(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveMessage(null);
    try {
      await onSave(draft, apiKeyInput, extraApiKeyInput);
      setKeyMeta(hasStoredApiKey());
      setSaveMessage("Settings saved persistently with encrypted API key storage.");
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearKey = () => {
    onClearApiKey();
    setApiKeyInput("");
    setKeyMeta({ stored: false });
    setSaveMessage("Saved custom API key cleared.");
  };

  const handleTest = async () => {
    setTestState({ running: true });
    const result = await onTestConnection(
      draft.apiProvider,
      apiKeyInput,
      draft.apiAddress,
      draft.apiModel
    );
    setTestState({ running: false, ok: result.ok, message: result.message });
  };

  const displayedModels =
    fetchedModels.length > 0 ? fetchedModels.slice(0, 60) : activePreset.models;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Naika settings"
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside className="w-full max-w-lg h-full bg-white dark:bg-[#090e1a] border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
        {/* Drawer header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Naika Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All API providers, keys, addresses, models, voices & HTML export
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
          {/* Universal API Vault Section */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <KeyRound className="w-4 h-4 naika-accent-text" />
                Universal API Vault
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono-tab text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                AES-GCM Vault
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Keep <strong>Gemini</strong> ready AND optionally add an <strong>Extra Custom Model</strong> (OpenAI, OpenRouter, Groq, DeepSeek, Anthropic, or any HTTPS API). Switch anytime below.
            </p>

            {/* Active Model Slot Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70">
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, activeModelSlot: "primary" }))}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer truncate ${
                  draft.activeModelSlot === "primary"
                    ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm naika-neon-border"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Primary (Gemini)
              </button>
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, activeModelSlot: "extra" }))}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer truncate ${
                  draft.activeModelSlot === "extra"
                    ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm naika-neon-border"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Extra ({draft.extraModel.label || "Model 2"})
              </button>
            </div>

            {/* Provider Selector */}
            <div className="space-y-1.5">
              <label
                htmlFor="naika-api-provider"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                API Provider
              </label>
              <select
                id="naika-api-provider"
                value={selectedPresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                {PROVIDER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {activePreset.hint}
              </p>
            </div>

            {/* API Key */}
            <div className="space-y-1.5">
              <label
                htmlFor="naika-api-key"
                className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <span>API Key (Any Provider)</span>
                <span className="font-mono-tab text-[11px] text-slate-500 dark:text-slate-400">
                  {keyMeta.stored
                    ? "Encrypted key saved"
                    : hasServerKey && draft.apiProvider !== "openai" && draft.apiProvider !== "anthropic"
                    ? "Default Gemini key ready"
                    : "Not saved"}
                </span>
              </label>
              <div className="relative flex items-center">
                <input
                  id="naika-api-key"
                  type={showKey ? "text" : "password"}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="AIza... / sk-... / sk-or-... / gsk_... / sk-ant-..."
                  autoComplete="off"
                  className="w-full pr-20 pl-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono-tab placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-cyan-500"
                />
                <div className="absolute right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    aria-label={showKey ? "Hide API key" : "Show API key"}
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  {keyMeta.stored && (
                    <button
                      type="button"
                      onClick={handleClearKey}
                      className="p-1.5 rounded text-rose-500 hover:text-rose-400 cursor-pointer"
                      aria-label="Clear saved API key"
                      title="Clear saved API key"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* API Address */}
            <div className="space-y-1.5">
              <label
                htmlFor="naika-api-address"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                API Address (Base URL or Full Endpoint)
              </label>
              <input
                id="naika-api-address"
                type="url"
                value={draft.apiAddress}
                onChange={(e) => setDraft((prev) => ({ ...prev, apiAddress: e.target.value }))}
                placeholder="https://api.openai.com/v1 or any HTTPS endpoint"
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono-tab placeholder:text-slate-400 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {/* API Model + Live Fetch */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="naika-api-model"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  API Model
                </label>
                <button
                  type="button"
                  onClick={() => void handleFetchModels()}
                  disabled={isFetchingModels}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold naika-accent-text hover:opacity-80 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${isFetchingModels ? "animate-spin" : ""}`} />
                  {isFetchingModels ? "Fetching..." : "Fetch Models"}
                </button>
              </div>
              <input
                id="naika-api-model"
                type="text"
                value={draft.apiModel}
                onChange={(e) => setDraft((prev) => ({ ...prev, apiModel: e.target.value }))}
                placeholder="Enter any model ID (e.g. gpt-4o-mini, gemini-2.5-flash)"
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono-tab placeholder:text-slate-400 focus:outline-none focus:border-cyan-500"
              />

              {modelsNote && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{modelsNote}</p>
              )}

              {displayedModels.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 max-h-32 overflow-y-auto">
                  {displayedModels.map((modelId) => (
                    <button
                      key={modelId}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, apiModel: modelId }))}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono-tab border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        draft.apiModel === modelId
                          ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                          : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400"
                      }`}
                    >
                      {modelId}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleTest}
                disabled={testState.running}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-cyan-500 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {testState.running ? "Testing..." : "Test Connection"}
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSaving ? "Saving..." : "Save Settings"}
              </button>
            </div>

            {testState.message && (
              <p
                className={`text-xs leading-relaxed ${
                  testState.ok
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-700 dark:text-rose-400"
                }`}
              >
                {testState.message}
              </p>
            )}
            {saveMessage && (
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {saveMessage}
              </p>
            )}

            {/* Extra / Secondary Model Slot */}
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  + Extra Model Slot (Use With Gemini)
                </h4>
                <span className="text-[11px] font-mono-tab naika-accent-text">
                  {draft.activeModelSlot === "extra" ? "ACTIVE" : "STANDBY"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={draft.extraModel.label}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      extraModel: { ...prev.extraModel, label: e.target.value },
                    }))
                  }
                  placeholder="Label (e.g. GPT-4o / DeepSeek)"
                  className="px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                />
                <select
                  value={draft.extraModel.apiProvider}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      extraModel: {
                        ...prev.extraModel,
                        apiProvider: e.target.value as ApiProvider,
                      },
                    }))
                  }
                  className="px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  <option value="openai">OpenAI / Compatible</option>
                  <option value="gemini">Gemini (2nd Key)</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="custom">Custom HTTPS API</option>
                </select>
              </div>

              <input
                type="url"
                value={draft.extraModel.apiAddress}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    extraModel: { ...prev.extraModel, apiAddress: e.target.value },
                  }))
                }
                placeholder="Extra API Address (e.g. https://openrouter.ai/api/v1)"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono-tab bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              />

              <input
                type="text"
                value={draft.extraModel.apiModel}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    extraModel: { ...prev.extraModel, apiModel: e.target.value },
                  }))
                }
                placeholder="Extra Model ID (e.g. gpt-4o, llama-3.3-70b-versatile)"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono-tab bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              />

              <div className="relative flex items-center">
                <input
                  type={showExtraKey ? "text" : "password"}
                  value={extraApiKeyInput}
                  onChange={(e) => setExtraApiKeyInput(e.target.value)}
                  placeholder="Extra Model API Key (encrypted separately)"
                  autoComplete="off"
                  className="w-full pr-20 pl-3 py-2 rounded-lg text-xs font-mono-tab bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:font-sans focus:outline-none focus:border-cyan-500"
                />
                <div className="absolute right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowExtraKey((s) => !s)}
                    className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    aria-label={showExtraKey ? "Hide extra key" : "Show extra key"}
                  >
                    {showExtraKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  {extraApiKeyInput && onClearExtraApiKey && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearExtraApiKey();
                        setExtraApiKeyInput("");
                      }}
                      className="p-1 text-rose-500 hover:text-rose-400 cursor-pointer"
                      aria-label="Clear extra API key"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Voice Options */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Customizable Voice Options
              </h3>
              <button
                type="button"
                onClick={() => void onPreviewVoice(draft.voiceName, draft.voiceStyle)}
                disabled={isPreviewingVoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-cyan-500 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {isPreviewingVoice ? "Generating..." : "Test Voice"}
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="naika-voice-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Voice Profile
              </label>
              <select
                id="naika-voice-select"
                value={draft.voiceName}
                onChange={(e) => setDraft((prev) => ({ ...prev, voiceName: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.display_name} — {v.gender} · {v.pitch}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Speaking Style
              </span>
              <div className="flex flex-wrap gap-1.5">
                {VOICE_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, voiceStyle: preset.style }))}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      draft.voiceStyle === preset.style
                        ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                        : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={draft.voiceStyle}
                onChange={(e) => setDraft((prev) => ({ ...prev, voiceStyle: e.target.value }))}
                placeholder="Describe Naika's speaking tone..."
                className="w-full px-3.5 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="naika-volume"
                  className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <span>Output Volume</span>
                  <span className="font-mono-tab">{Math.round(draft.outputVolume * 100)}%</span>
                </label>
                <input
                  id="naika-volume"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={draft.outputVolume}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, outputVolume: Number(e.target.value) }))
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Screen Frame Rate
                </span>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70">
                  {[0.5, 1].map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, screenFps: fps }))}
                      className={`py-1 rounded-md text-xs font-mono-tab font-medium transition-colors cursor-pointer ${
                        draft.screenFps === fps
                          ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {fps} FPS
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Preferred Language & Voice Speed */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Preferred Language
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70">
                  {(
                    [
                      { id: "auto", label: "Auto" },
                      { id: "ta", label: "தமிழ்" },
                      { id: "en", label: "EN" },
                    ] as const
                  ).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, preferredLanguage: lang.id }))
                      }
                      className={`py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        draft.preferredLanguage === lang.id
                          ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="naika-speech-rate"
                  className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <span>Voice Speed</span>
                  <span className="font-mono-tab">{draft.speechRate.toFixed(2)}x</span>
                </label>
                <input
                  id="naika-speech-rate"
                  type="range"
                  min={0.7}
                  max={1.4}
                  step={0.05}
                  value={draft.speechRate}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, speechRate: Number(e.target.value) }))
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Speak text/snapshot replies aloud automatically
              </span>
              <input
                type="checkbox"
                checked={draft.autoSpeakReplies}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, autoSpeakReplies: e.target.checked }))
                }
                className="w-4 h-4 accent-cyan-400 rounded cursor-pointer"
              />
            </label>

            <div className="space-y-1.5">
              <label
                htmlFor="naika-persona"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Assistant Persona Instructions
              </label>
              <textarea
                id="naika-persona"
                rows={3}
                value={draft.systemInstruction}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, systemInstruction: e.target.value }))
                }
                className="w-full px-3.5 py-2.5 rounded-lg text-xs leading-relaxed bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </section>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Persistent Memory Vault */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Brain className="w-4 h-4 naika-accent-text" />
                Persistent Memory Vault ({memories.length})
              </h3>
              {memories.length > 0 && onClearMemories && (
                <button
                  type="button"
                  onClick={onClearMemories}
                  className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Save facts, preferences, or notes in Tamil or English so Naika understands you faster across every session. Saying &quot;remember that...&quot; or &quot;ஞாபகம் வச்சுக்கோ...&quot; auto-saves here.
            </p>

            {onAddMemory && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={memoryDraft}
                  onChange={(e) => setMemoryDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && memoryDraft.trim()) {
                      e.preventDefault();
                      onAddMemory(memoryDraft.trim());
                      setMemoryDraft("");
                    }
                  }}
                  placeholder="Add a memory (e.g. Call me boss, speak Tanglish)..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  disabled={!memoryDraft.trim()}
                  onClick={() => {
                    if (!memoryDraft.trim()) return;
                    onAddMemory(memoryDraft.trim());
                    setMemoryDraft("");
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            )}

            {memories.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 py-2">
                No saved memories yet.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {memories.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1527]/70 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-slate-900 dark:text-slate-100 break-words leading-snug">
                        {item.text}
                      </p>
                      <span className="text-[10px] font-mono-tab text-slate-500 dark:text-slate-400">
                        {item.createdAt}
                      </span>
                    </div>
                    {onRemoveMemory && (
                      <button
                        type="button"
                        onClick={() => onRemoveMemory(item.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                        aria-label="Delete memory"
                        title="Delete memory"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Appearance & Theme */}
          <section className="space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Appearance & Neon Accent
            </h3>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, colorMode: "dark" }))}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  draft.colorMode === "dark"
                    ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                <Moon className="w-4 h-4" />
                Dark Mode
              </button>
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, colorMode: "light" }))}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  draft.colorMode === "light"
                    ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                <Sun className="w-4 h-4" />
                Light Mode
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {ACCENTS.map((accent) => (
                <button
                  key={accent.id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, accent: accent.id }))}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    draft.accent === accent.id
                      ? "border-slate-900 dark:border-white text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800/80"
                      : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: accent.swatch }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{accent.label}</span>
                </button>
              ))}
            </div>
          </section>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Android APK Download Box (25–300 MB) */}
          <section className="space-y-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1527]/70">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Smartphone className="w-4 h-4 naika-accent-text" />
                APK Download & Android Install
              </h3>
              <span className="font-mono-tab text-xs font-semibold naika-accent-text">
                {draft.apkBundleSizeMb} MB
              </span>
            </div>

            {(() => {
              const profile = describeApkBundleSize(draft.apkBundleSizeMb);
              return (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                      <span>Target APK Bundle Size (25–500 MB)</span>
                      <span className="font-semibold">{profile.label}</span>
                    </div>
                    <input
                      id="naika-apk-size"
                      type="range"
                      min={25}
                      max={500}
                      step={5}
                      value={draft.apkBundleSizeMb}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          apkBundleSizeMb: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] font-mono-tab text-slate-500 dark:text-slate-400">
                      <span>25 MB</span>
                      <span>250 MB</span>
                      <span>500 MB</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[50, 150, 250, 350, 500].map((mb) => (
                      <button
                        key={mb}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, apkBundleSizeMb: mb }))
                        }
                        className={`px-2.5 py-1 rounded-md text-[11px] font-mono-tab font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          draft.apkBundleSizeMb === mb
                            ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                            : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400"
                        }`}
                      >
                        {mb} MB
                      </button>
                    ))}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {profile.description} ABIs: <span className="font-mono-tab">{profile.abiSplits}</span>.
                  </p>
                </div>
              );
            })()}

            <div className="space-y-2 pt-1">
              {!isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={() => void triggerPwaInstall()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  Install Naika App Directly (Android / Desktop)
                </button>
              )}

              {(() => {
                const origin = typeof window !== "undefined" ? window.location.origin : "";
                const publicUrl = origin.includes("ais-dev-")
                  ? origin.replace("ais-dev-", "ais-pre-")
                  : origin;
                const builderHref = publicUrl
                  ? `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(publicUrl)}`
                  : "https://www.pwabuilder.com/";
                return (
                  <a
                    href={builderHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 transition-opacity"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Generate Real Signed .APK (PWABuilder)
                  </a>
                );
              })()}

              <a
                href={getServerAndroidZipDownloadUrl(draft, draft.apkBundleSizeMb)}
                download={`naika-android-apk-project-${draft.apkBundleSizeMb}mb.zip`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  setApkNote(
                    `Direct download started for naika-android-apk-project-${draft.apkBundleSizeMb}mb.zip. Open in Android Studio or run the included GitHub Actions workflow to build the signed installable .apk.`
                  )
                }
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white hover:border-cyan-500 transition-colors"
              >
                <Download className="w-4 h-4" />
                Download Android Source Project ({draft.apkBundleSizeMb} MB Profile)
              </a>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {isInstalled
                ? "Naika is already installed as a standalone app on this device."
                : isIOS
                ? "On iPhone/iPad: tap Share in Safari, then choose Add to Home Screen."
                : "Compiling a signed native .apk binary requires Android Studio or GitHub Actions (both configured inside the ZIP). For instant on-phone install without sideloading, use Install App or browser menu → Add to Home Screen."}
            </p>

            {apkNote && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
                {apkNote}
              </p>
            )}
          </section>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* HTML Download */}
          <section className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Standalone HTML Export
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Download Naika as a single self-contained HTML file supporting Gemini, OpenAI, OpenRouter, Groq, DeepSeek, Anthropic, or custom OpenAI-compatible APIs with encrypted key storage. Your API key is never embedded in the exported file.
            </p>
            <a
              href={getServerHtmlDownloadUrl(draft)}
              download="naika-online-assistant.html"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onDownloadHtml(draft)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white hover:border-cyan-500 transition-colors"
            >
              <Download className="w-4 h-4" />
              Download Online Assistant HTML
            </a>
          </section>
        </div>

        {/* Sticky footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3 bg-slate-50/80 dark:bg-[#070b14]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className="px-5 py-2 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
          >
            {isSaving ? "Saving..." : "Save & Apply"}
          </button>
        </div>
      </aside>
    </div>
  );
}
