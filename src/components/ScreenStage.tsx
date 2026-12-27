import { useState } from "react";
import { Camera, CameraOff, Monitor, MonitorOff, ScanEye } from "lucide-react";
import type { ScreenSource } from "../types/naika";

interface ScreenStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  screenSource: ScreenSource;
  screenFps: number;
  isLive: boolean;
  onStartScreenShare: () => void;
  onStartCamera: () => void;
  onStopMedia: () => void;
  onSnapshotAsk: () => void;
  isAskingSnapshot: boolean;
}

const STAGE_BG_URL = "/src/assets/images/naika_stage_bg_1798343070620.jpg";

export function ScreenStage({
  videoRef,
  screenSource,
  screenFps,
  isLive,
  onStartScreenShare,
  onStartCamera,
  onStopMedia,
  onSnapshotAsk,
  isAskingSnapshot,
}: ScreenStageProps) {
  const [bgFailed, setBgFailed] = useState(false);

  const hasVideo = screenSource !== "none";

  return (
    <div className="flex flex-col rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0b1120]">
      {/* Viewport */}
      <div className="relative aspect-video w-full bg-[#060912] overflow-hidden">
        {!hasVideo && (
          <>
            {!bgFailed && (
              <img
                src={STAGE_BG_URL}
                alt="Naika studio backdrop"
                referrerPolicy="no-referrer"
                onError={() => setBgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#060912]/90 via-[#060912]/45 to-[#060912]/65" />
          </>
        )}

        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`relative z-10 w-full h-full object-contain bg-black transition-opacity duration-200 ${
            hasVideo ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        />

        {!hasVideo && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white max-w-md text-balance">
              Share your screen with Naika
            </h2>
            <p className="mt-2.5 text-sm text-slate-300 max-w-md leading-relaxed">
              Stream a tab, window, or camera feed so Naika can see what you see and talk through it in real time.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onStartScreenShare}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Monitor className="w-4 h-4" />
                Share Screen
              </button>
              <button
                type="button"
                onClick={onStartCamera}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white border border-white/20 bg-white/5 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Camera className="w-4 h-4" />
                Use Camera
              </button>
            </div>
          </div>
        )}

        {hasVideo && (
          <div className="absolute top-3 left-3 z-20 flex items-center gap-2 px-2.5 py-1 rounded-md bg-black/70 backdrop-blur-sm border border-white/15 text-xs text-white font-mono-tab">
            <span className="inline-block w-2 h-2 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
            <span>{screenSource === "screen" ? "Screen live" : "Camera live"}</span>
            {isLive && (
              <>
                <span className="text-white/40" aria-hidden="true">·</span>
                <span>{screenFps} FPS</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Stage toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 dark:border-slate-800/80 bg-slate-50/80 dark:bg-[#090f1d]">
        <div className="flex items-center gap-2 flex-wrap">
          {screenSource !== "screen" ? (
            <button
              type="button"
              onClick={onStartScreenShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Monitor className="w-3.5 h-3.5" />
              Share Screen
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopMedia}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MonitorOff className="w-3.5 h-3.5" />
              Stop Screen
            </button>
          )}

          {screenSource !== "camera" ? (
            <button
              type="button"
              onClick={onStartCamera}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopMedia}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <CameraOff className="w-3.5 h-3.5" />
              Stop Camera
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onSnapshotAsk}
          disabled={!hasVideo || isAskingSnapshot}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:border-cyan-500 dark:hover:border-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <ScanEye className="w-3.5 h-3.5" />
          {isAskingSnapshot ? "Analyzing..." : "Analyze Screen"}
        </button>
      </div>
    </div>
  );
}
