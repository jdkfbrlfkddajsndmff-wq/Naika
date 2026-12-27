import type { NaikaSettings } from "../types/naika";
import {
  buildAndroidApkProjectZipBytes,
  clampApkMb,
  describeApkBundleSize,
  type ApkBundleProfile,
} from "./apkProjectBuilder";

export { clampApkMb, describeApkBundleSize, type ApkBundleProfile };

/**
 * Builds a reliable server-side direct download URL for the standalone HTML file.
 * Works inside mobile browsers, Android WebViews, and sandboxed iframes.
 */
export function getServerHtmlDownloadUrl(settings: NaikaSettings): string {
  const params = new URLSearchParams({
    provider: settings.apiProvider || "auto",
    model: settings.apiModel || "",
    voice: settings.voiceName || "Zephyr",
    style: settings.voiceStyle || "",
    lang: settings.preferredLanguage || "auto",
    rate: String(settings.speechRate || 1.0),
    mode: settings.colorMode || "dark",
    accent: settings.accent || "cyan",
  });
  if (settings.apiAddress) {
    params.set("address", settings.apiAddress);
  }
  return `/api/export/html?${params.toString()}`;
}

/**
 * Builds a reliable server-side direct download URL for the Android APK Project ZIP.
 * Never includes API keys.
 */
export function getServerAndroidZipDownloadUrl(
  settings: NaikaSettings,
  targetSizeMb: number
): string {
  const clamped = clampApkMb(targetSizeMb);
  const params = new URLSearchParams({
    mb: String(clamped),
    provider: settings.apiProvider || "auto",
    model: settings.apiModel || "",
    voice: settings.voiceName || "Zephyr",
    style: settings.voiceStyle || "",
    lang: settings.preferredLanguage || "auto",
    rate: String(settings.speechRate || 1.0),
    mode: settings.colorMode || "dark",
    accent: settings.accent || "cyan",
  });
  if (settings.apiAddress) {
    params.set("address", settings.apiAddress);
  }
  return `/api/export/android-project?${params.toString()}`;
}

/**
 * Client-side fallback ZIP builder if someone runs offline without the Express server.
 */
export async function downloadAndroidApkProjectZip(
  settings: NaikaSettings,
  targetSizeMb: number
): Promise<string> {
  let iconBytes: ArrayBuffer | null = null;
  try {
    const iconResp = await fetch("/pwa-192x192.png");
    if (iconResp.ok) {
      iconBytes = await iconResp.arrayBuffer();
    }
  } catch {
    // optional icon
  }

  const { filename, bytes } = await buildAndroidApkProjectZipBytes(
    settings,
    targetSizeMb,
    iconBytes
  );
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: "application/zip",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return filename;
}
