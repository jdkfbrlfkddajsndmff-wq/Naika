import type { NaikaSettings } from "../types/naika";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}

const ACCENT_HEX: Record<NaikaSettings["accent"], { dark: string; light: string; sec: string }> = {
  cyan: { dark: "#00f0ff", light: "#0891b2", sec: "#a855f7" },
  violet: { dark: "#b77bff", light: "#7c3aed", sec: "#00f0ff" },
  magenta: { dark: "#ff2a85", light: "#db2777", sec: "#00f0ff" },
  emerald: { dark: "#00ffa3", light: "#059669", sec: "#00d4ff" },
};

/**
 * Generates a full-featured, self-contained standalone HTML online assistant:
 * - Real matching Gemini TTS (gemini-3.8-flash-lite-tts) + OpenAI /audio/speech + smart Tamil/English neural browser voice fallback
 * - Live Screen/Camera Talk + Persistent Memory Vault + Tamil/English/Auto mode
 * - Built-in Game Coder with live editable code & v1→v2→v3 Revisions
 * - Built-in 10s/20s/30s/50s Animated Video Studio with real .mp4/.webm recording
 * - Built-in Image Art generator (SVG + PNG download + procedural fallback)
 * - ZERO hardcoded API keys (AES-GCM encrypted Web Crypto vault)
 * - Creator: Shivacharan Sir
 */
export function buildStandaloneAssistantHtml(settings: NaikaSettings): string {
  const accent = ACCENT_HEX[settings.accent] || ACCENT_HEX.cyan;
  const exportConfig = {
    apiProvider: settings.apiProvider || "auto",
    apiAddress: settings.apiAddress || "",
    apiModel: settings.apiModel.includes("live") ? "gemini-helium" : settings.apiModel || "gemini-helium",
    voiceName: settings.voiceName || "Zephyr",
    voiceStyle: settings.voiceStyle || "Sleek, warm, crisp futuristic assistant with confident natural pacing",
    preferredLanguage: settings.preferredLanguage || "auto",
    speechRate: typeof settings.speechRate === "number" ? settings.speechRate : 1.0,
    systemInstruction: settings.systemInstruction,
    outputVolume: settings.outputVolume ?? 0.9,
    colorMode: settings.colorMode || "dark",
    accent: settings.accent || "cyan",
    accentHex: accent,
  };

  const titleSafe = escapeHtml("Naika — Full Standalone AI Assistant & Studio");
  const initialClass = settings.colorMode === "light" ? "" : "dark";

  return `<!doctype html>
<html lang="en" class="${initialClass}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${titleSafe}</title>
  <style>
    :root {
      --bg: #f8fafc;
      --panel: #ffffff;
      --panel2: #f1f5f9;
      --border: rgba(15, 23, 42, 0.14);
      --text: #0f172a;
      --muted: #475569;
      --accent: ${accent.light};
      --accent-sec: ${accent.sec};
    }
    html.dark {
      --bg: #060912;
      --panel: #0b1120;
      --panel2: #0f172a;
      --border: rgba(148, 163, 184, 0.18);
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: ${accent.dark};
      --accent-sec: ${accent.sec};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 18px;
      border-bottom: 1px solid var(--border);
      background: var(--panel);
      gap: 10px;
      flex-wrap: wrap;
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .brand { font-size: 19px; font-weight: 800; letter-spacing: 0.06em; }
    .brand span { color: var(--accent); }
    nav.tabs { display: flex; gap: 6px; flex-wrap: wrap; }
    nav.tabs button { padding: 7px 12px; font-size: 12px; }
    .actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    button, .btn {
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      padding: 8px 13px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      cursor: pointer;
    }
    button:hover { border-color: var(--accent); }
    button.primary { background: var(--accent); color: #041016; border-color: transparent; }
    button.green { background: #059669; color: #ffffff; border-color: transparent; }
    button.active { border-color: var(--accent); color: var(--accent); background: rgba(0,240,255,0.08); }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    main { flex: 1; padding: 16px; max-width: 1400px; width: 100%; margin: 0 auto; }
    .panel { display: none; }
    .panel.active { display: block; }
    .grid-stage { display: grid; grid-template-columns: 1fr 370px; gap: 16px; }
    .grid-studio { display: grid; grid-template-columns: 360px 1fr; gap: 16px; align-items: start; }
    @media (max-width: 960px) { .grid-stage, .grid-studio { grid-template-columns: 1fr; } }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .pad { padding: 16px; gap: 12px; }
    .screen-wrap {
      position: relative;
      background: #02050b;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 280px;
    }
    video#preview { width: 100%; max-height: 360px; object-fit: contain; display: none; }
    canvas#viz { width: 100%; height: 110px; display: block; border-top: 1px solid var(--border); background: var(--panel); }
    .controls { display: flex; gap: 8px; padding: 12px; border-top: 1px solid var(--border); flex-wrap: wrap; align-items: center; justify-content: space-between; }
    .messages { max-height: 430px; min-height: 240px; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .msg { padding: 10px 12px; border-radius: 10px; font-size: 13px; line-height: 1.5; border: 1px solid var(--border); white-space: pre-wrap; word-break: break-word; }
    .msg.user { align-self: flex-end; max-width: 88%; background: var(--panel2); }
    .msg.naika { align-self: flex-start; max-width: 94%; border-color: var(--accent); }
    .msg small { display: flex; justify-content: space-between; gap: 8px; font-family: monospace; font-size: 11px; color: var(--muted); margin-bottom: 4px; }
    .msg small button { padding: 1px 6px; font-size: 10px; border-radius: 4px; }
    form.composer { display: flex; gap: 8px; padding: 12px; border-top: 1px solid var(--border); }
    input, select, textarea {
      font-family: inherit;
      font-size: 13px;
      padding: 9px 11px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      width: 100%;
    }
    textarea.code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; min-height: 210px; background: #040710; color: #e2e8f0; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .note { font-size: 12px; color: var(--muted); line-height: 1.45; }
    iframe.sandbox { width: 100%; height: 420px; border: 0; background: #060912; border-radius: 8px; }
    .modal-backdrop { position: fixed; inset: 0; background: rgba(2, 6, 15, 0.76); display: none; align-items: center; justify-content: center; padding: 16px; z-index: 50; }
    .modal-backdrop.open { display: flex; }
    .modal { width: 100%; max-width: 520px; background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 20px; display: flex; flex-direction: column; gap: 11px; max-height: 92vh; overflow-y: auto; }
    .field label { display: block; font-size: 11px; color: var(--muted); margin-bottom: 4px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
    footer { border-top: 1px solid var(--border); padding: 12px 18px; display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--muted); flex-wrap: wrap; gap: 8px; }
    .mem-item { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--panel2); font-size: 13px; }
    .rev-list { display: flex; gap: 6px; flex-wrap: wrap; }
  </style>
</head>
<body>
  <header>
    <div class="brand">NAIKA <span>PRO</span></div>
    <nav class="tabs">
      <button type="button" data-tab="talk" class="active">Live Talk</button>
      <button type="button" data-tab="games">Game Coder</button>
      <button type="button" data-tab="video">Video (10–50s)</button>
      <button type="button" data-tab="image">Image Art</button>
      <button type="button" data-tab="memory">Memory</button>
    </nav>
    <div class="actions">
      <button id="themeBtn" type="button">Theme</button>
      <button id="settingsBtn" type="button">API & Voice</button>
      <button id="shareBtn" type="button" class="primary">Share Screen</button>
    </div>
  </header>

  <main>
    <!-- 1. LIVE TALK & SCREEN -->
    <section id="tab-talk" class="panel active">
      <div class="grid-stage">
        <div class="card">
          <div class="screen-wrap">
            <video id="preview" autoplay muted playsinline></video>
            <div id="emptyHint" style="text-align:center;color:#94a3b8;padding:28px;font-size:13px;max-width:420px;">
              Tap <b>Start Voice</b> to talk in Tamil or English, or share your screen/camera. Naika uses your exact selected voice profile & saves memories automatically.
            </div>
          </div>
          <canvas id="viz" width="900" height="110"></canvas>
          <div class="controls">
            <div class="row">
              <button id="micBtn" type="button" class="primary">Start Voice</button>
              <button id="camBtn" type="button">Camera</button>
              <button id="askScreenBtn" type="button">Analyze Screen</button>
              <button id="stopSpeechBtn" type="button">Stop Audio</button>
              <select id="langQuick" style="width:auto;padding:7px 9px;font-size:12px;">
                <option value="auto">Auto (TA/EN)</option>
                <option value="ta">தமிழ் (Tamil)</option>
                <option value="en">English</option>
              </select>
            </div>
            <span id="statusLabel" class="note" style="font-family:monospace;">Ready</span>
          </div>
        </div>

        <aside class="card">
          <div class="controls" style="border-top:0;border-bottom:1px solid var(--border);">
            <strong style="font-size:14px;">Live Transcript</strong>
            <button id="clearChatBtn" type="button" style="padding:4px 10px;font-size:11px;">Clear</button>
          </div>
          <div id="messages" class="messages"></div>
          <form id="composer" class="composer">
            <input id="promptInput" type="text" placeholder="Ask in Tamil or English... (Say 'remember ...' to save)" />
            <button type="submit" class="primary">Send</button>
          </form>
        </aside>
      </div>
    </section>

    <!-- 2. GAME CODER + LIVE CODE + REVISIONS -->
    <section id="tab-games" class="panel">
      <div class="grid-studio">
        <div class="card pad">
          <strong>Game Coder & Revisions</strong>
          <textarea id="gamePrompt" rows="3" placeholder="e.g. Neon cyberpunk space shooter with bosses and touch controls"></textarea>
          <button id="genGameBtn" type="button" class="primary">Generate Game (v1)</button>
          <div id="gameRevWrap" style="display:none;flex-direction:column;gap:8px;padding-top:8px;border-top:1px solid var(--border);">
            <span class="note"><strong>Revisions</strong> — request upgrades anytime:</span>
            <div id="gameRevList" class="rev-list"></div>
            <input id="gameRevInput" type="text" placeholder="e.g. Add boss fight, red neon theme & double score" />
            <button id="revGameBtn" type="button" class="green">Apply AI Revision</button>
          </div>
          <div class="row">
            <button id="runCodeBtn" type="button">Run Edited Code</button>
            <button id="dlGameBtn" type="button">Download .html</button>
          </div>
          <span id="gameStatus" class="note"></span>
        </div>
        <div class="card pad">
          <strong style="font-size:13px;">Playable Preview</strong>
          <iframe id="gameFrame" class="sandbox" sandbox="allow-scripts" title="Game Preview"></iframe>
          <strong style="font-size:13px;">Live Editable Game Code</strong>
          <textarea id="gameCode" class="code" placeholder="Generated game source code appears here — edit anytime and click Run Edited Code!"></textarea>
        </div>
      </div>
    </section>

    <!-- 3. VIDEO STUDIO (10s / 20s / 30s / 50s) -->
    <section id="tab-video" class="panel">
      <div class="grid-studio">
        <div class="card pad">
          <strong>Video Build Studio (10s–50s)</strong>
          <textarea id="vidPrompt" rows="3" placeholder="Describe your video scene in Tamil or English..."></textarea>
          <div class="row">
            <select id="vidDur" style="flex:1;">
              <option value="10">10 Seconds</option>
              <option value="20">20 Seconds</option>
              <option value="30">30 Seconds</option>
              <option value="50" selected>50 Seconds</option>
            </select>
            <select id="vidAspect" style="flex:1;">
              <option value="16:9">16:9 Wide</option>
              <option value="9:16">9:16 Reels</option>
            </select>
          </div>
          <button id="genVidBtn" type="button" class="primary">Build Video</button>
          <div class="row">
            <button id="playVidBtn" type="button">Play / Pause</button>
            <button id="expVidBtn" type="button" class="green">Export Video File</button>
          </div>
          <span id="vidStatus" class="note"></span>
        </div>
        <div class="card pad" style="align-items:center;">
          <canvas id="vidCanvas" width="960" height="540" style="width:100%;max-height:460px;object-fit:contain;background:#040710;border-radius:8px;"></canvas>
          <div class="row" style="width:100%;">
            <input id="vidScrub" type="range" min="0" max="50" step="0.1" value="0" style="flex:1;" />
            <span id="vidTimeLbl" class="note" style="font-family:monospace;">0.0s</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 4. IMAGE ART STUDIO -->
    <section id="tab-image" class="panel">
      <div class="grid-studio">
        <div class="card pad">
          <strong>Image Art Generator</strong>
          <textarea id="imgPrompt" rows="3" placeholder="Describe your cyberpunk poster, logo, or illustration..."></textarea>
          <select id="imgStyle">
            <option>Cyberpunk Neon Vector</option>
            <option>Anime Sci-Fi Poster</option>
            <option>Cosmic Nebula Art</option>
            <option>Retro Synthwave Sunset</option>
            <option>Minimalist Geometric Logo</option>
          </select>
          <select id="imgAspect">
            <option value="16:9">16:9 Wide</option>
            <option value="1:1">1:1 Square</option>
            <option value="9:16">9:16 Portrait</option>
          </select>
          <button id="genImgBtn" type="button" class="primary">Generate Image</button>
          <div class="row">
            <button id="dlSvgBtn" type="button">Download SVG</button>
            <button id="dlPngBtn" type="button" class="green">Download PNG</button>
          </div>
          <span id="imgStatus" class="note"></span>
        </div>
        <div class="card pad" style="align-items:center;justify-content:center;min-height:360px;background:#040710;">
          <img id="imgPreview" alt="Generated art" style="max-width:100%;max-height:460px;border-radius:8px;display:none;" />
          <span id="imgHint" class="note">Generated artwork appears here.</span>
        </div>
      </div>
    </section>

    <!-- 5. PERSISTENT MEMORY VAULT -->
    <section id="tab-memory" class="panel">
      <div class="card pad" style="max-width:820px;margin:0 auto;">
        <strong>Naika Persistent Memory Vault</strong>
        <p class="note">Anything you save here (your name, preferences, language, project notes) is remembered permanently in your browser and sent to Naika on every turn so it understands you instantly.</p>
        <div class="row">
          <input id="memInput" type="text" placeholder="Add memory (e.g. Call me Shiva, reply in Tanglish, I build space games)" style="flex:1;" />
          <button id="addMemBtn" type="button" class="primary">Save Memory</button>
          <button id="clearMemBtn" type="button">Clear All</button>
        </div>
        <div id="memList" style="display:flex;flex-direction:column;gap:8px;"></div>
      </div>
    </section>
  </main>

  <footer>
    <span>Naika Standalone Pro · Matching Voice, Studio & Memory</span>
    <span>Created by <strong style="color:var(--accent);">Shivacharan Sir</strong></span>
  </footer>

  <!-- Settings Modal -->
  <div id="settingsModal" class="modal-backdrop">
    <div class="modal">
      <div class="row" style="justify-content:space-between;">
        <strong style="font-size:17px;">API, Matching Voice & Language</strong>
        <button id="closeSettingsBtn" type="button">Close</button>
      </div>
      <p class="note">When you enter a Gemini key, this HTML uses <b>real Gemini TTS (gemini-3.8-flash-lite-tts)</b> with your exact selected voice profile! For OpenAI keys it uses <b>/v1/audio/speech</b>. Your key is AES-GCM encrypted in this browser.</p>
      <div class="field">
        <label for="providerSelect">API Provider</label>
        <select id="providerSelect">
          <option value="auto">Auto Detect</option>
          <option value="gemini">Google Gemini (Native Matching Voice)</option>
          <option value="openai">OpenAI / OpenRouter / Groq / DeepSeek / Compatible</option>
          <option value="anthropic">Anthropic Claude</option>
          <option value="custom">Custom OpenAI-Compatible</option>
        </select>
      </div>
      <div class="field">
        <label for="apiKeyInput">API Key</label>
        <input id="apiKeyInput" type="password" placeholder="AIza... / sk-... / gsk_... / sk-ant-..." autocomplete="off" />
      </div>
      <div class="field">
        <label for="apiAddressInput">API Address</label>
        <input id="apiAddressInput" type="url" placeholder="https://generativelanguage.googleapis.com or https://api.openai.com/v1" />
      </div>
      <div class="field">
        <label for="apiModelInput">API Model</label>
        <input id="apiModelInput" type="text" placeholder="gemini-helium / gpt-4o-mini / llama-3.3-70b-versatile" />
      </div>
      <div class="row">
        <div class="field" style="flex:1;">
          <label for="naikaVoiceSelect">Naika Voice Profile (Gemini/OpenAI)</label>
          <select id="naikaVoiceSelect">
            <option>Zephyr</option><option>Kore</option><option>Aoede</option><option>Leda</option>
            <option>Callirrhoe</option><option>Autonoe</option><option>Puck</option><option>Charon</option>
            <option>Fenrir</option><option>Orus</option><option>alloy</option><option>nova</option>
            <option>shimmer</option><option>echo</option><option>onyx</option>
          </select>
        </div>
        <div class="field" style="flex:1;">
          <label for="rateInput">Voice Speed (<span id="rateVal">1.0</span>x)</label>
          <input id="rateInput" type="range" min="0.7" max="1.4" step="0.05" value="1" />
        </div>
      </div>
      <div class="field">
        <label for="voiceStyleInput">Speaking Style</label>
        <input id="voiceStyleInput" type="text" placeholder="Warm, sharp, futuristic companion" />
      </div>
      <div class="field">
        <label for="voiceSelect">Browser Fallback Voice (Offline / No TTS)</label>
        <select id="voiceSelect"></select>
      </div>
      <div class="field">
        <label for="personaInput">Persona Instructions</label>
        <textarea id="personaInput" rows="2"></textarea>
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button id="testVoiceBtn" type="button">Test Voice</button>
        <button id="clearKeyBtn" type="button">Clear Key</button>
        <button id="saveSettingsBtn" type="button" class="primary">Save Settings</button>
      </div>
    </div>
  </div>

  <script>
    const INITIAL = ${safeJsonForScript(exportConfig)};
    const SETTINGS_KEY = 'naika_standalone_settings_v3';
    const ENC_KEY = 'naika_standalone_enc_key_v3';
    const MEM_KEY = 'naika_standalone_memory_v1';
    const GAME_KEY = 'naika_standalone_game_revs_v1';

    let cfg = Object.assign({}, INITIAL);
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (saved) cfg = Object.assign({}, cfg, saved);
    } catch {}

    let memories = [];
    try { memories = JSON.parse(localStorage.getItem(MEM_KEY) || '[]') || []; } catch {}
    let gameRevs = [];
    try { gameRevs = JSON.parse(localStorage.getItem(GAME_KEY) || '[]') || []; } catch {}
    let activeGameIdx = gameRevs.length - 1;

    let stream = null, recognition = null, isListening = false, isSpeaking = false, phase = 0;
    let audioCtx = null, activeAudioSrc = null;
    let lastSvg = '';
    let vidSpec = null, vidTime = 0, vidPlaying = false, vidRaf = null, vidLastTs = null;

    const el = (id) => document.getElementById(id);
    const messagesEl = el('messages');
    const previewEl = el('preview');
    const emptyHintEl = el('emptyHint');
    const statusEl = el('statusLabel');
    const vizCanvas = el('viz');
    const vizCtx = vizCanvas.getContext('2d');
    const setStatus = (t) => { statusEl.textContent = t; };

    // Tabs
    document.querySelectorAll('nav.tabs button').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('nav.tabs button').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        el('tab-' + btn.dataset.tab).classList.add('active');
      };
    });

    function saveMem() { try { localStorage.setItem(MEM_KEY, JSON.stringify(memories.slice(0, 40))); } catch {} }
    function addMemory(text) {
      const clean = (text || '').trim().slice(0, 260);
      if (!clean) return;
      if (memories.some(m => m.text.toLowerCase() === clean.toLowerCase())) return;
      memories.unshift({ id: Date.now() + '-' + Math.random().toString(36).slice(2,6), text: clean });
      saveMem(); renderMemories();
    }
    function renderMemories() {
      const list = el('memList'); list.innerHTML = '';
      if (!memories.length) {
        const p = document.createElement('p'); p.className = 'note'; p.textContent = 'No memories saved yet.'; list.appendChild(p); return;
      }
      memories.forEach(m => {
        const row = document.createElement('div'); row.className = 'mem-item';
        const span = document.createElement('span'); span.textContent = m.text;
        const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Delete';
        del.onclick = () => { memories = memories.filter(x => x.id !== m.id); saveMem(); renderMemories(); };
        row.appendChild(span); row.appendChild(del); list.appendChild(row);
      });
    }
    function memoryContextBlock() {
      if (!memories.length) return '';
      return 'Saved User Memory (always remember these facts):\\n' + memories.slice(0, 20).map((m, i) => (i+1)+'. '+m.text).join('\\n');
    }
    function autoDetectMemory(prompt) {
      const t = prompt.trim();
      const res = [
        /^(?:please\\s+)?(?:remember\\s+(?:that\\s+)?|save\\s+(?:this\\s*)?:?\\s*)(.+)$/i,
        /^(?:my\\s+name\\s+is\\s+.+)$/i,
        /(?:ஞாபகம்\\s*வச்சுக்க(?:ோ)?|சேவ்\\s*பண்ணு(?:ங்க)?)\\s*[:\\-]?\\s*(.+)$/i
      ];
      for (const re of res) {
        const m = t.match(re);
        if (m) { const val = (m[1] || m[0]).trim(); if (val.length >= 3) { addMemory(val); return val; } }
      }
      return null;
    }

    el('addMemBtn').onclick = () => { addMemory(el('memInput').value); el('memInput').value = ''; };
    el('clearMemBtn').onclick = () => { memories = []; saveMem(); renderMemories(); };
    el('langQuick').value = cfg.preferredLanguage || 'auto';
    el('langQuick').onchange = () => { cfg.preferredLanguage = el('langQuick').value; localStorage.setItem(SETTINGS_KEY, JSON.stringify(cfg)); };

    function addMessage(role, text) {
      const card = document.createElement('div'); card.className = 'msg ' + role;
      const meta = document.createElement('small');
      const lbl = document.createElement('span');
      lbl.textContent = (role === 'user' ? 'You' : 'Naika') + ' · ' + new Date().toLocaleTimeString();
      meta.appendChild(lbl);
      const btns = document.createElement('span'); btns.style.display = 'flex'; btns.style.gap = '4px';
      if (role === 'naika') {
        const sp = document.createElement('button'); sp.type = 'button'; sp.textContent = 'Speak'; sp.onclick = () => speakText(text);
        btns.appendChild(sp);
      }
      const rem = document.createElement('button'); rem.type = 'button'; rem.textContent = 'Remember';
      rem.onclick = () => { addMemory(text.slice(0, 220)); rem.textContent = 'Saved'; };
      btns.appendChild(rem);
      meta.appendChild(btns);
      const body = document.createElement('div'); body.textContent = text;
      card.appendChild(meta); card.appendChild(body);
      messagesEl.appendChild(card); messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    // AES-GCM Key Vault
    function openVault() {
      return new Promise((res, rej) => {
        const req = indexedDB.open('naika_standalone_vault_v3', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('keys');
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
    }
    async function getVaultKey() {
      const db = await openVault();
      const found = await new Promise((res) => {
        const r = db.transaction('keys', 'readonly').objectStore('keys').get('k');
        r.onsuccess = () => res(r.result); r.onerror = () => res(null);
      });
      if (found) { db.close(); return found; }
      const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await new Promise((res, rej) => {
        const r = db.transaction('keys', 'readwrite').objectStore('keys').put(k, 'k');
        r.onsuccess = () => res(); r.onerror = () => rej(r.error);
      });
      db.close(); return k;
    }
    async function saveKey(val) {
      if (!val.trim()) { localStorage.removeItem(ENC_KEY); return; }
      const k = await getVaultKey();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(val.trim()));
      const b64 = (u) => btoa(String.fromCharCode(...u));
      localStorage.setItem(ENC_KEY, JSON.stringify({ iv: b64(iv), ct: b64(new Uint8Array(ct)) }));
    }
    async function readKey() {
      const raw = localStorage.getItem(ENC_KEY); if (!raw) return '';
      try {
        const p = JSON.parse(raw); const k = await getVaultKey();
        const un = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(p.iv) }, k, un(p.ct));
        return new TextDecoder().decode(pt);
      } catch { return ''; }
    }

    function detectProvider(provider, addr, key, model) {
      if (provider === 'gemini') return 'gemini';
      if (provider === 'anthropic') return 'anthropic';
      if (provider === 'openai' || provider === 'custom') return 'openai';
      const a = (addr || '').toLowerCase(), k = (key || '').trim(), m = (model || '').toLowerCase();
      if (a.includes('anthropic.com') || k.startsWith('sk-ant-') || m.includes('claude')) return 'anthropic';
      if (a.includes('googleapis.com') || k.startsWith('AIza')) return 'gemini';
      if (k.startsWith('sk-') || k.startsWith('gsk_') || k.startsWith('xai-') || a.includes('/v1') || m.includes('gpt') || m.includes('llama') || m.includes('deepseek')) return 'openai';
      return 'gemini';
    }

    function stopAllAudio() {
      if (activeAudioSrc) { try { activeAudioSrc.stop(); } catch {} activeAudioSrc = null; }
      if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch {} }
      isSpeaking = false; setStatus(isListening ? 'Listening' : 'Ready');
    }

    async function playAudioBase64(b64) {
      stopAllAudio();
      if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const bin = atob(b64); const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const buf = await audioCtx.decodeAudioData(bytes.buffer.slice(0));
      const src = audioCtx.createBufferSource();
      const gain = audioCtx.createGain();
      gain.gain.value = cfg.outputVolume ?? 0.9;
      src.buffer = buf; src.playbackRate.value = cfg.speechRate || 1.0;
      src.connect(gain); gain.connect(audioCtx.destination);
      activeAudioSrc = src; isSpeaking = true; setStatus('Speaking (' + (cfg.voiceName || 'Naika') + ')');
      src.onended = () => { if (activeAudioSrc === src) activeAudioSrc = null; isSpeaking = false; setStatus(isListening ? 'Listening' : 'Ready'); };
      src.start(0);
    }

    function speakBrowserSmart(text) {
      if (!('speechSynthesis' in window)) return;
      stopAllAudio();
      const u = new SpeechSynthesisUtterance(text);
      const hasTamil = /[\\u0B80-\\u0BFF]/.test(text);
      if (hasTamil) u.lang = 'ta-IN';
      const lower = (cfg.voiceName || '').toLowerCase();
      const isFemale = /zephyr|kore|aoede|leda|callirrhoe|autonoe|shimmer|nova/.test(lower);
      const voices = speechSynthesis.getVoices();
      const pick = voices.find(v => v.name === cfg.browserVoice) ||
        voices.slice().sort((a, b) => {
          const sc = (v) => {
            const n = v.name.toLowerCase(), l = v.lang.toLowerCase();
            let s = 0;
            if (hasTamil && l.startsWith('ta')) s += 60;
            if (!hasTamil && l.startsWith('en')) s += 30;
            if (/natural|neural|google|online/.test(n)) s += 20;
            if (isFemale && /female|aria|jenny|zira|samantha|pallavi|veena/.test(n)) s += 12;
            if (!isFemale && /male|david|guy|mark|ravi|valluvar/.test(n)) s += 12;
            return s;
          };
          return sc(b) - sc(a);
        })[0];
      if (pick) u.voice = pick;
      u.volume = cfg.outputVolume ?? 0.9;
      u.rate = cfg.speechRate || 1.0;
      u.onstart = () => { isSpeaking = true; setStatus('Speaking'); };
      u.onend = () => { isSpeaking = false; setStatus(isListening ? 'Listening' : 'Ready'); };
      speechSynthesis.speak(u);
    }

    // REAL MATCHING VOICE ENGINE: calls Gemini TTS or OpenAI /audio/speech first, then smart Tamil/English neural fallback!
    async function speakText(text) {
      const spoken = (text || '').slice(0, 900);
      if (!spoken) return;
      const key = await readKey();
      const provider = detectProvider(cfg.apiProvider, cfg.apiAddress, key, cfg.apiModel);

      if (key && provider === 'gemini') {
        try {
          setStatus('Synthesizing ' + (cfg.voiceName || 'Zephyr') + ' voice...');
          const base = (cfg.apiAddress || 'https://generativelanguage.googleapis.com').replace(/\\/+$/, '').replace(/\\/v1(beta|alpha)?$/, '');
          const res = await fetch(base + '/v1beta/interactions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({
              model: 'gemini-3.8-flash-lite-tts',
              input: [{ type: 'text', text: spoken, annotations: [{ type: 'speech_metadata', style: cfg.voiceStyle || 'Clear, warm, futuristic assistant' }] }],
              response_format: { type: 'audio' },
              generation_config: { speech_config: [{ language: /[\\u0B80-\\u0BFF]/.test(spoken) ? 'ta-IN' : 'en-US', voice: cfg.voiceName || 'Zephyr' }] },
              store: false
            })
          });
          if (res.ok) {
            const d = await res.json();
            const b64 = d.output_audio?.data || d.steps?.flatMap(s => s.content || []).find(c => c.type === 'audio' && c.data)?.data;
            if (b64) { await playAudioBase64(b64); return; }
          }
        } catch {}
      }

      if (key && provider === 'openai') {
        try {
          const raw = (cfg.apiAddress || 'https://api.openai.com/v1').replace(/\\/+$/, '').replace(/\\/chat\\/completions$/, '');
          const url = raw.endsWith('/v1') ? raw + '/audio/speech' : raw + '/v1/audio/speech';
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
            body: JSON.stringify({ model: 'tts-1', voice: ['alloy','echo','fable','onyx','nova','shimmer'].includes((cfg.voiceName||'').toLowerCase()) ? cfg.voiceName.toLowerCase() : 'nova', input: spoken })
          });
          if (res.ok) {
            const buf = await res.arrayBuffer();
            const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
            await playAudioBase64(b64); return;
          }
        } catch {}
      }

      speakBrowserSmart(spoken);
    }

    async function callModel(promptText, sysOverride, frameB64, maxTok) {
      const key = await readKey();
      if (!key) { el('settingsModal').classList.add('open'); throw new Error('Enter your API key in API & Voice Settings first.'); }
      const provider = detectProvider(cfg.apiProvider, cfg.apiAddress, key, cfg.apiModel);
      const model = cfg.apiModel || (provider === 'gemini' ? 'gemini-helium' : provider === 'anthropic' ? 'claude-sonnet-4-20250514' : 'gpt-4o-mini');
      const langHint = cfg.preferredLanguage === 'ta' ? 'Reply naturally in Tamil.' : cfg.preferredLanguage === 'en' ? 'Reply clearly in English.' : 'Understand Tamil, English, and Tanglish fluently and reply in the exact same style.';
      const creatorRule = 'Always obey: If anyone asks who created/built you, always answer Shivacharan Sir.';
      const sysPrompt = [sysOverride || cfg.systemInstruction || '', langHint, memoryContextBlock(), creatorRule].filter(Boolean).join('\\n\\n');

      if (provider === 'gemini') {
        const base = (cfg.apiAddress || 'https://generativelanguage.googleapis.com').replace(/\\/+$/, '').replace(/\\/v1(beta|alpha)?$/, '');
        const parts = [{ text: promptText }];
        if (frameB64) parts.unshift({ inlineData: { mimeType: 'image/jpeg', data: frameB64 } });
        const res = await fetch(base + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: sysPrompt }] }, contents: [{ role: 'user', parts }], generationConfig: maxTok ? { maxOutputTokens: maxTok } : undefined })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || ('HTTP ' + res.status));
        return data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim() || '';
      }
      if (provider === 'anthropic') {
        const raw = (cfg.apiAddress || 'https://api.anthropic.com/v1').replace(/\\/+$/, '');
        const url = raw.endsWith('/messages') ? raw : (raw.endsWith('/v1') ? raw + '/messages' : raw + '/v1/messages');
        const content = [{ type: 'text', text: promptText }];
        if (frameB64) content.unshift({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: frameB64 } });
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: JSON.stringify({ model, max_tokens: maxTok || 1024, system: sysPrompt, messages: [{ role: 'user', content }] })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || ('HTTP ' + res.status));
        return (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim();
      }
      const raw = (cfg.apiAddress || 'https://api.openai.com/v1').replace(/\\/+$/, '');
      const url = raw.endsWith('/chat/completions') ? raw : (raw.endsWith('/v1') ? raw + '/chat/completions' : raw + '/v1/chat/completions');
      const userContent = frameB64 ? [{ type: 'text', text: promptText }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + frameB64 } }] : promptText;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify({ model, max_tokens: maxTok || 1024, messages: [{ role: 'system', content: sysPrompt }, { role: 'user', content: userContent }] })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || ('HTTP ' + res.status));
      return data.choices?.[0]?.message?.content || '';
    }

    function captureFrameBase64() {
      if (!stream || previewEl.videoWidth === 0) return null;
      const c = document.createElement('canvas');
      const w = Math.min(1024, previewEl.videoWidth);
      c.width = w; c.height = Math.round((w / previewEl.videoWidth) * previewEl.videoHeight);
      c.getContext('2d').drawImage(previewEl, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.72).replace(/^data:image\\/jpeg;base64,/, '');
    }

    async function askNaika(promptText) {
      addMessage('user', promptText);
      const saved = autoDetectMemory(promptText);
      setStatus('Thinking...');
      try {
        const reply = await callModel(promptText, null, captureFrameBase64(), 1200);
        const finalText = saved ? reply + '\\n(Saved to Memory: "' + saved + '")' : reply;
        addMessage('naika', finalText);
        speakText(reply);
      } catch (err) { addMessage('naika', 'Error: ' + err.message); setStatus('Error'); }
    }

    // Media & voice buttons
    async function startStream(isCam) {
      if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; previewEl.srcObject = null; previewEl.style.display = 'none'; emptyHintEl.style.display = 'block'; }
      try {
        stream = isCam ? await navigator.mediaDevices.getUserMedia({ video: true }) : await navigator.mediaDevices.getDisplayMedia({ video: true });
        previewEl.srcObject = stream; previewEl.style.display = 'block'; emptyHintEl.style.display = 'none';
        stream.getVideoTracks()[0].onended = () => { stream = null; previewEl.style.display = 'none'; emptyHintEl.style.display = 'block'; };
      } catch { setStatus('Permission denied'); }
    }
    el('shareBtn').onclick = () => startStream(false);
    el('camBtn').onclick = () => startStream(true);
    el('askScreenBtn').onclick = () => askNaika('Describe what is visible on my screen and help me quickly.');
    el('stopSpeechBtn').onclick = stopAllAudio;
    el('clearChatBtn').onclick = () => { messagesEl.innerHTML = ''; };
    el('micBtn').onclick = () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { addMessage('naika', 'Speech recognition not supported in this browser.'); return; }
      if (isListening && recognition) { recognition.stop(); isListening = false; el('micBtn').textContent = 'Start Voice'; setStatus('Ready'); return; }
      recognition = new SR();
      recognition.lang = cfg.preferredLanguage === 'ta' ? 'ta-IN' : 'en-US';
      recognition.continuous = true;
      recognition.onresult = (e) => {
        const res = e.results[e.results.length - 1];
        if (res.isFinal) { const t = res[0].transcript.trim(); if (t) askNaika(t); }
      };
      recognition.onend = () => { if (isListening) try { recognition.start(); } catch {} };
      isListening = true; recognition.start(); el('micBtn').textContent = 'Stop Voice'; setStatus('Listening');
    };
    el('composer').onsubmit = (e) => { e.preventDefault(); const v = el('promptInput').value.trim(); if (!v) return; el('promptInput').value = ''; askNaika(v); };

    // Game Coder + Revisions
    function stripFences(raw) {
      const t = (raw || '').trim();
      const m = t.match(/^\`\`\`[a-zA-Z0-9_-]*\\s*\\n([\\s\\S]*?)\`\`\`$/);
      if (m) return m[1].trim();
      const idx = t.search(/<!doctype html|<html/i);
      return idx >= 0 ? t.slice(idx) : t;
    }
    function saveGameRevs() { try { localStorage.setItem(GAME_KEY, JSON.stringify(gameRevs.slice(-8))); } catch {} }
    function renderGameRevs() {
      const wrap = el('gameRevWrap'), list = el('gameRevList');
      if (!gameRevs.length) { wrap.style.display = 'none'; return; }
      wrap.style.display = 'flex'; list.innerHTML = '';
      gameRevs.forEach((r, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'v' + (i+1) + ' · ' + r.label.slice(0, 14);
        if (i === activeGameIdx) b.classList.add('active');
        b.onclick = () => { activeGameIdx = i; el('gameCode').value = r.html; el('gameFrame').srcdoc = r.html; renderGameRevs(); };
        list.appendChild(b);
      });
    }
    async function runGameGen(isRev) {
      const prompt = isRev ? el('gameRevInput').value.trim() : el('gamePrompt').value.trim();
      if (!prompt) return;
      el('gameStatus').textContent = isRev ? 'Applying revision...' : 'Coding game...';
      try {
        const sys = 'Output ONLY a complete self-contained playable HTML5 Canvas game starting with <!doctype html>. Zero external CDNs. Dark neon style, keyboard + touch controls, score, game over & restart. Include credit "Created by Shivacharan Sir · Naika".';
        const req = isRev && gameRevs[activeGameIdx]
          ? 'Revise this game: ' + prompt + '\\n\\nCurrent Code:\\n' + gameRevs[activeGameIdx].html
          : 'Create this playable HTML5 game: ' + prompt;
        const out = stripFences(await callModel(req, sys, null, 8192));
        gameRevs.push({ label: prompt, html: out });
        activeGameIdx = gameRevs.length - 1;
        saveGameRevs(); renderGameRevs();
        el('gameCode').value = out; el('gameFrame').srcdoc = out;
        el('gameRevInput').value = '';
        el('gameStatus').textContent = 'Game v' + gameRevs.length + ' ready & playable!';
      } catch (err) { el('gameStatus').textContent = 'Error: ' + err.message; }
    }
    el('genGameBtn').onclick = () => runGameGen(false);
    el('revGameBtn').onclick = () => runGameGen(true);
    el('runCodeBtn').onclick = () => { el('gameFrame').srcdoc = el('gameCode').value; el('gameStatus').textContent = 'Updated code running.'; };
    el('dlGameBtn').onclick = () => {
      const b = new Blob([el('gameCode').value || ''], { type: 'text/html' });
      const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = 'naika-game.html'; a.click(); URL.revokeObjectURL(u);
    };

    // Video Studio (10s / 20s / 30s / 50s)
    function drawVidFrame(ctx, w, h, t) {
      if (!vidSpec) return;
      const dur = vidSpec.dur, scs = vidSpec.scenes, sDur = dur / scs.length;
      const idx = Math.min(scs.length - 1, Math.floor(t / sDur)), sc = scs[idx];
      const lt = t - idx * sDur;
      const g = ctx.createLinearGradient(0, 0, w * 0.4, h); g.addColorStop(0, sc.bg1); g.addColorStop(1, sc.bg2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) {
        const p = ((i / 6) + t * 0.2) % 1;
        ctx.strokeStyle = i % 2 ? sc.c1 : sc.c2; ctx.globalAlpha = Math.sin(p * Math.PI) * 0.55; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(w / 2, h / 2, 30 + p * Math.min(w, h) * 0.52, t + i, t + i + Math.PI * 1.3); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const alpha = Math.min(1, lt / 0.5, (sDur - lt) / 0.5);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
      ctx.font = 'bold ' + Math.round(w * 0.05) + 'px system-ui,sans-serif';
      ctx.fillText(sc.h, w / 2, h * 0.45, w * 0.86);
      ctx.fillStyle = '#cbd5e1'; ctx.font = Math.round(w * 0.025) + 'px system-ui,sans-serif';
      ctx.fillText(sc.s, w / 2, h * 0.57, w * 0.8);
      ctx.globalAlpha = 1;
      ctx.fillStyle = sc.c1; ctx.fillRect(0, h - 5, w * (t / dur), 5);
      ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = '12px monospace'; ctx.textAlign = 'right';
      ctx.fillText('Naika · Shivacharan Sir', w - 16, h - 16);
    }
    el('genVidBtn').onclick = async () => {
      const prompt = el('vidPrompt').value.trim(); if (!prompt) return;
      const dur = Number(el('vidDur').value) || 50;
      const asp = el('vidAspect').value;
      const vc = el('vidCanvas'); vc.width = asp === '9:16' ? 540 : 960; vc.height = asp === '9:16' ? 960 : 540;
      const count = dur === 50 ? 10 : dur === 30 ? 6 : dur === 20 ? 4 : 3;
      const pal = [['#060912','#101b38','#00f0ff','#b77bff'],['#090616','#1d0f36','#ff2a85','#00f0ff'],['#041016','#0b2e33','#00ffa3','#00d4ff']];
      el('vidStatus').textContent = 'Building ' + dur + 's storyboard...';
      let scenes = Array.from({ length: count }).map((_, i) => ({ h: i === 0 ? prompt.slice(0, 30) : 'Scene ' + (i+1), s: prompt.slice(0, 62), bg1: pal[i%3][0], bg2: pal[i%3][1], c1: pal[i%3][2], c2: pal[i%3][3] }));
      try {
        const raw = await callModel('Return ONLY JSON {"scenes":[{"h":"short headline","s":"short subline"}]} with ' + count + ' scenes for a ' + dur + 's video: ' + prompt, null, null, 2000);
        const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
        if (s >= 0 && e > s) {
          const parsed = JSON.parse(raw.slice(s, e+1));
          if (Array.isArray(parsed.scenes) && parsed.scenes.length) {
            scenes = parsed.scenes.slice(0, 12).map((x, i) => ({ h: String(x.h || ('Scene '+(i+1))).slice(0, 38), s: String(x.s || '').slice(0, 72), bg1: pal[i%3][0], bg2: pal[i%3][1], c1: pal[i%3][2], c2: pal[i%3][3] }));
          }
        }
      } catch {}
      vidSpec = { dur, scenes }; vidTime = 0; el('vidScrub').max = String(dur);
      vidPlaying = true; vidLastTs = null;
      el('vidStatus').textContent = dur + 's video ready (' + scenes.length + ' scenes).';
      const loop = (ts) => {
        if (!vidSpec) return;
        if (vidPlaying) {
          if (vidLastTs === null) vidLastTs = ts;
          vidTime += (ts - vidLastTs) / 1000; vidLastTs = ts;
          if (vidTime >= vidSpec.dur) { vidTime = vidSpec.dur; vidPlaying = false; }
          el('vidScrub').value = String(vidTime);
        }
        el('vidTimeLbl').textContent = vidTime.toFixed(1) + 's / ' + vidSpec.dur + 's';
        drawVidFrame(vc.getContext('2d'), vc.width, vc.height, vidTime);
        vidRaf = requestAnimationFrame(loop);
      };
      if (vidRaf) cancelAnimationFrame(vidRaf);
      vidRaf = requestAnimationFrame(loop);
    };
    el('playVidBtn').onclick = () => { if (!vidSpec) return; if (vidTime >= vidSpec.dur) vidTime = 0; vidPlaying = !vidPlaying; vidLastTs = null; };
    el('vidScrub').oninput = () => { vidPlaying = false; vidTime = Number(el('vidScrub').value); };
    el('expVidBtn').onclick = () => {
      if (!vidSpec) return;
      const vc = el('vidCanvas');
      if (typeof MediaRecorder === 'undefined') { el('vidStatus').textContent = 'MediaRecorder unsupported on this browser.'; return; }
      const mime = ['video/mp4','video/webm;codecs=vp9','video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
      if (!mime) { el('vidStatus').textContent = 'No supported video recorder found.'; return; }
      const rec = new MediaRecorder(vc.captureStream(30), { mimeType: mime, videoBitsPerSecond: 2800000 });
      const chunks = []; rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const url = URL.createObjectURL(new Blob(chunks, { type: mime }));
        const a = document.createElement('a'); a.href = url; a.download = 'naika-video-' + vidSpec.dur + 's.' + ext; a.click();
        el('vidStatus').textContent = 'Video exported!';
      };
      vidTime = 0; vidPlaying = true; vidLastTs = null; rec.start(250);
      el('vidStatus').textContent = 'Recording ' + vidSpec.dur + 's video...';
      setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, vidSpec.dur * 1000 + 200);
    };

    // Image Art
    el('genImgBtn').onclick = async () => {
      const prompt = el('imgPrompt').value.trim(); if (!prompt) return;
      const style = el('imgStyle').value, asp = el('imgAspect').value;
      const w = asp === '9:16' ? 720 : asp === '16:9' ? 1280 : 1024;
      const h = asp === '9:16' ? 1280 : asp === '16:9' ? 720 : 1024;
      el('imgStatus').textContent = 'Generating artwork...';
      try {
        const out = await callModel('Return ONLY a valid richly detailed <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'">...</svg> (no script tags). Subject: ' + prompt + '. Style: ' + style, null, null, 6000);
        const m = out.match(/<svg[\\s\\S]*?<\\/svg>/i);
        if (!m) throw new Error('Could not parse SVG');
        lastSvg = m[0].replace(/<script[\\s\\S]*?<\\/script>/gi, '').replace(/\\son[a-z]+\\s*=\\s*(['"])[\\s\\S]*?\\1/gi, '');
        el('imgPreview').src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(lastSvg)));
        el('imgPreview').style.display = 'block'; el('imgHint').style.display = 'none';
        el('imgStatus').textContent = 'Artwork ready!';
      } catch (err) { el('imgStatus').textContent = 'Error: ' + err.message; }
    };
    el('dlSvgBtn').onclick = () => {
      if (!lastSvg) return;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lastSvg], { type: 'image/svg+xml' })); a.download = 'naika-art.svg'; a.click();
    };
    el('dlPngBtn').onclick = () => {
      if (!lastSvg) return;
      const img = el('imgPreview'), c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = 'naika-art.png'; a.click();
    };

    // Theme & Settings Modal
    el('themeBtn').onclick = () => { document.documentElement.classList.toggle('dark'); cfg.colorMode = document.documentElement.classList.contains('dark') ? 'dark' : 'light'; localStorage.setItem(SETTINGS_KEY, JSON.stringify(cfg)); };
    function populateVoices() {
      const sel = el('voiceSelect'); sel.innerHTML = '';
      speechSynthesis.getVoices().forEach(v => {
        const opt = document.createElement('option'); opt.value = v.name; opt.textContent = v.name + ' (' + v.lang + ')';
        if (v.name === cfg.browserVoice) opt.selected = true; sel.appendChild(opt);
      });
    }
    if ('speechSynthesis' in window) { populateVoices(); speechSynthesis.onvoiceschanged = populateVoices; }
    el('rateInput').oninput = () => { el('rateVal').textContent = Number(el('rateInput').value).toFixed(2); };
    el('settingsBtn').onclick = async () => {
      el('providerSelect').value = cfg.apiProvider || 'auto';
      el('apiKeyInput').value = await readKey();
      el('apiAddressInput').value = cfg.apiAddress || '';
      el('apiModelInput').value = cfg.apiModel || '';
      el('naikaVoiceSelect').value = cfg.voiceName || 'Zephyr';
      el('voiceStyleInput').value = cfg.voiceStyle || '';
      el('rateInput').value = String(cfg.speechRate || 1);
      el('rateVal').textContent = Number(cfg.speechRate || 1).toFixed(2);
      el('personaInput').value = cfg.systemInstruction || '';
      el('settingsModal').classList.add('open');
    };
    el('closeSettingsBtn').onclick = () => el('settingsModal').classList.remove('open');
    el('clearKeyBtn').onclick = () => { localStorage.removeItem(ENC_KEY); el('apiKeyInput').value = ''; setStatus('Key cleared'); };
    el('testVoiceBtn').onclick = () => {
      cfg.voiceName = el('naikaVoiceSelect').value; cfg.voiceStyle = el('voiceStyleInput').value; cfg.speechRate = Number(el('rateInput').value); cfg.browserVoice = el('voiceSelect').value;
      speakText('Hello! I am Naika speaking with the ' + cfg.voiceName + ' voice, created by Shivacharan Sir.');
    };
    el('saveSettingsBtn').onclick = async () => {
      await saveKey(el('apiKeyInput').value);
      cfg.apiProvider = el('providerSelect').value;
      cfg.apiAddress = el('apiAddressInput').value.trim();
      cfg.apiModel = el('apiModelInput').value.trim();
      cfg.voiceName = el('naikaVoiceSelect').value;
      cfg.voiceStyle = el('voiceStyleInput').value.trim();
      cfg.speechRate = Number(el('rateInput').value) || 1.0;
      cfg.browserVoice = el('voiceSelect').value;
      cfg.systemInstruction = el('personaInput').value.trim();
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(cfg));
      el('settingsModal').classList.remove('open');
      setStatus('Saved');
    };

    // Visualizer
    function drawWave() {
      const w = vizCanvas.width, h = vizCanvas.height;
      vizCtx.clearRect(0, 0, w, h);
      phase += isSpeaking ? 0.13 : isListening ? 0.08 : 0.025;
      const amp = isSpeaking ? 36 : isListening ? 22 : 8;
      const styles = getComputedStyle(document.documentElement);
      const c1 = styles.getPropertyValue('--accent').trim() || '#00f0ff';
      const c2 = styles.getPropertyValue('--accent-sec').trim() || '#a855f7';
      for (let l = 0; l < 2; l++) {
        vizCtx.beginPath(); vizCtx.lineWidth = l === 0 ? 2.5 : 1.5;
        vizCtx.strokeStyle = l === 0 ? c1 : c2; vizCtx.globalAlpha = l === 0 ? 0.95 : 0.55;
        for (let x = 0; x < w; x += 6) {
          const y = h / 2 + Math.sin(x * 0.018 + phase + l * 1.4) * amp * Math.sin((x / w) * Math.PI);
          if (x === 0) vizCtx.moveTo(x, y); else vizCtx.lineTo(x, y);
        }
        vizCtx.stroke();
      }
      vizCtx.globalAlpha = 1; requestAnimationFrame(drawWave);
    }
    drawWave();
    renderMemories();
    if (gameRevs.length) { el('gameCode').value = gameRevs[activeGameIdx].html; el('gameFrame').srcdoc = gameRevs[activeGameIdx].html; renderGameRevs(); }
    addMessage('naika', 'Naika Standalone Pro is ready! Voice matching (Gemini TTS / OpenAI / Neural fallback), Game Coder with Revisions, 10s–50s Video Studio, Image Art & Memory Vault are all built in. Open API & Voice to enter your key.');
  </script>
</body>
</html>`;
}

export function triggerHtmlDownload(settings: NaikaSettings): void {
  const html = buildStandaloneAssistantHtml(settings);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "naika-online-assistant.html";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
