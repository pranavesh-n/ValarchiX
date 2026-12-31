export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const PWA_INSTALLED_KEY = "valarchix_is_installed";
export const PWA_SESSION_DISMISSED_KEY = "valarchix_pwa_dismissed_session";
export const PWA_BANNER_DISMISSED_KEY = "valarchix_pwa_banner_dismissed_session";
export const PWA_STATUS_EVENT = "valarchix_pwa_status_change";
export const PWA_OPEN_MODAL_EVENT = "valarchix_open_pwa_modal";

let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;

// Capture beforeinstallprompt as early as possible on module load
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    globalDeferredPrompt = e as BeforeInstallPromptEvent;
  });
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  return globalDeferredPrompt;
}

export function setDeferredInstallPrompt(event: BeforeInstallPromptEvent | null): void {
  globalDeferredPrompt = event;
}

export function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  // Do not check document.referrer for "android-app://": Google Search / Discover / Android apps set it in normal browser tabs.
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function getStoredInstalledFlag(): boolean {
  try {
    return localStorage.getItem(PWA_INSTALLED_KEY) === "true";
  } catch {
    return false;
  }
}

export function setInstalledFlag(installed: boolean, notify = true): void {
  try {
    if (installed) {
      localStorage.setItem(PWA_INSTALLED_KEY, "true");
    } else {
      localStorage.removeItem(PWA_INSTALLED_KEY);
    }
  } catch {}
  if (notify && typeof window !== "undefined") {
    window.dispatchEvent(new Event(PWA_STATUS_EVENT));
  }
}

/**
 * Synchronous best-effort install check.
 * - Standalone mode is definitive: true.
 * - A captured beforeinstallprompt event is definitive: false (browser only fires it when not installed).
 * - Otherwise falls back to localStorage flag for browsers without getInstalledRelatedApps().
 */
export function isPwaInstalledSync(): boolean {
  if (isStandaloneMode()) return true;
  if (globalDeferredPrompt) return false;
  return getStoredInstalledFlag();
}

/**
 * Real-time OS-level check via getInstalledRelatedApps (Chrome/Edge/Android).
 * Returns: true (installed), false (confirmed NOT installed), or null (unsupported/error).
 */
export async function detectRelatedAppsInstalled(): Promise<boolean | null> {
  if (typeof navigator === "undefined" || !("getInstalledRelatedApps" in navigator)) {
    return null;
  }
  try {
    const apps = await (
      navigator as Navigator & { getInstalledRelatedApps: () => Promise<unknown[]> }
    ).getInstalledRelatedApps();
    return Array.isArray(apps) && apps.length > 0;
  } catch {
    return null;
  }
}

/**
 * Triggers the native install prompt when available, otherwise opens the install modal.
 */
export function openPwaInstallFlow(): void {
  if (typeof window === "undefined") return;
  const trigger = (window as Window & { triggerPwaInstall?: () => Promise<void> }).triggerPwaInstall;
  if (trigger) {
    void trigger();
  } else {
    window.dispatchEvent(new Event(PWA_OPEN_MODAL_EVENT));
  }
}
