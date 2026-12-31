"use client";

import { useState, useEffect } from "react";
import { Download, X } from "lucide-react";
import {
  PWA_BANNER_DISMISSED_KEY,
  PWA_STATUS_EVENT,
  isPwaInstalledSync,
  openPwaInstallFlow,
} from "@/lib/pwa";

export default function MobileInstallBanner() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const syncVisibility = () => {
      if (isPwaInstalledSync()) {
        setIsVisible(false);
        return;
      }
      try {
        if (sessionStorage.getItem(PWA_BANNER_DISMISSED_KEY) === "true") {
          setIsVisible(false);
          return;
        }
      } catch {}

      const ua = window.navigator.userAgent.toLowerCase();
      const isMobile = /mobile|iphone|ipad|ipod|android/.test(ua) || window.innerWidth < 768;
      setIsVisible(isMobile);
    };

    const handleBeforeInstallPrompt = () => {
      // Do not clear PWA_BANNER_DISMISSED_KEY; respect dismissal for the current session
      syncVisibility();
    };

    syncVisibility();
    window.addEventListener(PWA_STATUS_EVENT, syncVisibility);
    window.addEventListener("appinstalled", syncVisibility);
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("storage", syncVisibility);
    window.addEventListener("resize", syncVisibility);

    return () => {
      window.removeEventListener(PWA_STATUS_EVENT, syncVisibility);
      window.removeEventListener("appinstalled", syncVisibility);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("storage", syncVisibility);
      window.removeEventListener("resize", syncVisibility);
    };
  }, []);

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(PWA_BANNER_DISMISSED_KEY, "true");
    } catch {}
    setIsVisible(false);
  };

  const handleInstallClick = () => {
    openPwaInstallFlow();
  };

  if (!isVisible) return null;

  return (
    <div
      className="fixed left-3 right-3 z-40 md:hidden"
      style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 72px)" }}
    >
      <div className="bg-navy-card/95 text-light-grey backdrop-blur-md p-3 rounded-2xl shadow-xl border border-border-navy flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-navy-light border border-border-navy flex-shrink-0 flex items-center justify-center overflow-hidden p-1.5">
            <img src="/logo.svg" alt="ValarchiX" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-heading truncate flex items-center gap-1.5">
              <span>ValarchiX App</span>
              <span className="text-[10px] bg-emerald/15 text-emerald px-1.5 py-0.5 rounded font-semibold uppercase tracking-wide shrink-0">
                1-Tap
              </span>
            </p>
            <p className="text-[11px] text-muted-grey truncate">
              Fast 1-tap launch from home screen
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={handleInstallClick}
            className="px-3 py-2 bg-emerald hover:bg-emerald/90 active:scale-95 text-[#030a16] dark:text-[#030a16] font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install</span>
          </button>

          <button
            type="button"
            onClick={handleDismiss}
            className="p-1.5 text-muted-grey hover:text-heading rounded-lg hover:bg-navy-light transition-colors cursor-pointer"
            aria-label="Dismiss install banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
