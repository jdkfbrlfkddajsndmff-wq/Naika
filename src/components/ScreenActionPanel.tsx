import { useState } from "react";
import { ArrowRight, CheckCircle2, Circle, Loader2, Play, Sparkles, Terminal } from "lucide-react";

interface ActionStep {
  action: string;
  target: string;
  instruction: string;
}

interface ScreenActionPanelProps {
  hasScreen: boolean;
  onPlanAction: (command: string) => Promise<{
    summary: string;
    spokenReply: string;
    suggestedTool?: string;
    steps: ActionStep[];
    note?: string;
  } | null>;
  onSpeakText: (text: string) => void;
  onJumpToTool: (tool: "video" | "image" | "game" | "voice") => void;
}

const QUICK_COMMANDS = [
  "Open keyboard and type a message",
  "இந்த வீடியோவை edit பண்ணு (50s neon reel)",
  "Guide me step-by-step on my shared screen",
  "Open settings and check battery / Wi-Fi",
];

export function ScreenActionPanel({
  hasScreen,
  onPlanAction,
  onSpeakText,
  onJumpToTool,
}: ScreenActionPanelProps) {
  const [command, setCommand] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [note, setNote] = useState("");
  const [suggestedTool, setSuggestedTool] = useState<string>("");
  const [steps, setSteps] = useState<ActionStep[]>([]);
  const [doneIdx, setDoneIdx] = useState<number[]>([]);

  const handleRun = async (textOverride?: string) => {
    const task = (textOverride ?? command).trim();
    if (!task) return;
    setBusy(true);
    setDoneIdx([]);
    try {
      const result = await onPlanAction(task);
      if (result) {
        setSummary(result.summary);
        setSteps(result.steps);
        setSuggestedTool(result.suggestedTool || "");
        setNote(result.note || "");
        if (result.spokenReply) {
          onSpeakText(result.spokenReply);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleStep = (idx: number) => {
    setDoneIdx((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0b1120] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 naika-accent-text" />
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Live Screen Action Operator
          </h3>
        </div>
        <span className="text-[11px] font-mono-tab text-slate-500 dark:text-slate-400">
          {hasScreen ? "Watching shared screen" : "Share screen or type task"}
        </span>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        Tell Naika what to do step by step (like &ldquo;go into that app, press keyboard, edit this video&rdquo;). In browser mode, Naika guides and speaks every step live; inside the Android APK Project, native Accessibility Service supports tap/back/home control.
      </p>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void handleRun();
            }
          }}
          placeholder="Tell Naika what to do on screen..."
          className="flex-1 min-w-0 px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
        />
        <button
          type="button"
          disabled={busy || !command.trim()}
          onClick={() => void handleRun()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          Plan &amp; Guide
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {QUICK_COMMANDS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => {
              setCommand(q);
              void handleRun(q);
            }}
            className="px-2.5 py-1 rounded-md text-[11px] border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-cyan-500 transition-colors cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      {steps.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 naika-accent-text" />
              {summary}
            </p>
            {(suggestedTool === "video" ||
              suggestedTool === "image" ||
              suggestedTool === "game" ||
              suggestedTool === "voice") && (
              <button
                type="button"
                onClick={() =>
                  onJumpToTool(suggestedTool as "video" | "image" | "game" | "voice")
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-950 naika-accent-bg cursor-pointer"
              >
                Open {suggestedTool.toUpperCase()} Tool
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          <ol className="space-y-1.5">
            {steps.map((step, idx) => {
              const checked = doneIdx.includes(idx);
              return (
                <li
                  key={`${step.action}-${idx}`}
                  onClick={() => toggleStep(idx)}
                  className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                    checked
                      ? "border-emerald-500/40 bg-emerald-50/60 dark:bg-emerald-500/10 text-slate-500 line-through"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1527]/70 text-slate-900 dark:text-slate-100 hover:border-cyan-500/60"
                  }`}
                >
                  {checked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="font-mono-tab text-[10px] font-semibold naika-accent-text mr-1.5">
                      {step.action} · {step.target}
                    </span>
                    <p className="leading-snug mt-0.5">{step.instruction}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          {note && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {note}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
