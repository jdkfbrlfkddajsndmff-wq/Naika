export interface MusicPatternSpec {
  title: string;
  genre: string;
  bpm: number;
  durationSeconds: number;
  waveform: OscillatorType;
  bassline: number[];
  melody: number[];
  chords: number[][];
  kick: number[];
  snare: number[];
  hat: number[];
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function scheduleTrack(
  ctx: BaseAudioContext,
  dest: AudioNode,
  pattern: MusicPatternSpec,
  totalDurationSec: number
) {
  const stepDur = 60 / pattern.bpm / 4; // 16th note
  const totalSteps = Math.ceil(totalDurationSec / stepDur);

  const noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
  const nd = noiseBuffer.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  for (let step = 0; step < totalSteps; step++) {
    const t = ctx.currentTime + 0.04 + step * stepDur;
    const i16 = step % 16;

    // Kick
    if (pattern.kick[i16]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      gain.gain.setValueAtTime(0.45, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.23);
    }

    // Snare
    if (pattern.snare[i16]) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1800;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(t);
      src.stop(t + 0.17);
    }

    // Hi-hat
    if (pattern.hat[i16]) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 6500;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(t);
      src.stop(t + 0.06);
    }

    // Bassline
    const bassMidi = pattern.bassline[i16];
    if (bassMidi > 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(midiToHz(bassMidi), t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(540, t);
      filter.frequency.exponentialRampToValueAtTime(160, t + stepDur * 1.4);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.6);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + stepDur * 1.7);
    }

    // Melody
    const melMidi = pattern.melody[i16];
    if (melMidi > 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = pattern.waveform || "triangle";
      osc.frequency.setValueAtTime(midiToHz(melMidi), t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2200, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.8);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + stepDur * 1.9);
    }

    // Warm Pad Chord every 4 steps
    if (i16 % 4 === 0) {
      const chordIdx = Math.floor(step / 4) % pattern.chords.length;
      const chord = pattern.chords[chordIdx] || [60, 64, 67];
      for (const note of chord) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(midiToHz(note), t);
        filter.type = "lowpass";
        filter.frequency.value = 900;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.055, t + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 4);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + stepDur * 4.1);
      }
    }
  }
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const numFrames = buffer.length;
  const dataByteLength = numFrames * numChannels * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, (sampleRate * numChannels * bitDepth) / 8, true);
  view.setUint16(32, (numChannels * bitDepth) / 8, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, "data");
  view.setUint32(40, dataByteLength, true);

  const channels = Array.from({ length: numChannels }, (_, i) => buffer.getChannelData(i));
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export async function renderPatternToWavBlob(pattern: MusicPatternSpec): Promise<Blob> {
  const sampleRate = 44100;
  const duration = Math.max(6, Math.min(32, pattern.durationSeconds || 12));
  const offline = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);
  const master = offline.createGain();
  master.gain.value = 0.78;
  master.connect(offline.destination);
  scheduleTrack(offline, master, pattern, duration);
  const rendered = await offline.startRendering();
  return audioBufferToWavBlob(rendered);
}

export function playPatternLive(
  pattern: MusicPatternSpec,
  onStep?: (step: number) => void,
  onEnd?: () => void
): () => void {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.72;
  master.connect(ctx.destination);
  scheduleTrack(ctx, master, pattern, pattern.durationSeconds);

  const stepMs = (60 / pattern.bpm / 4) * 1000;
  let step = 0;
  const timer = window.setInterval(() => {
    onStep?.(step % 16);
    step++;
  }, stepMs);

  const stopTimer = window.setTimeout(() => {
    window.clearInterval(timer);
    onEnd?.();
    void ctx.close().catch(() => {});
  }, pattern.durationSeconds * 1000 + 300);

  return () => {
    window.clearInterval(timer);
    window.clearTimeout(stopTimer);
    void ctx.close().catch(() => {});
  };
}
