import { useState } from "react";
import { Check, Download, Loader2, Mic, Play, Search, Volume2 } from "lucide-react";
import { VOICE_STYLE_PRESETS, type NaikaSettings, type VoiceOption } from "../types/naika";

interface VoicesPanelProps {
  voices: VoiceOption[];
  selectedVoice: string;
  voiceStyle: string;
  settings: NaikaSettings;
  savedApiKey: string;
  onSelectVoice: (voiceId: string) => void;
  onChangeStyle: (style: string) => void;
  onPreviewVoice: (voiceId: string, style: string) => Promise<void>;
  previewingVoiceId: string | null;
}

export function VoicesPanel({
  voices,
  selectedVoice,
  voiceStyle,
  settings,
  savedApiKey,
  onSelectVoice,
  onChangeStyle,
  onPreviewVoice,
  previewingVoiceId,
}: VoicesPanelProps) {
  const [query, setQuery] = useState("");
  const [genderFilter, setGenderFilter] = useState<"all" | "female" | "male">("all");
  const [scriptText, setScriptText] = useState(
    "வணக்கம்! நான் நாய்கா, உங்கள் பர்சனல் AI அசிஸ்டன்ட். என்னை உருவாக்கியவர் Shivacharan Sir. இன்னைக்கு நான் உங்களுக்கு என்ன உதவி செய்யட்டும்?"
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioResult, setAudioResult] = useState<{ url: string; ext: string; text: string } | null>(null);

  const filtered = voices.filter((v) => {
    const matchGender =
      genderFilter === "all" || v.gender.toLowerCase() === genderFilter;
    const q = query.trim().toLowerCase();
    const matchQuery =
      !q ||
      v.display_name.toLowerCase().includes(q) ||
      v.description.toLowerCase().includes(q) ||
      v.pitch.toLowerCase().includes(q);
    return matchGender && matchQuery;
  });

  const handleGenerateVoiceClip = async () => {
    const clean = scriptText.trim();
    if (!clean) return;
    setIsGenerating(true);
    setVoiceError(null);
    try {
      const activeProvider =
        settings.activeModelSlot === "extra" ? settings.extraModel.apiProvider : settings.apiProvider;
      const activeAddress =
        settings.activeModelSlot === "extra" ? settings.extraModel.apiAddress : settings.apiAddress;
      const activeModel =
        settings.activeModelSlot === "extra" ? settings.extraModel.apiModel : settings.apiModel;

      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: clean,
          voice: selectedVoice,
          style: `${voiceStyle}. Speak warmly like a real human — natural pacing, breathing, never robotic.`,
          apiProvider: activeProvider,
          apiKey: savedApiKey || undefined,
          apiAddress: activeAddress || undefined,
          apiModel: activeModel || undefined,
        }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        useBrowserVoice?: boolean;
        warning?: string;
      };
      if (!data.audioBase64) {
        setVoiceError(
          data.warning || "Could not generate downloadable audio clip. Check your API key or try again."
        );
        return;
      }
      const mime = data.mimeType || "audio/wav";
      const ext = mime.includes("mpeg") || mime.includes("mp3") ? "mp3" : "wav";
      const url = `data:${mime};base64,${data.audioBase64}`;
      setAudioResult({ url, ext, text: clean });
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : "Voice synthesis failed.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header & Style Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white text-balance">
            Voice Making Studio
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Real human neural voices for Tamil, English &amp; Tanglish — never robotic. Type any script to generate, play, and download real audio, or pick your live call voice below.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {VOICE_STYLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChangeStyle(preset.style)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                voiceStyle === preset.style
                  ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                  : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-500"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Real Human Voice Generator Box */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Mic className="w-4 h-4 naika-accent-text" />
            Real Human Text-to-Voice Generator ({selectedVoice})
          </h2>
          <span className="text-[11px] font-mono-tab text-emerald-700 dark:text-emerald-400">
            Neural Human TTS · TA / EN
          </span>
        </div>

        <textarea
          rows={3}
          value={scriptText}
          onChange={(e) => setScriptText(e.target.value)}
          placeholder="Type Tamil, English, or Tanglish text to generate real human voice audio..."
          className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isGenerating || !scriptText.trim()}
            onClick={() => void handleGenerateVoiceClip()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating Real Voice...
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" />
                Generate Human Voice Clip
              </>
            )}
          </button>

          {audioResult && (
            <a
              href={audioResult.url}
              download={`naika-voice-${selectedVoice.toLowerCase()}.${audioResult.ext}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-emerald-500/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Download .{audioResult.ext.toUpperCase()} Audio
            </a>
          )}
        </div>

        {voiceError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{voiceError}</p>
        )}

        {audioResult && (
          <div className="pt-2 space-y-2">
            <audio controls src={audioResult.url} className="w-full h-10" />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Generated with <strong className="text-slate-700 dark:text-slate-200">{selectedVoice}</strong> · Created by Shivacharan Sir
            </p>
          </div>
        )}
      </section>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search voices..."
            className="w-full pl-9 pr-3 py-2 rounded-lg text-sm bg-white dark:bg-[#0b1120] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 self-start">
          {(["all", "female", "male"] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenderFilter(g)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                genderFilter === g
                  ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {g === "all" ? "All Voices" : g}
            </button>
          ))}
        </div>
      </div>

      {/* Voice Grid */}
      {filtered.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          No voices match your search filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((voice) => {
            const isSelected = voice.id === selectedVoice;
            const isPreviewing = previewingVoiceId === voice.id;
            return (
              <div
                key={voice.id}
                className={`flex flex-col justify-between p-5 rounded-xl border transition-colors bg-white dark:bg-[#0b1120] ${
                  isSelected
                    ? "naika-neon-border"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {voice.display_name}
                    </h3>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold naika-accent-text whitespace-nowrap shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        Active
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tab">
                    <span>{voice.gender}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{voice.pitch}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{voice.language_code}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                    {voice.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => void onPreviewVoice(voice.id, voiceStyle)}
                    disabled={Boolean(previewingVoiceId)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-cyan-500 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isPreviewing ? (
                      <>
                        <Volume2 className="w-3.5 h-3.5 naika-accent-text" />
                        Speaking...
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        Preview
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectVoice(voice.id)}
                    className={`flex-1 inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold transition-opacity cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                        : "text-slate-950 naika-accent-bg hover:opacity-90"
                    }`}
                  >
                    {isSelected ? "Selected" : "Use Voice"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
