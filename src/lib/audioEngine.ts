export function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToPcm16Float32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export class NaikaAudioEngine {
  private inputCtx: AudioContext | null = null;
  private inputStream: MediaStream | null = null;
  private inputProcessor: ScriptProcessorNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private isMicMuted = false;

  private outputCtx: AudioContext | null = null;
  private outputGain: GainNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private volume = 0.9;
  private onSpeakingChange?: (speaking: boolean) => void;
  private speakingState = false;
  private browserSpeaking = false;

  private inputBins = new Uint8Array(64);
  private outputBins = new Uint8Array(64);

  constructor(options?: {
    volume?: number;
    onSpeakingChange?: (speaking: boolean) => void;
  }) {
    if (typeof options?.volume === "number") {
      this.volume = options.volume;
    }
    this.onSpeakingChange = options?.onSpeakingChange;
  }

  private ensureOutputContext(): AudioContext {
    if (!this.outputCtx || this.outputCtx.state === "closed") {
      this.outputCtx = new AudioContext({ sampleRate: 24000 });
      this.outputGain = this.outputCtx.createGain();
      this.outputGain.gain.value = this.volume;
      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 128;
      this.outputAnalyser.smoothingTimeConstant = 0.78;
      this.outputGain.connect(this.outputAnalyser);
      this.outputAnalyser.connect(this.outputCtx.destination);
      this.outputBins = new Uint8Array(this.outputAnalyser.frequencyBinCount);
    }
    if (this.outputCtx.state === "suspended") {
      void this.outputCtx.resume();
    }
    return this.outputCtx;
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.outputGain && this.outputCtx) {
      this.outputGain.gain.setTargetAtTime(this.volume, this.outputCtx.currentTime, 0.02);
    }
  }

  setMicMuted(muted: boolean) {
    this.isMicMuted = muted;
  }

  private setSpeaking(next: boolean) {
    if (this.speakingState !== next) {
      this.speakingState = next;
      this.onSpeakingChange?.(next);
    }
  }

  async startMic(onAudioChunk: (base64Pcm16: string) => void): Promise<void> {
    this.stopMic();
    this.ensureOutputContext();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.inputStream = stream;

    this.inputCtx = new AudioContext({ sampleRate: 16000 });
    if (this.inputCtx.state === "suspended") {
      await this.inputCtx.resume();
    }

    const source = this.inputCtx.createMediaStreamSource(stream);
    this.inputAnalyser = this.inputCtx.createAnalyser();
    this.inputAnalyser.fftSize = 128;
    this.inputAnalyser.smoothingTimeConstant = 0.76;
    this.inputBins = new Uint8Array(this.inputAnalyser.frequencyBinCount);

    this.inputProcessor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(this.inputAnalyser);
    this.inputAnalyser.connect(this.inputProcessor);
    this.inputProcessor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);

    this.inputProcessor.onaudioprocess = (event) => {
      if (this.isMicMuted) return;
      const samples = event.inputBuffer.getChannelData(0);
      const base64 = float32ToPcm16Base64(samples);
      onAudioChunk(base64);
    };
  }

  async startMicMonitorOnly(): Promise<void> {
    this.stopMic();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
    this.inputStream = stream;
    this.inputCtx = new AudioContext();
    if (this.inputCtx.state === "suspended") {
      await this.inputCtx.resume();
    }
    const source = this.inputCtx.createMediaStreamSource(stream);
    this.inputAnalyser = this.inputCtx.createAnalyser();
    this.inputAnalyser.fftSize = 128;
    this.inputAnalyser.smoothingTimeConstant = 0.76;
    this.inputBins = new Uint8Array(this.inputAnalyser.frequencyBinCount);
    source.connect(this.inputAnalyser);
  }

  stopMic(): void {
    if (this.inputProcessor) {
      this.inputProcessor.onaudioprocess = null;
      try {
        this.inputProcessor.disconnect();
      } catch {
        // ignore
      }
      this.inputProcessor = null;
    }
    if (this.inputAnalyser) {
      try {
        this.inputAnalyser.disconnect();
      } catch {
        // ignore
      }
      this.inputAnalyser = null;
    }
    if (this.inputStream) {
      for (const track of this.inputStream.getTracks()) {
        track.stop();
      }
      this.inputStream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close();
      this.inputCtx = null;
    }
  }

  enqueuePcm24k(base64: string): void {
    const ctx = this.ensureOutputContext();
    if (!this.outputGain) return;

    const samples = base64ToPcm16Float32(base64);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputGain);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    this.setSpeaking(true);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && !this.browserSpeaking) {
        this.setSpeaking(false);
      }
    };

    source.start(startAt);
  }

  async playWavBase64(base64: string): Promise<void> {
    this.stopOutput();
    const ctx = this.ensureOutputContext();
    if (!this.outputGain) return;

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(this.outputGain);

    this.activeSources.add(source);
    this.setSpeaking(true);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && !this.browserSpeaking) {
        this.setSpeaking(false);
      }
    };

    source.start(0);
  }

  speakWithBrowserVoice(
    text: string,
    preferredVoiceName?: string,
    options?: { rate?: number; pitch?: number; gender?: "female" | "male" | "neutral" }
  ): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        resolve();
        return;
      }
      this.stopOutput();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.volume = this.volume;
      utterance.rate = Math.max(0.7, Math.min(1.4, options?.rate ?? 1.0));
      utterance.pitch = Math.max(0.75, Math.min(1.3, options?.pitch ?? 1.0));

      const hasTamil = /[\u0B80-\u0BFF]/.test(text);
      if (hasTamil) utterance.lang = "ta-IN";

      const available = window.speechSynthesis.getVoices();
      if (available.length > 0) {
        const lower = (preferredVoiceName || "").toLowerCase();
        const isFemaleProfile =
          options?.gender === "female" ||
          /zephyr|kore|aoede|leda|callirrhoe|autonoe|shimmer|nova/.test(lower);
        const isMaleProfile =
          options?.gender === "male" ||
          /puck|charon|fenrir|orus|echo|onyx|fable/.test(lower);

        const scoreVoice = (v: SpeechSynthesisVoice): number => {
          const name = v.name.toLowerCase();
          const lang = v.lang.toLowerCase();
          let score = 0;
          if (hasTamil && lang.startsWith("ta")) score += 60;
          if (!hasTamil && lang.startsWith("en")) score += 30;
          if (name.includes("natural") || name.includes("neural") || name.includes("google") || name.includes("online")) score += 20;
          if (name.includes(lower) && lower.length > 2) score += 25;
          if (isFemaleProfile && /female|zira|aria|jenny|sonia|samantha|veena|pallavi|heera|kalpana/.test(name)) score += 12;
          if (isMaleProfile && /male|david|guy|mark|ryan|ravi|valluvar|daniel|alex/.test(name)) score += 12;
          return score;
        };

        const ranked = [...available].sort((a, b) => scoreVoice(b) - scoreVoice(a));
        if (ranked[0] && scoreVoice(ranked[0]) > 0) {
          utterance.voice = ranked[0];
        }
      }

      utterance.onstart = () => {
        this.browserSpeaking = true;
        this.setSpeaking(true);
      };
      utterance.onend = () => {
        this.browserSpeaking = false;
        if (this.activeSources.size === 0) this.setSpeaking(false);
        resolve();
      };
      utterance.onerror = () => {
        this.browserSpeaking = false;
        if (this.activeSources.size === 0) this.setSpeaking(false);
        resolve();
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  stopOutput(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.browserSpeaking = false;
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    } else {
      this.nextStartTime = 0;
    }
    this.setSpeaking(false);
  }

  getVisualizerSnapshot(): {
    inputLevel: number;
    outputLevel: number;
    bins: Uint8Array;
    isOutputActive: boolean;
  } {
    let inputSum = 0;
    let outputSum = 0;

    if (this.inputAnalyser && !this.isMicMuted) {
      this.inputAnalyser.getByteFrequencyData(this.inputBins);
      for (let i = 0; i < this.inputBins.length; i++) {
        inputSum += this.inputBins[i];
      }
    } else {
      this.inputBins.fill(0);
    }

    if (this.outputAnalyser && this.activeSources.size > 0) {
      this.outputAnalyser.getByteFrequencyData(this.outputBins);
      for (let i = 0; i < this.outputBins.length; i++) {
        outputSum += this.outputBins[i];
      }
    } else if (this.browserSpeaking) {
      // Smooth harmonic envelope for browser SpeechSynthesis playback
      const t = performance.now() * 0.009;
      for (let i = 0; i < this.outputBins.length; i++) {
        const wave = Math.abs(Math.sin(t + i * 0.35)) * 120 + Math.abs(Math.cos(t * 1.7 + i * 0.2)) * 60;
        this.outputBins[i] = Math.min(255, Math.round(wave * (0.4 + this.volume * 0.6)));
        outputSum += this.outputBins[i];
      }
    } else {
      this.outputBins.fill(0);
    }

    const inputLevel = inputSum / (this.inputBins.length * 255);
    const outputLevel = outputSum / (this.outputBins.length * 255);
    const isOutputActive =
      this.activeSources.size > 0 || this.browserSpeaking || outputLevel > 0.02;

    return {
      inputLevel,
      outputLevel,
      bins: isOutputActive ? this.outputBins : this.inputBins,
      isOutputActive,
    };
  }

  dispose(): void {
    this.stopMic();
    this.stopOutput();
    if (this.outputCtx) {
      void this.outputCtx.close();
      this.outputCtx = null;
    }
  }
}
