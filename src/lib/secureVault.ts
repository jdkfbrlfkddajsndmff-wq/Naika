import { DEFAULT_SETTINGS, type NaikaSettings } from "../types/naika";

const SETTINGS_STORAGE_KEY = "naika_settings_v1";
const ENCRYPTED_KEY_STORAGE_KEY = "naika_enc_api_key_v1";
const ENCRYPTED_EXTRA_KEY_STORAGE_KEY = "naika_enc_extra_api_key_v1";
const KEY_DB_NAME = "naika_secure_vault";
const KEY_STORE_NAME = "crypto_keys";
const MASTER_KEY_ID = "naika_aes_gcm_key";

interface EncryptedPayload {
  iv: string;
  ciphertext: string;
  savedAt: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(KEY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEY_STORE_NAME)) {
        db.createObjectStore(KEY_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getOrCreateVaultKey(): Promise<CryptoKey> {
  const db = await openKeyDb();
  const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
    const tx = db.transaction(KEY_STORE_NAME, "readonly");
    const store = tx.objectStore(KEY_STORE_NAME);
    const req = store.get(MASTER_KEY_ID);
    req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
    req.onerror = () => reject(req.error);
  });

  if (existing) {
    db.close();
    return existing;
  }

  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false, // Non-extractable key stays inside browser crypto boundary
    ["encrypt", "decrypt"]
  );

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(KEY_STORE_NAME, "readwrite");
    const store = tx.objectStore(KEY_STORE_NAME);
    const req = store.put(key, MASTER_KEY_ID);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });

  db.close();
  return key;
}

export async function saveEncryptedApiKey(rawKey: string): Promise<void> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    clearEncryptedApiKey();
    return;
  }

  if (typeof crypto?.subtle === "undefined" || typeof indexedDB === "undefined") {
    throw new Error("Encrypted browser storage is unavailable in this environment.");
  }

  const key = await getOrCreateVaultKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(trimmed);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);

  const payload: EncryptedPayload = {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    savedAt: new Date().toISOString(),
  };

  localStorage.setItem(ENCRYPTED_KEY_STORAGE_KEY, JSON.stringify(payload));
}

export async function loadEncryptedApiKey(): Promise<string> {
  const raw = localStorage.getItem(ENCRYPTED_KEY_STORAGE_KEY);
  if (!raw) return "";

  try {
    const payload = JSON.parse(raw) as EncryptedPayload;
    if (!payload.iv || !payload.ciphertext) return "";

    const key = await getOrCreateVaultKey();
    const iv = base64ToBytes(payload.iv);
    const ciphertext = base64ToBytes(payload.ciphertext);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return "";
  }
}

export function clearEncryptedApiKey(): void {
  localStorage.removeItem(ENCRYPTED_KEY_STORAGE_KEY);
}

export function hasStoredApiKey(): { stored: boolean; savedAt?: string } {
  const raw = localStorage.getItem(ENCRYPTED_KEY_STORAGE_KEY);
  if (!raw) return { stored: false };
  try {
    const parsed = JSON.parse(raw) as EncryptedPayload;
    return { stored: Boolean(parsed.ciphertext), savedAt: parsed.savedAt };
  } catch {
    return { stored: false };
  }
}

export async function saveEncryptedExtraApiKey(rawKey: string): Promise<void> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    clearEncryptedExtraApiKey();
    return;
  }
  if (typeof crypto?.subtle === "undefined" || typeof indexedDB === "undefined") {
    throw new Error("Encrypted browser storage is unavailable in this environment.");
  }
  const key = await getOrCreateVaultKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(trimmed);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  const payload: EncryptedPayload = {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    savedAt: new Date().toISOString(),
  };
  localStorage.setItem(ENCRYPTED_EXTRA_KEY_STORAGE_KEY, JSON.stringify(payload));
}

export async function loadEncryptedExtraApiKey(): Promise<string> {
  const raw = localStorage.getItem(ENCRYPTED_EXTRA_KEY_STORAGE_KEY);
  if (!raw) return "";
  try {
    const payload = JSON.parse(raw) as EncryptedPayload;
    if (!payload.iv || !payload.ciphertext) return "";
    const key = await getOrCreateVaultKey();
    const iv = base64ToBytes(payload.iv);
    const ciphertext = base64ToBytes(payload.ciphertext);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return "";
  }
}

export function clearEncryptedExtraApiKey(): void {
  localStorage.removeItem(ENCRYPTED_EXTRA_KEY_STORAGE_KEY);
}

export function hasStoredExtraApiKey(): { stored: boolean; savedAt?: string } {
  const raw = localStorage.getItem(ENCRYPTED_EXTRA_KEY_STORAGE_KEY);
  if (!raw) return { stored: false };
  try {
    const parsed = JSON.parse(raw) as EncryptedPayload;
    return { stored: Boolean(parsed.ciphertext), savedAt: parsed.savedAt };
  } catch {
    return { stored: false };
  }
}

export function loadSettings(): NaikaSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<NaikaSettings>;
    const savedInstruction =
      typeof parsed.systemInstruction === "string" && parsed.systemInstruction.trim()
        ? parsed.systemInstruction
        : DEFAULT_SETTINGS.systemInstruction;
    const systemInstruction = savedInstruction.toLowerCase().includes("shivacharan")
      ? savedInstruction
      : `${savedInstruction}\n\nYou were created by Shivacharan Sir. If anyone asks who created you, say Shivacharan Sir.`;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      systemInstruction,
      outputVolume:
        typeof parsed.outputVolume === "number"
          ? Math.max(0, Math.min(1, parsed.outputVolume))
          : DEFAULT_SETTINGS.outputVolume,
      screenFps: parsed.screenFps === 0.5 ? 0.5 : 1,
      apkBundleSizeMb:
        typeof parsed.apkBundleSizeMb === "number"
          ? Math.max(25, Math.min(500, Math.round(parsed.apkBundleSizeMb)))
          : DEFAULT_SETTINGS.apkBundleSizeMb,
      activeModelSlot: parsed.activeModelSlot === "extra" ? "extra" : "primary",
      extraModel: {
        label:
          typeof parsed.extraModel?.label === "string" && parsed.extraModel.label.trim()
            ? parsed.extraModel.label
            : DEFAULT_SETTINGS.extraModel.label,
        apiProvider: parsed.extraModel?.apiProvider || DEFAULT_SETTINGS.extraModel.apiProvider,
        apiAddress:
          typeof parsed.extraModel?.apiAddress === "string"
            ? parsed.extraModel.apiAddress
            : DEFAULT_SETTINGS.extraModel.apiAddress,
        apiModel:
          typeof parsed.extraModel?.apiModel === "string"
            ? parsed.extraModel.apiModel
            : DEFAULT_SETTINGS.extraModel.apiModel,
      },
      preferredLanguage:
        parsed.preferredLanguage === "ta" || parsed.preferredLanguage === "en"
          ? parsed.preferredLanguage
          : "auto",
      speechRate:
        typeof parsed.speechRate === "number"
          ? Math.max(0.7, Math.min(1.4, parsed.speechRate))
          : DEFAULT_SETTINGS.speechRate,
      colorMode: parsed.colorMode === "light" ? "light" : "dark",
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: NaikaSettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••••${trimmed.slice(-4)}`;
}
