export interface VideoScene {
  headline: string;
  subline: string;
  bgTop: string;
  bgBottom: string;
  accent: string;
  secondary: string;
  visual: string;
  camera: string;
  particleCount: number;
}

export interface VideoReelSpec {
  title: string;
  mood: string;
  bpm: number;
  durationSeconds: 10 | 20 | 30 | 50;
  aspectRatio: "16:9" | "9:16";
  scenes: VideoScene[];
}

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  seed: number;
}

function makeParticles(count: number, seedOffset: number): Particle[] {
  const out: Particle[] = [];
  let s = 1337 + seedOffset * 97;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    out.push({
      x: rand(),
      y: rand(),
      r: 0.7 + rand() * 2.6,
      vx: (rand() - 0.5) * 0.06,
      vy: -0.02 - rand() * 0.05,
      seed: rand() * Math.PI * 2,
    });
  }
  return out;
}

function hexAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(0,240,255,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`;
}

function drawRoundedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(/\s+/);
  let line = "";
  const lines: string[] = [];
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const startY = y - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, startY + i * lineHeight));
}

function drawSceneVisual(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  w: number,
  h: number,
  t: number,
  localProgress: number
) {
  ctx.save();
  // Camera movement transform
  const cx = w / 2;
  const cy = h / 2;
  let scale = 1;
  let tx = 0;
  let ty = 0;
  if (scene.camera === "zoom_in") scale = 1 + localProgress * 0.09;
  else if (scene.camera === "zoom_out") scale = 1.09 - localProgress * 0.09;
  else if (scene.camera === "pan_right") tx = (localProgress - 0.5) * w * 0.06;
  else if (scene.camera === "pan_left") tx = (0.5 - localProgress) * w * 0.06;
  else if (scene.camera === "orbit") {
    tx = Math.sin(localProgress * Math.PI * 2) * w * 0.025;
    ty = Math.cos(localProgress * Math.PI * 2) * h * 0.02;
  }
  ctx.translate(cx + tx, cy + ty);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  const horizon = h * 0.62;
  const visual = scene.visual;

  if (visual === "grid" || visual === "city") {
    // Glowing synth sun / core orb
    const sunR = Math.min(w, h) * 0.17;
    const sunGrad = ctx.createLinearGradient(cx, horizon - sunR * 1.4, cx, horizon + sunR * 0.3);
    sunGrad.addColorStop(0, scene.accent);
    sunGrad.addColorStop(1, scene.secondary);
    ctx.fillStyle = sunGrad;
    ctx.shadowColor = scene.accent;
    ctx.shadowBlur = 40;
    ctx.beginPath();
    ctx.arc(cx, horizon - sunR * 0.25, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Perspective neon grid floor
    ctx.strokeStyle = hexAlpha(scene.accent, 0.38);
    ctx.lineWidth = 1.5;
    const cols = 14;
    for (let i = -cols; i <= cols; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * (w * 0.02), horizon);
      ctx.lineTo(cx + i * (w * 0.14), h + 40);
      ctx.stroke();
    }
    const rows = 10;
    for (let i = 0; i < rows; i++) {
      const p = ((i / rows) + (t * 0.28) % 1) % 1;
      const y = horizon + Math.pow(p, 2.2) * (h - horizon + 30);
      ctx.globalAlpha = 0.2 + p * 0.65;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (visual === "city") {
      // Layered skyline silhouettes with lit neon windows
      const bCount = 20;
      for (let i = 0; i < bCount; i++) {
        const bw = w / bCount + 4;
        const bx = i * (w / bCount) - 2;
        const bh = h * (0.12 + ((Math.sin(i * 4.3 + 1.1) + 1) * 0.16));
        ctx.fillStyle = "#04070f";
        ctx.fillRect(bx, horizon - bh, bw, bh + 2);
        ctx.fillStyle = hexAlpha(i % 2 === 0 ? scene.accent : scene.secondary, 0.45);
        for (let wy = horizon - bh + 12; wy < horizon - 10; wy += 16) {
          for (let wx = bx + 6; wx < bx + bw - 8; wx += 12) {
            if (Math.sin(wx * 1.7 + wy * 0.9 + Math.floor(t * 2)) > 0.25) {
              ctx.fillRect(wx, wy, 4, 6);
            }
          }
        }
      }
    }
  } else if (visual === "waves") {
    for (let layer = 0; layer < 5; layer++) {
      ctx.beginPath();
      ctx.lineWidth = 3 - layer * 0.35;
      ctx.strokeStyle = layer % 2 === 0 ? scene.accent : scene.secondary;
      ctx.globalAlpha = 0.85 - layer * 0.13;
      const amp = h * (0.055 + layer * 0.015);
      for (let x = 0; x <= w; x += 10) {
        const y =
          h * (0.48 + layer * 0.055) +
          Math.sin(x * 0.008 + t * (1.8 + layer * 0.25) + layer) * amp +
          Math.cos(x * 0.017 - t * 1.1 + layer * 0.6) * (amp * 0.35);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (visual === "rings" || visual === "portal") {
    const maxR = Math.min(w, h) * 0.45;
    for (let i = 0; i < 8; i++) {
      const p = ((i / 8) + t * 0.22) % 1;
      const r = 18 + p * maxR;
      ctx.strokeStyle = i % 2 === 0 ? scene.accent : scene.secondary;
      ctx.lineWidth = 2 + (1 - p) * 4;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.9;
      ctx.beginPath();
      if (visual === "portal") {
        ctx.ellipse(cx, cy, r * 1.25, r * 0.82, Math.sin(t + i) * 0.12, 0, Math.PI * 2);
      } else {
        ctx.arc(cx, cy, r, t * (i % 2 === 0 ? 0.8 : -0.6) + i, t * (i % 2 === 0 ? 0.8 : -0.6) + i + Math.PI * 1.45);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (visual === "mountains") {
    // Twin glowing atmospheric ranges
    for (let layer = 0; layer < 3; layer++) {
      const baseY = h * (0.58 + layer * 0.11);
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 28) {
        const ridge =
          Math.abs(Math.sin(x * 0.0045 + layer * 2.1 + t * 0.08 * (layer + 1))) * h * (0.22 - layer * 0.04) +
          Math.sin(x * 0.013 + layer) * 18;
        ctx.lineTo(x, baseY - ridge);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = layer === 0 ? hexAlpha(scene.secondary, 0.28) : layer === 1 ? hexAlpha(scene.bgBottom, 0.85) : "#04070e";
      ctx.fill();
      ctx.strokeStyle = hexAlpha(layer % 2 === 0 ? scene.accent : scene.secondary, 0.55);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else {
    // Starfield / cosmic warp lines
    const warpCount = 65;
    for (let i = 0; i < warpCount; i++) {
      const ang = (i / warpCount) * Math.PI * 2 + Math.sin(i * 7.1) * 0.2;
      const p = ((i * 0.13 + t * 0.45) % 1);
      const r1 = p * Math.max(w, h) * 0.68;
      const r2 = r1 + 14 + p * 38;
      ctx.strokeStyle = i % 3 === 0 ? scene.secondary : scene.accent;
      ctx.globalAlpha = p * 0.8;
      ctx.lineWidth = 1 + p * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

export function createReelRenderer(spec: VideoReelSpec) {
  const particleSets = spec.scenes.map((s, idx) =>
    makeParticles(Math.max(25, Math.min(130, s.particleCount || 70)), idx + 1)
  );

  return function renderFrame(ctx: CanvasRenderingContext2D, width: number, height: number, elapsedSec: number) {
    const total = Math.max(1, spec.durationSeconds);
    const clampedT = Math.max(0, Math.min(total, elapsedSec));
    const scenes = spec.scenes.length > 0 ? spec.scenes : [];
    const sceneDur = total / Math.max(1, scenes.length);
    const rawIdx = Math.floor(clampedT / sceneDur);
    const idx = Math.min(scenes.length - 1, Math.max(0, rawIdx));
    const localT = clampedT - idx * sceneDur;
    const localProgress = Math.max(0, Math.min(1, localT / sceneDur));
    const scene = scenes[idx];

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, width * 0.35, height);
    bg.addColorStop(0, scene.bgTop);
    bg.addColorStop(1, scene.bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Ambient radial glow
    const glow = ctx.createRadialGradient(
      width * (0.5 + Math.sin(clampedT * 0.5) * 0.12),
      height * 0.42,
      20,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.65
    );
    glow.addColorStop(0, hexAlpha(scene.accent, 0.24));
    glow.addColorStop(0.5, hexAlpha(scene.secondary, 0.1));
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Primary animated scene visuals
    drawSceneVisual(ctx, scene, width, height, clampedT, localProgress);

    // Floating particles
    const particles = particleSets[idx] || [];
    for (const pt of particles) {
      const px = ((pt.x + pt.vx * clampedT) % 1 + 1) % 1;
      const py = ((pt.y + pt.vy * clampedT) % 1 + 1) % 1;
      const pulse = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(clampedT * 3 + pt.seed));
      ctx.fillStyle = pt.seed > 3.1 ? hexAlpha(scene.secondary, pulse * 0.7) : hexAlpha(scene.accent, pulse * 0.85);
      ctx.beginPath();
      ctx.arc(px * width, py * height, pt.r * (width / 960), 0, Math.PI * 2);
      ctx.fill();
    }

    // Readability scrim behind text
    const scrim = ctx.createLinearGradient(0, height * 0.22, 0, height * 0.78);
    scrim.addColorStop(0, "rgba(4,7,16,0.08)");
    scrim.addColorStop(0.5, "rgba(4,7,16,0.52)");
    scrim.addColorStop(1, "rgba(4,7,16,0.18)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);

    // Fade envelope for scene transitions
    const fadeIn = Math.min(1, localT / 0.55);
    const fadeOut = Math.min(1, (sceneDur - localT) / 0.45);
    const textAlpha = Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut)));
    const liftY = (1 - fadeIn) * 26;

    ctx.save();
    ctx.globalAlpha = textAlpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Headline
    const headlineSize = Math.round(
      spec.aspectRatio === "9:16" ? width * 0.082 : Math.min(width * 0.056, 68)
    );
    ctx.font = `700 ${headlineSize}px "Chakra Petch", system-ui, sans-serif`;
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = scene.accent;
    ctx.shadowBlur = 24;
    drawRoundedText(ctx, scene.headline, width / 2, height * 0.45 + liftY, width * 0.84, headlineSize * 1.15);

    // Subline
    if (scene.subline) {
      ctx.shadowBlur = 0;
      const subSize = Math.round(
        spec.aspectRatio === "9:16" ? width * 0.036 : Math.min(width * 0.022, 24)
      );
      ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillStyle = "rgba(226,232,240,0.92)";
      drawRoundedText(ctx, scene.subline, width / 2, height * 0.59 + liftY * 0.8, width * 0.78, subSize * 1.35);
    }
    ctx.restore();

    // Subtle top metadata bar & progress line
    const barH = 4;
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(0, height - barH, width, barH);
    ctx.fillStyle = scene.accent;
    ctx.fillRect(0, height - barH, width * (clampedT / total), barH);

    // Tiny corner attribution & scene marker
    const metaSize = Math.max(11, Math.round(Math.min(width, height) * 0.02));
    ctx.font = `600 ${metaSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(226,232,240,0.72)";
    ctx.fillText(`0${idx + 1}/0${scenes.length} · ${spec.title.slice(0, 26)}`, 22, 28);
    ctx.textAlign = "right";
    ctx.fillText("Naika Studio · Shivacharan Sir", width - 22, height - 18);

    // Crossfade flash between scenes
    if (localT < 0.22 && idx > 0) {
      ctx.fillStyle = hexAlpha(scene.accent, (1 - localT / 0.22) * 0.16);
      ctx.fillRect(0, 0, width, height);
    }
  };
}

/**
 * Records a full 10s / 20s / 30s animated reel directly on a hidden canvas into
 * a real downloadable video file (.webm or .mp4 depending on browser support),
 * optionally including a live synthesized ambient soundtrack!
 */
export async function recordVideoReelToBlob(
  spec: VideoReelSpec,
  onProgress: (pct: number) => void
): Promise<{ blob: Blob; ext: "mp4" | "webm"; mimeType: string }> {
  const width = spec.aspectRatio === "9:16" ? 720 : 1280;
  const height = spec.aspectRatio === "9:16" ? 1280 : 720;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable for video export.");

  const render = createReelRenderer(spec);
  const fps = 30;
  const stream = canvas.captureStream(fps);

  // Add subtle ambient synth soundtrack into the recorded stream
  let audioCtx: AudioContext | null = null;
  let stopOsc: (() => void) | null = null;
  try {
    audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();
    const master = audioCtx.createGain();
    master.gain.value = 0.16;
    master.connect(dest);

    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 620;
    osc1.type = "sawtooth";
    osc2.type = "triangle";
    osc1.frequency.value = 110;
    osc2.frequency.value = 164.81;
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(master);
    osc1.start();
    osc2.start();

    const pulseTimer = window.setInterval(() => {
      if (!audioCtx || audioCtx.state === "closed") return;
      const now = audioCtx.currentTime;
      const notes = [110, 98, 87.31, 130.81];
      const nextNote = notes[Math.floor((now * (spec.bpm / 60)) / 4) % notes.length];
      osc1.frequency.setTargetAtTime(nextNote, now, 0.12);
      osc2.frequency.setTargetAtTime(nextNote * 1.5, now, 0.12);
      filter.frequency.setTargetAtTime(480 + Math.sin(now * 2) * 260, now, 0.08);
    }, 250);

    stopOsc = () => {
      window.clearInterval(pulseTimer);
      try {
        osc1.stop();
        osc2.stop();
        void audioCtx?.close();
      } catch {
        // ignore
      }
    };

    for (const track of dest.stream.getAudioTracks()) {
      stream.addTrack(track);
    }
  } catch {
    // Video records cleanly without audio if AudioContext is restricted
  }

  const mimeCandidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  const chosenMime =
    typeof MediaRecorder !== "undefined"
      ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ""
      : "";
  if (!chosenMime) {
    stopOsc?.();
    throw new Error("Video recording (MediaRecorder) is not supported in this browser.");
  }

  const recorder = new MediaRecorder(stream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 3_200_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const durationMs = spec.durationSeconds * 1000;
  const startedAt = performance.now();

  return new Promise((resolve, reject) => {
    recorder.onerror = () => {
      stopOsc?.();
      reject(new Error("Video encoding failed during export."));
    };
    recorder.onstop = () => {
      stopOsc?.();
      const ext = chosenMime.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(chunks, { type: chosenMime });
      resolve({ blob, ext, mimeType: chosenMime });
    };

    recorder.start(250);

    const tick = () => {
      const elapsedMs = performance.now() - startedAt;
      const elapsedSec = elapsedMs / 1000;
      render(ctx, width, height, elapsedSec);
      onProgress(Math.min(100, Math.round((elapsedMs / durationMs) * 100)));

      if (elapsedMs >= durationMs) {
        recorder.stop();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
