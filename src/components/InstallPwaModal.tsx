"use client";

import React, { useState, useEffect, useCallback } from "react";
import { X, Smartphone, Zap, ShieldCheck, Download, Share, PlusSquare } from "lucide-react";
import {
  BeforeInstallPromptEvent,
  PWA_INSTALLED_KEY,
  PWA_SESSION_DISMISSED_KEY,
  PWA_BANNER_DISMISSED_KEY,
  PWA_STATUS_EVENT,
  PWA_OPEN_MODAL_EVENT,
  getDeferredInstallPrompt,
  setDeferredInstallPrompt,
  isStandaloneMode,
  isPwaInstalledSync,
  setInstalledFlag,
  detectRelatedAppsInstalled,
} from "@/lib/pwa";

const CACHE_VERSION_KEY = "valarchix_pwa_cache_v";
const CACHE_VERSION = "2026-12-31-v2";

let hasAutoOpenedInMemory = false;

const isSessionDismissed = () => {
  if (hasAutoOpenedInMemory) return true;
  try {
    return sessionStorage.getItem(PWA_SESSION_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
};

const markSessionShown = () => {
  hasAutoOpenedInMemory = true;
  try {
    sessionStorage.setItem(PWA_SESSION_DISMISSED_KEY, "true");
  } catch {}
};

// One-time versioned cleanup of stale caches, legacy PWA cookies, and stale install flags.
// Never touches Supabase auth cookies (sb-*), theme, passcode, or user financial data.
async function cleanupStalePwaCache(): Promise<boolean> {
  try {
    if (localStorage.getItem(CACHE_VERSION_KEY) === CACHE_VERSION) return false;
    localStorage.setItem(CACHE_VERSION_KEY, CACHE_VERSION);
  } catch {
    return false;
  }

  try {
    // Clear only legacy non-auth PWA cookies
    const cookies = document.cookie ? document.cookie.split(";") : [];
    for (const raw of cookies) {
      const name = raw.split("=")[0]?.trim();
      if (name && /^(pwa|valarchix_pwa|install_banner)/i.test(name)) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
      }
    }
  } catch {}

  try {
    if (!isStandaloneMode()) {
      localStorage.removeItem(PWA_INSTALLED_KEY);
      sessionStorage.removeItem(PWA_SESSION_DISMISSED_KEY);
      sessionStorage.removeItem(PWA_BANNER_DISMISSED_KEY);
      hasAutoOpenedInMemory = false;
    }
  } catch {}

  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {}

  return true;
}

export default function InstallPwaModal() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => getDeferredInstallPrompt());
  const [isOpen, setIsOpen] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showInstructions, setShowInstructions] = useState<"none" | "ios" | "manual">("none");

  const handleDismiss = useCallback(() => {
    markSessionShown();
    setShowInstructions("none");
    setIsOpen(false);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream);

    const openOncePerSession = () => {
      if (isSessionDismissed()) return;
      markSessionShown();
      setIsOpen(true);
    };

    // 1. Register Service Worker immediately and check for updates to satisfy PWA criteria
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          console.log("ServiceWorker registered:", reg.scope);
          reg.update().catch(() => {});
        })
        .catch((err) => console.warn("ServiceWorker registration failed:", err));
    }

    // 2. Run one-time versioned cache/cookie/stale-flag cleanup, then evaluate install state
    let cancelled = false;
    cleanupStalePwaCache().then(async (didClean) => {
      if (cancelled) return;

      const installed = isPwaInstalledSync();
      setIsInstalled(installed);

      if (didClean) {
        window.dispatchEvent(new Event(PWA_STATUS_EVENT));
      }

      // Auto-open once per browser session (matches Panam Dekho & Sikkanam)
      if (!installed) {
        openOncePerSession();
      }

      // 2b. Real-time native OS installation check (Chrome / Edge / Android)
      const relatedInstalled = await detectRelatedAppsInstalled();
      if (cancelled || relatedInstalled === null) return;

      if (relatedInstalled) {
        setIsInstalled(true);
        setIsOpen(false);
        setInstalledFlag(true);
      } else if (!isStandaloneMode()) {
        setInstalledFlag(false);
        setIsInstalled(false);
        openOncePerSession();
      }
    });

    // 3. Listen for beforeinstallprompt, appinstalled, and display-mode changes
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      setDeferredInstallPrompt(promptEvent);
      setDeferredPrompt(promptEvent);

      // beforeinstallprompt firing proves the app is NOT installed; clear stale install flag only
      if (!isStandaloneMode()) {
        setInstalledFlag(false);
        setIsInstalled(false);
        openOncePerSession();
      } else {
        window.dispatchEvent(new Event(PWA_STATUS_EVENT));
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setIsOpen(false);
      setDeferredPrompt(null);
      setDeferredInstallPrompt(null);
      setInstalledFlag(true);
    };

    const handleDisplayModeChange = () => {
      const installed = isPwaInstalledSync();
      setIsInstalled(installed);
      if (installed) {
        setIsOpen(false);
        setInstalledFlag(true);
      } else {
        window.dispatchEvent(new Event(PWA_STATUS_EVENT));
      }
    };

    const handleManualOpen = () => {
      setShowInstructions("none");
      setIsOpen(true);
    };

    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener(PWA_OPEN_MODAL_EVENT, handleManualOpen);
    standaloneQuery.addEventListener?.("change", handleDisplayModeChange);

    const existingPrompt = getDeferredInstallPrompt();
    if (existingPrompt) {
      setDeferredPrompt(existingPrompt);
    }

    // 4. Global trigger function for manual button clicks
    (window as Window & { triggerPwaInstall?: () => Promise<void> }).triggerPwaInstall = async () => {
      const promptEvent = getDeferredInstallPrompt();
      if (promptEvent) {
        try {
          await promptEvent.prompt();
          const choiceResult = await promptEvent.userChoice;
          if (choiceResult.outcome === "accepted") {
            setIsInstalled(true);
            setInstalledFlag(true);
          }
          setDeferredPrompt(null);
          setDeferredInstallPrompt(null);
          handleDismiss();
          return;
        } catch (err) {
          console.error("PWA install trigger error:", err);
        }
      }
      handleManualOpen();
    };

    return () => {
      cancelled = true;
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener(PWA_OPEN_MODAL_EVENT, handleManualOpen);
      standaloneQuery.removeEventListener?.("change", handleDisplayModeChange);
    };
  }, [handleDismiss]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleDismiss]);

  const handleInstallClick = async () => {
    if (showInstructions !== "none") {
      handleDismiss();
      return;
    }

    if (isIOS) {
      setShowInstructions("ios");
      return;
    }

    const promptEvent = deferredPrompt || getDeferredInstallPrompt();
    if (!promptEvent) {
      setShowInstructions("manual");
      return;
    }

    try {
      await promptEvent.prompt();
      const choiceResult = await promptEvent.userChoice;
      if (choiceResult.outcome === "accepted") {
        setIsInstalled(true);
        setInstalledFlag(true);
      }
      setDeferredPrompt(null);
      setDeferredInstallPrompt(null);
      handleDismiss();
    } catch (err) {
      console.error("PWA install error:", err);
      handleDismiss();
    }
  };

  if (!isOpen || isInstalled) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install ValarchiX App"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleDismiss();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
    >
      <div className="relative w-full max-w-md bg-navy-card border border-border-navy rounded-2xl p-6 shadow-2xl space-y-6 text-light-grey">
        {/* Close Button */}
        <button
          onClick={handleDismiss}
          className="absolute top-4 right-4 text-muted-grey hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
          aria-label="Close modal"
        >
          <X size={18} />
        </button>

        {/* Header Icon & Title */}
        <div className="flex items-center gap-4">
          <img
            src="/logo.svg"
            alt="ValarchiX Logo"
            className="w-14 h-14 rounded-2xl shadow-md object-contain shrink-0"
          />
          <div>
            <h3 className="text-xl font-bold text-white tracking-tight">Install ValarchiX</h3>
            <p className="text-xs text-muted-grey">Add to your home screen or desktop</p>
          </div>
        </div>

        {/* Feature Highlights or Platform Instructions */}
        {showInstructions === "none" ? (
          <div className="space-y-3 bg-navy-light/40 p-4 rounded-xl border border-border-navy/80">
            <div className="flex items-center gap-3 text-xs text-light-grey">
              <Smartphone size={16} className="text-emerald shrink-0" />
              <span>Opens instantly — no browser, no tabs</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-light-grey">
              <Zap size={16} className="text-emerald shrink-0" />
              <span>100% Client-Side — Fast offline access &amp; caching</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-light-grey">
              <ShieldCheck size={16} className="text-emerald shrink-0" />
              <span>Privacy First — Zero tracking, all data stays local</span>
            </div>
          </div>
        ) : showInstructions === "ios" ? (
          <div className="space-y-2.5 bg-navy-light/40 p-4 rounded-xl border border-emerald/40 text-xs text-light-grey">
            <p className="font-semibold text-white">To install on iOS:</p>
            <p>
              1. Tap the <Share className="inline w-3.5 h-3.5 mx-0.5 text-emerald" /> <strong>Share</strong> button in Safari.
            </p>
            <p>
              2. Scroll down and select <PlusSquare className="inline w-3.5 h-3.5 mx-0.5 text-emerald" /> <strong>Add to Home Screen</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-2 bg-navy-light/40 p-4 rounded-xl border border-emerald/40 text-xs text-light-grey">
            <p className="font-semibold text-white">To install ValarchiX:</p>
            <p>
              Open your browser menu (<strong>⋮</strong> or <strong>Share</strong>) and select <strong>Install App</strong> or <strong>Add to Home Screen</strong>.
            </p>
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2 pt-2">
          <button
            onClick={handleInstallClick}
            className="w-full py-3 px-4 bg-emerald text-[#030a16] font-black rounded-xl hover:bg-emerald/90 text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald/20 cursor-pointer"
          >
            <Download size={16} />
            {showInstructions !== "none" ? "Got it" : "Install App"}
          </button>
          <button
            onClick={handleDismiss}
            className="w-full py-2.5 px-4 text-xs font-semibold text-muted-grey hover:text-white transition-colors cursor-pointer text-center"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
