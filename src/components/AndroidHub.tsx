import { useState } from "react";
import { Check, Copy, Download, ExternalLink, FileCode, Smartphone } from "lucide-react";
import {
  describeApkBundleSize,
  downloadAndroidApkProjectZip,
  getServerAndroidZipDownloadUrl,
  getServerHtmlDownloadUrl,
} from "../lib/apkProjectExporter";
import type { NaikaSettings } from "../types/naika";

interface AndroidHubProps {
  settings: NaikaSettings;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstallPwa: () => Promise<boolean>;
  onChangeBundleSize: (mb: number) => void;
}

const AVATAR_URL = "/pwa-192x192.png";

export function AndroidHub({
  settings,
  isInstallable,
  isInstalled,
  isIOS,
  onInstallPwa,
  onChangeBundleSize,
}: AndroidHubProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [isBuildingFallback, setIsBuildingFallback] = useState(false);
  const [zipFeedback, setZipFeedback] = useState<string | null>(null);
  const [htmlFeedback, setHtmlFeedback] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const profile = describeApkBundleSize(settings.apkBundleSizeMb);
  const rawOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const publicAppUrl = rawOrigin.includes("ais-dev-")
    ? rawOrigin.replace("ais-dev-", "ais-pre-")
    : rawOrigin;
  const currentUrl = publicAppUrl || rawOrigin;
  const pwaBuilderUrl = currentUrl
    ? `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(currentUrl)}`
    : "https://www.pwabuilder.com/";
  const serverHtmlUrl = getServerHtmlDownloadUrl(settings);
  const serverZipUrl = getServerAndroidZipDownloadUrl(settings, settings.apkBundleSizeMb);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleFallbackZip = async () => {
    setIsBuildingFallback(true);
    setZipFeedback(null);
    try {
      const filename = await downloadAndroidApkProjectZip(settings, settings.apkBundleSizeMb);
      setZipFeedback(`Prepared ${filename} in browser.`);
    } catch (err) {
      setZipFeedback(err instanceof Error ? err.message : "Could not build Android project ZIP.");
    } finally {
      setIsBuildingFallback(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Intro heading */}
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white text-balance">
          Install Naika on Android
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
          Install Naika directly to your Android home screen with your custom Naika icon, download the standalone single-file HTML app via direct server link, or grab the ready-to-compile Android APK project (25–500 MB profile with native Accessibility Service).
        </p>
      </div>

      {/* Primary Install & Direct HTML Download Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700 shrink-0 shadow-lg">
            {!imgFailed ? (
              <img
                src={AVATAR_URL}
                alt="Naika app icon"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-slate-900 flex items-center justify-center font-display text-2xl font-bold text-cyan-400">
                N
              </div>
            )}
          </div>

          <div className="space-y-1 flex-1 min-w-0">
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
              Naika — Live Screen Talking Assistant
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tab">
              Creator: Shivacharan Sir
              <span className="mx-1.5" aria-hidden="true">·</span>
              Standalone Full-Screen App
              <span className="mx-1.5" aria-hidden="true">·</span>
              Direct Android Downloads
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
              Works full-screen with its own launcher icon, microphone & camera access, offline app shell, dark/light cyberpunk themes, Creative Studio, and encrypted API key storage.
            </p>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <button
            type="button"
            disabled={isInstalled}
            onClick={() => void onInstallPwa()}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold text-slate-950 naika-accent-bg hover:opacity-90 disabled:opacity-60 disabled:cursor-default transition-opacity cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            {isInstalled
              ? "Already Installed on Device"
              : isInstallable
              ? "Install Naika App Now"
              : "Add to Home Screen (Phone Install)"}
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={serverHtmlUrl}
              download="naika-online-assistant.html"
              onClick={() =>
                setHtmlFeedback(
                  "Download started from server — check your phone's Downloads folder to open naika-online-assistant.html."
                )
              }
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            >
              <FileCode className="w-4 h-4" />
              Download Naika.html
            </a>

            <a
              href={serverHtmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Open Direct HTML Link
            </a>
          </div>
        </div>

        {!isInstalled && !isInstallable && (
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {isIOS
              ? "On iPhone / iPad: tap the Share button in Safari, then choose Add to Home Screen."
              : "On Android Chrome or Edge: open the browser menu (⋮) and tap Install app or Add to Home screen to install Naika directly with its icon."}
          </p>
        )}

        {htmlFeedback && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
            {htmlFeedback}
          </p>
        )}
      </section>

      {/* Signed APK Builder & 25–500 MB Direct Server Download Box */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Android APK Project Download (25–500 MB)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Includes your custom Naika launcher icon (all densities) and native <span className="font-mono-tab">NaikaAccessibilityService</span> for voice-guided phone control. This Linux server has no Android SDK/Gradle to compile a signed binary .apk directly — build it via GitHub Actions, Android Studio, or PWABuilder below.
            </p>
          </div>
          <span className="font-mono-tab text-sm font-semibold naika-accent-text">
            {settings.apkBundleSizeMb} MB · {profile.label}
          </span>
        </div>

        {/* 25–500 MB Slider + Presets */}
        <div className="space-y-2.5 pt-1">
          <input
            type="range"
            min={25}
            max={500}
            step={5}
            value={settings.apkBundleSizeMb}
            onChange={(e) => onChangeBundleSize(Number(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer"
            aria-label="Target APK bundle size in megabytes"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[50, 150, 250, 350, 500].map((mb) => (
                <button
                  key={mb}
                  type="button"
                  onClick={() => onChangeBundleSize(mb)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono-tab font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.apkBundleSizeMb === mb
                      ? "naika-neon-border naika-accent-text bg-cyan-500/10"
                      : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400"
                  }`}
                >
                  {mb} MB
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tab">
              ABIs: {profile.abiSplits}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {profile.description}
          </p>
        </div>

        {/* Reliable Direct Server Download Links */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href={serverZipUrl}
            download={`naika-android-apk-project-${settings.apkBundleSizeMb}mb.zip`}
            onClick={() =>
              setZipFeedback(
                `Direct server download started for naika-android-apk-project-${settings.apkBundleSizeMb}mb.zip. Open in Android Studio or run the included GitHub Actions workflow to build the signed installable .apk.`
              )
            }
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
          >
            <Download className="w-4 h-4" />
            Download APK Project ZIP ({settings.apkBundleSizeMb} MB)
          </a>

          <a
            href={serverZipUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white hover:border-cyan-500 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            Open Direct ZIP Link
          </a>
        </div>

        <button
          type="button"
          disabled={isBuildingFallback}
          onClick={() => void handleFallbackZip()}
          className="text-xs text-slate-500 dark:text-slate-400 hover:text-cyan-500 underline cursor-pointer disabled:opacity-50"
        >
          {isBuildingFallback
            ? "Building browser ZIP copy..."
            : "Alternative: Build & download ZIP locally in browser"}
        </button>

        {zipFeedback && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
            {zipFeedback}
          </p>
        )}

        {/* Zero-Code Signed APK Guide via PWABuilder */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Get a Real Installable .APK File (No Android Studio Needed)
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            This web container has no Java/Gradle/Android SDK, so it cannot compile a signed binary <span className="font-mono-tab">.apk</span> directly on this server. To download a real, signed, installable <span className="font-mono-tab">.apk</span> file with your Naika icon right now:
          </p>
          <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-decimal list-inside leading-relaxed">
            <li>Copy your Naika app URL below.</li>
            <li>Tap <strong>Open PWABuilder</strong> and paste the URL.</li>
            <li>Choose <strong>Android → Package for Stores</strong> to download your real signed installable <span className="font-mono-tab">.apk</span> file.</li>
          </ol>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              readOnly
              value={currentUrl}
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg text-xs font-mono-tab bg-slate-50 dark:bg-[#0d1527] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            />
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-cyan-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy URL
                </>
              )}
            </button>
            <a
              href={pwaBuilderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-950 naika-accent-bg hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Generate Signed .APK (PWABuilder)
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
