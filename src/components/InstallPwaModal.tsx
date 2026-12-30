"use client";

import React, { useState, useEffect, useCallback } from "react";
import { X, Smartphone, Zap, ShieldCheck, Download, Share, PlusSquare } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const INSTALLED_KEY = "valarchix_is_installed";
const SESSION_DISMISSED_KEY = "valarchix_pwa_dismissed_session";

let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;

// Catch beforeinstallprompt as early as possible on window load
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    globalDeferredPrompt = e as BeforeInstallPromptEvent;
  });
}

const checkIsStandalone = () => {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    document.referrer.includes("android-app://")
  );
};

const isSessionDismissed = () => {
  try {
    return sessionStorage.getItem(SESSION_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
};

export default function InstallPwaModal() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => globalDeferredPrompt);
  const [isOpen, setIsOpen] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showInstructions, setShowInstructions] = useState<"none" | "ios" | "manual">("none");

  const handleDismiss = useCallback(() => {
    try {
      sessionStorage.setItem(SESSION_DISMISSED_KEY, "true");
    } catch {}
    setShowInstructions("none");
    setIsOpen(false);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream);

    // 1. Register Service Worker immediately to satisfy browser PWA criteria
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => console.log("ServiceWorker registered:", reg.scope))
        .catch((err) => console.warn("ServiceWorker registration failed:", err));
    }

    // 2. Check if running inside standalone PWA window or marked installed
    const isStandalone = checkIsStandalone();
    const storedInstalled = (() => {
      try {
        return localStorage.getItem(INSTALLED_KEY) === "true";
      } catch {
        return false;
      }
    })();

    const installed = isStandalone || (storedInstalled && !globalDeferredPrompt);
    setIsInstalled(installed);

    // Auto-open once per browser session (matches Panam Dekho & Sikkanam)
    if (!installed && !isSessionDismissed()) {
      setIsOpen(true);
    }

    // 2b. Real-time native OS installation check (Chrome / Edge / Android)
    if ("getInstalledRelatedApps" in navigator) {
      (navigator as Navigator & { getInstalledRelatedApps: () => Promise<unknown[]> })
        .getInstalledRelatedApps()
        .then((relatedApps) => {
          if (Array.isArray(relatedApps) && relatedApps.length > 0) {
            setIsInstalled(true);
            setIsOpen(false);
            try {
              localStorage.setItem(INSTALLED_KEY, "true");
            } catch {}
            window.dispatchEvent(new Event("valarchix_pwa_status_change"));
          } else if (!checkIsStandalone()) {
            try {
              localStorage.removeItem(INSTALLED_KEY);
            } catch {}
            setIsInstalled(false);
            if (!isSessionDismissed()) setIsOpen(true);
            window.dispatchEvent(new Event("valarchix_pwa_status_change"));
          }
        })
        .catch(() => {});
    }

    // 3. Listen for beforeinstallprompt & appinstalled events for real-time monitoring
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      globalDeferredPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);

      // beforeinstallprompt firing proves the app is NOT installed; clear stale state
      if (!checkIsStandalone()) {
        try {
          localStorage.removeItem(INSTALLED_KEY);
          sessionStorage.removeItem(SESSION_DISMISSED_KEY);
        } catch {}
        setIsInstalled(false);
        setIsOpen(true);
      }
      window.dispatchEvent(new Event("valarchix_pwa_status_change"));
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setIsOpen(false);
      setDeferredPrompt(null);
      globalDeferredPrompt = null;
      try {
        localStorage.setItem(INSTALLED_KEY, "true");
      } catch {}
      window.dispatchEvent(new Event("valarchix_pwa_status_change"));
    };

    const handleManualOpen = () => {
      setShowInstructions("none");
      setIsOpen(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("valarchix_open_pwa_modal", handleManualOpen);

    if (globalDeferredPrompt) {
      setDeferredPrompt(globalDeferredPrompt);
    }

    // 4. Global trigger function for manual button clicks
    (window as Window & { triggerPwaInstall?: () => Promise<void> }).triggerPwaInstall = async () => {
      const promptEvent = globalDeferredPrompt;
      if (promptEvent) {
        try {
          await promptEvent.prompt();
          const choiceResult = await promptEvent.userChoice;
          if (choiceResult.outcome === "accepted") {
            setIsInstalled(true);
            try {
              localStorage.setItem(INSTALLED_KEY, "true");
            } catch {}
            window.dispatchEvent(new Event("valarchix_pwa_status_change"));
          }
          setDeferredPrompt(null);
          globalDeferredPrompt = null;
          handleDismiss();
          return;
        } catch (err) {
          console.error("PWA install trigger error:", err);
        }
      }
      handleManualOpen();
    };

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("valarchix_open_pwa_modal", handleManualOpen);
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

    const promptEvent = deferredPrompt || globalDeferredPrompt;
    if (!promptEvent) {
      setShowInstructions("manual");
      return;
    }

    try {
      await promptEvent.prompt();
      const choiceResult = await promptEvent.userChoice;
      if (choiceResult.outcome === "accepted") {
        setIsInstalled(true);
        try {
          localStorage.setItem(INSTALLED_KEY, "true");
        } catch {}
        window.dispatchEvent(new Event("valarchix_pwa_status_change"));
      }
      setDeferredPrompt(null);
      globalDeferredPrompt = null;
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
