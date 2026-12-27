import { useEffect, useRef, useState } from "react";
import type { NaikaAudioEngine } from "../lib/audioEngine";
import type { LiveConnectionState } from "../types/naika";

interface AudioOrbProps {
  audioEngine: NaikaAudioEngine;
  connectionState: LiveConnectionState;
  isSpeaking: boolean;
  isMicMuted: boolean;
  voiceName: string;
  compact?: boolean;
}

const AVATAR_URL = "/src/assets/images/naika_avatar_1798343070270.jpg";

export function AudioOrb({
  audioEngine,
  connectionState,
  isSpeaking,
  isMicMuted,
  voiceName,
  compact = false,
}: AudioOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const barCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const stateRef = useRef({ connectionState, isSpeaking, isMicMuted });
  stateRef.current = { connectionState, isSpeaking, isMicMuted };

  useEffect(() => {
    let rafId = 0;
    let phase = 0;
    let smoothedLevel = 0;

    const render = () => {
      const snap = audioEngine.getVisualizerSnapshot();
      const activeLevel = snap.isOutputActive ? snap.outputLevel : snap.inputLevel;
      smoothedLevel = smoothedLevel * 0.78 + activeLevel * 0.22;

      const styles = getComputedStyle(document.documentElement);
      const accent = styles.getPropertyValue("--naika-accent").trim() || "#00f0ff";
      const accentSec = styles.getPropertyValue("--naika-accent-secondary").trim() || "#a855f7";
      const { connectionState: conn, isSpeaking: speaking, isMicMuted: muted } = stateRef.current;

      phase += speaking ? 0.065 : conn === "live" ? 0.032 : 0.015;

      // Radial neon harmonic ring canvas
      const c = canvasRef.current;
      if (c) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const size = compact ? 180 : 256;
        if (c.width !== size * dpr || c.height !== size * dpr) {
          c.width = size * dpr;
          c.height = size * dpr;
        }
        const ctx = c.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, size, size);

          const cx = size / 2;
          const cy = size / 2;
          const baseRadius = compact ? 58 : 82;
          const energy = Math.min(1, smoothedLevel * 3.4 + (speaking ? 0.22 : conn === "live" && !muted ? 0.08 : 0.03));

          // Soft atmospheric aura
          const aura = ctx.createRadialGradient(cx, cy, baseRadius * 0.45, cx, cy, baseRadius * 1.45);
          aura.addColorStop(0, "transparent");
          aura.addColorStop(0.55, speaking ? accent + "28" : accentSec + "1c");
          aura.addColorStop(1, "transparent");
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(cx, cy, baseRadius * 1.45, 0, Math.PI * 2);
          ctx.fill();

          // Orbiting precision harmonic wave
          const ringPoints = 96;
          ctx.save();
          ctx.beginPath();
          for (let i = 0; i <= ringPoints; i++) {
            const angle = (i / ringPoints) * Math.PI * 2;
            const binIdx = Math.floor((i % (ringPoints / 2)) / (ringPoints / 2) * (snap.bins.length - 1));
            const binVal = (snap.bins[binIdx] || 0) / 255;
            const harmonic =
              Math.sin(angle * 4 + phase * 2.2) * (energy * 9) +
              Math.cos(angle * 7 - phase * 1.5) * (energy * 4);
            const r = baseRadius + 6 + binVal * (compact ? 18 : 26) + harmonic;
            const x = cx + Math.cos(angle) * r;
            const y = cy + Math.sin(angle) * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.strokeStyle = speaking ? accent : conn === "live" ? accent : accentSec;
          ctx.lineWidth = speaking ? 2.4 : 1.7;
          ctx.shadowColor = speaking ? accent : accentSec;
          ctx.shadowBlur = 14;
          ctx.stroke();
          ctx.restore();

          // Secondary counter-phase ring
          ctx.save();
          ctx.beginPath();
          for (let i = 0; i <= ringPoints; i++) {
            const angle = (i / ringPoints) * Math.PI * 2;
            const r =
              baseRadius +
              14 +
              Math.sin(angle * 3 - phase * 1.4) * (compact ? 4 : 6 + energy * 10);
            const x = cx + Math.cos(angle) * r;
            const y = cy + Math.sin(angle) * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.strokeStyle = accentSec;
          ctx.globalAlpha = conn === "live" || speaking ? 0.55 : 0.25;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();

          // Outer subtle precision ticks
          const tickCount = 36;
          ctx.save();
          ctx.strokeStyle = accent;
          for (let i = 0; i < tickCount; i++) {
            const angle = (i / tickCount) * Math.PI * 2 + phase * 0.15;
            const inner = baseRadius + (compact ? 22 : 30);
            const binIdx = i % snap.bins.length;
            const extra = ((snap.bins[binIdx] || 0) / 255) * (compact ? 8 : 14);
            const outer = inner + (i % 3 === 0 ? 5 : 2.5) + extra;
            ctx.globalAlpha = i % 3 === 0 ? 0.55 : 0.22;
            ctx.lineWidth = i % 3 === 0 ? 1.6 : 1;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
            ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Linear frequency bar strip
      const bc = barCanvasRef.current;
      if (bc) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = 320;
        const h = 36;
        if (bc.width !== w * dpr || bc.height !== h * dpr) {
          bc.width = w * dpr;
          bc.height = h * dpr;
        }
        const bctx = bc.getContext("2d");
        if (bctx) {
          bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          bctx.clearRect(0, 0, w, h);
          const bars = 36;
          const gap = 3;
          const barW = (w - gap * (bars - 1)) / bars;

          const grad = bctx.createLinearGradient(0, 0, w, 0);
          grad.addColorStop(0, accentSec);
          grad.addColorStop(0.5, accent);
          grad.addColorStop(1, accentSec);
          bctx.fillStyle = grad;

          for (let i = 0; i < bars; i++) {
            const idx = Math.floor((i / bars) * (snap.bins.length * 0.7));
            const raw = (snap.bins[idx] || 0) / 255;
            const idleWave =
              conn === "live"
                ? 0.14 + Math.abs(Math.sin(phase * 1.8 + i * 0.35)) * 0.16
                : 0.08 + Math.abs(Math.sin(phase + i * 0.4)) * 0.06;
            const norm = Math.max(idleWave, raw);
            const barH = Math.max(3, norm * (h - 4));
            const x = i * (barW + gap);
            const y = (h - barH) / 2;
            bctx.globalAlpha = 0.45 + norm * 0.55;
            bctx.beginPath();
            bctx.roundRect(x, y, barW, barH, 2);
            bctx.fill();
          }
          bctx.globalAlpha = 1;
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [audioEngine, compact]);

  const statusText = isSpeaking
    ? "Speaking"
    : connectionState === "connecting"
    ? "Connecting"
    : connectionState === "live"
    ? isMicMuted
      ? "Muted"
      : "Listening"
    : connectionState === "error"
    ? "Attention needed"
    : "Standby";

  const orbSize = compact ? "w-[180px] h-[180px]" : "w-[256px] h-[256px]";
  const coreSize = compact ? "w-[88px] h-[88px]" : "w-[126px] h-[126px]";

  return (
    <div className="flex flex-col items-center select-none">
      <div className={`relative flex items-center justify-center ${orbSize}`}>
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        />
        <div
          className={`relative ${coreSize} rounded-full overflow-hidden border border-slate-300/60 dark:border-slate-700/80 shadow-xl transition-transform duration-200 ${
            isSpeaking ? "scale-[1.04]" : "scale-100"
          }`}
          style={{
            boxShadow:
              connectionState === "live" || isSpeaking
                ? "0 0 36px var(--naika-accent-glow)"
                : "0 8px 28px rgba(0,0,0,0.35)",
          }}
        >
          {!imgFailed ? (
            <img
              src={AVATAR_URL}
              alt="Naika core emblem"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-900 via-cyan-950 to-violet-950 flex items-center justify-center">
              <span className="font-display text-2xl font-bold text-cyan-300">N</span>
            </div>
          )}
        </div>
      </div>

      <canvas
        ref={barCanvasRef}
        className="w-full max-w-[300px] h-[36px] mt-1"
        aria-hidden="true"
      />

      <div className="mt-2 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
        <span className="font-semibold text-slate-900 dark:text-slate-100">Naika</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tab">{statusText}</span>
        <span aria-hidden="true">·</span>
        <span>{voiceName}</span>
      </div>
    </div>
  );
}
