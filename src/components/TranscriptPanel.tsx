import { useEffect, useRef, useState } from "react";
import { Bookmark, Copy, Check, Send, Trash2, Volume2 } from "lucide-react";
import type { TranscriptEntry } from "../types/naika";

interface TranscriptPanelProps {
  entries: TranscriptEntry[];
  onSendText: (text: string) => void;
  onClear: () => void;
  onSpeakText: (text: string) => void;
  onRemember?: (text: string) => void;
  isBusy: boolean;
  isLive: boolean;
  hasVideo: boolean;
}

export function TranscriptPanel({
  entries,
  onSendText,
  onClear,
  onSpeakText,
  onRemember,
  isBusy,
  isLive,
  hasVideo,
}: TranscriptPanelProps) {
  const [draft, setDraft] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft("");
    onSendText(trimmed);
  };

  const handleCopy = async (entry: TranscriptEntry) => {
    try {
      await navigator.clipboard.writeText(entry.text);
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="flex flex-col h-full min-h-[420px] max-h-[680px] rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0b1120] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800/80">
        <div>
          <h3 className="font-display text-sm font-semibold tracking-wide text-slate-900 dark:text-slate-100">
            Live Transcript
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isLive ? "Real-time voice dialogue active" : "Type or connect live voice"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={entries.length === 0}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
          aria-label="Clear transcript"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Clear
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {entries.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No messages yet
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-[260px] leading-relaxed">
              Press Connect Live to talk directly with Naika, or ask a question below. If your screen is shared, Naika sees it automatically.
            </p>
          </div>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.id}
              className={`group rounded-lg px-3.5 py-2.5 text-sm leading-relaxed transition-colors ${
                entry.role === "user"
                  ? "ml-6 bg-slate-100 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100"
                  : entry.role === "system"
                  ? "bg-amber-50 dark:bg-amber-500/10 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-500/30 text-xs"
                  : "mr-4 bg-slate-50 dark:bg-[#0e172a] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tab">
                  <strong className="font-sans font-semibold text-slate-700 dark:text-slate-200">
                    {entry.role === "user" ? "You" : entry.role === "system" ? "Notice" : "Naika"}
                  </strong>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {entry.timestamp}
                  {entry.hasSnapshot && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>Screen attached</span>
                    </>
                  )}
                </span>

                {entry.role !== "system" && (
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    {onRemember && (
                      <button
                        type="button"
                        onClick={() => onRemember(entry.text)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-cyan-500 cursor-pointer"
                        aria-label="Save to memory"
                        title="Save to memory"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {entry.role === "naika" && (
                      <>
                        <button
                          type="button"
                          onClick={() => onSpeakText(entry.text)}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          aria-label="Play voice reply"
                          title="Play voice reply"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(entry)}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          aria-label="Copy message"
                          title="Copy message"
                        >
                          {copiedId === entry.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
              <p className="whitespace-pre-wrap break-words">{entry.text}</p>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 px-3 py-3 border-t border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#090f1d]"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={hasVideo ? "Ask Naika about your screen..." : "Message Naika..."}
          className="flex-1 min-w-0 px-3 py-2 rounded-lg text-sm bg-white dark:bg-[#0b1120] border border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 dark:focus:border-cyan-400"
        />
        <button
          type="submit"
          disabled={!draft.trim() || isBusy}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer whitespace-nowrap shrink-0"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
}
