"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  PWA_STATUS_EVENT,
  detectRelatedAppsInstalled,
  isPwaInstalledSync,
  isStandaloneMode,
  openPwaInstallFlow,
  setInstalledFlag,
} from "@/lib/pwa";
import {
  Lock,
  Key,
  Trash2,
  Smartphone,
  Sparkles,
  Info,
  LogOut,
  LogIn,
  CheckCircle2,
  HeartPulse,
  Target,
  ChevronRight,
  X,
  FileText,
  ShieldCheck,
  Delete,
  AlertTriangle,
  Search,
  Zap,
  History,
  Award,
  TrendingUp,
  Layers,
  Calendar,
  Eye,
  Sun,
  Moon
} from "lucide-react";
import {
  getCurrentUserSession,
  signInWithGoogle,
  signOutUser,
  loadDigitalTwinFromVault,
  loadFinancialDnaSessions,
  loadUserGoals
} from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/client";
import { UserAvatar } from "@/components/UserAvatar";
import {
  createSaltedPinHash,
  getUserPasscodeKey,
  getUserLockEnabledKey,
  getUserSessionUnlockedKey,
  getPrimaryFirstName,
  setCachedUserInfo,
  setAppUnlockedInSession
} from "@/lib/passcode";

const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const KEYPAD_DIGITS = [
  { num: "1", sub: "" },
  { num: "2", sub: "ABC" },
  { num: "3", sub: "DEF" },
  { num: "4", sub: "GHI" },
  { num: "5", sub: "JKL" },
  { num: "6", sub: "MNO" },
  { num: "7", sub: "PQRS" },
  { num: "8", sub: "TUV" },
  { num: "9", sub: "WXYZ" },
];

export default function ProfilePage() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [dnaScore, setDnaScore] = useState<number | null>(null);
  const [dnaSessions, setDnaSessions] = useState<any[]>([]);
  const [goalsCount, setGoalsCount] = useState<number>(0);
  const [isPwaInstalled, setIsPwaInstalled] = useState(false);
  const [passcodeEnabled, setPasscodeEnabled] = useState(false);
  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [loginPromptModalOpen, setLoginPromptModalOpen] = useState(false);
  const [loginPromptFeature, setLoginPromptFeature] = useState("");
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [confirmClearCacheOpen, setConfirmClearCacheOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = (msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  useEffect(() => {
    const supabase = createClient();

    const currentTheme = (typeof window !== "undefined" ? localStorage.getItem("theme") : "dark") as "dark" | "light" || "dark";
    setTheme(currentTheme);

    const handleThemeEvent = (e: any) => {
      const next = e.detail || (localStorage.getItem("theme") as "dark" | "light") || "dark";
      setTheme(next);
    };
    window.addEventListener("valarchix_theme_changed", handleThemeEvent);

    async function loadData() {
      if (typeof window !== "undefined") {
        // 1. Check query param code (?code=...)
        const urlParams = new URLSearchParams(window.location.search);
        const code = urlParams.get("code");
        if (code) {
          try {
            const { data } = await supabase.auth.exchangeCodeForSession(code);
            if (data?.session) {
              setSession(data.session);
            }
            window.history.replaceState({}, document.title, window.location.pathname);
          } catch (e) {
            console.warn("Client exchangeCodeForSession:", e);
          }
        }

        // 2. Check URL hash fragment (#access_token=...)
        if (window.location.hash) {
          const hashParams = new URLSearchParams(window.location.hash.substring(1));
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");
          if (accessToken && refreshToken) {
            try {
              const { data } = await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });
              if (data?.session) {
                setSession(data.session);
              }
              window.history.replaceState({}, document.title, window.location.pathname);
            } catch (e) {
              console.warn("Client setSession from hash:", e);
            }
          }
        }
      }

      const s = await getCurrentUserSession();
      setSession(s);
      if (s?.user) {
        setCachedUserInfo(s.user);
      }

      // Check Passcode State strictly for this authenticated user
      if (s?.user) {
        const userPin = localStorage.getItem(getUserPasscodeKey(s.user.id));
        const userEnabled = localStorage.getItem(getUserLockEnabledKey(s.user.id)) === "true";
        setPasscodeEnabled(Boolean(userPin && userEnabled));
      } else {
        setPasscodeEnabled(false);
      }

      // Load saved DNA sessions & Goals in real time
      try {
        const sessions = await loadFinancialDnaSessions();
        setDnaSessions(sessions);

        const goals = await loadUserGoals();
        setGoalsCount(goals.length);

        if (sessions.length > 0 && sessions[0].dnaScore?.overallScore) {
          setDnaScore(sessions[0].dnaScore.overallScore);
        } else {
          const twin = await loadDigitalTwinFromVault();
          if (twin && twin.dnaScore?.overallScore) {
            setDnaScore(twin.dnaScore.overallScore);
          }
        }
      } catch (err) {
        console.warn("Failed to load DNA & goals records:", err);
      }

      // Check PWA Installation via shared real-time detector
      const syncPwaStatus = () => {
        const installed = isPwaInstalledSync();
        setIsPwaInstalled(installed);
        if (!isStandaloneMode()) {
          void detectRelatedAppsInstalled().then((related) => {
            if (related === null) return;
            if (related) {
              setInstalledFlag(true, false);
              setIsPwaInstalled(true);
            } else {
              setInstalledFlag(false, false);
              setIsPwaInstalled(false);
            }
          });
        }
      };
      syncPwaStatus();
    }
    loadData();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: any, newSession: any) => {
      setSession(newSession);
      if (event === "SIGNED_IN" && newSession?.user) {
        setCachedUserInfo(newSession.user);
        const alreadyNotified = sessionStorage.getItem("valarchix_login_toast_shown");
        if (!alreadyNotified) {
          sessionStorage.setItem("valarchix_login_toast_shown", "true");
          const rawName = newSession.user.user_metadata?.full_name || newSession.user.email?.split("@")[0] || "Investor";
          const name = getPrimaryFirstName(rawName);
          showToast(`Logged in successfully as ${name}`);
        }
      } else if (event === "SIGNED_OUT") {
        sessionStorage.removeItem("valarchix_login_toast_shown");
      }
      loadData();
    });

    const handlePwaStatusChange = () => setIsPwaInstalled(isPwaInstalledSync());
    window.addEventListener(PWA_STATUS_EVENT, handlePwaStatusChange);
    window.addEventListener("appinstalled", handlePwaStatusChange);
    window.addEventListener("beforeinstallprompt", handlePwaStatusChange);
    window.addEventListener("storage", handlePwaStatusChange);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("valarchix_theme_changed", handleThemeEvent);
      window.removeEventListener(PWA_STATUS_EVENT, handlePwaStatusChange);
      window.removeEventListener("appinstalled", handlePwaStatusChange);
      window.removeEventListener("beforeinstallprompt", handlePwaStatusChange);
      window.removeEventListener("storage", handlePwaStatusChange);
    };
  }, []);

  const handleToggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    localStorage.setItem("theme", nextTheme);
    if (nextTheme === "light") {
      document.documentElement.classList.add("light");
      document.documentElement.classList.remove("dark");
    } else {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
    }
    window.dispatchEvent(new CustomEvent("valarchix_theme_changed", { detail: nextTheme }));
    showToast(`Switched to ${nextTheme === "light" ? "Light Mode" : "Dark Mode"}`);
  };

  const handlePinKeyPress = async (digit: string) => {
    if (currentPin.length >= 4) return;
    const nextPin = currentPin + digit;
    setCurrentPin(nextPin);

    if (nextPin.length === 4) {
      if (session?.user) {
        const userId = session.user.id;
        const hashed = await createSaltedPinHash(nextPin);
        localStorage.setItem(getUserPasscodeKey(userId), hashed);
        localStorage.setItem(getUserLockEnabledKey(userId), "true");
        sessionStorage.setItem(getUserSessionUnlockedKey(userId), "true");
        setAppUnlockedInSession(true);
        setCachedUserInfo(session.user);

        setPasscodeEnabled(true);
        const isUpdate = passcodeEnabled;
        setTimeout(() => {
          setPasscodeModalOpen(false);
          setCurrentPin("");
          showToast(isUpdate ? "4-digit PIN updated successfully" : "4-digit PIN enabled successfully");
        }, 120);
      }
    }
  };

  const handlePinDelete = () => {
    setCurrentPin((prev) => prev.slice(0, -1));
  };

  // Keyboard support for Passcode modal
  useEffect(() => {
    if (!passcodeModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handlePinKeyPress(e.key);
      } else if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        handlePinDelete();
      } else if (e.key === "Escape") {
        e.preventDefault();
        setPasscodeModalOpen(false);
        setCurrentPin("");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [passcodeModalOpen, currentPin]);

  const requireAuthForAction = (featureName: string, actionCallback: () => void) => {
    if (!session?.user) {
      setLoginPromptFeature(featureName);
      setLoginPromptModalOpen(true);
    } else {
      actionCallback();
    }
  };

  const handleTogglePasscode = () => {
    requireAuthForAction("App Passcode Lock", () => {
      if (passcodeEnabled) {
        if (session?.user) {
          const userId = session.user.id;
          localStorage.removeItem(getUserPasscodeKey(userId));
          localStorage.removeItem(getUserLockEnabledKey(userId));
          sessionStorage.removeItem(getUserSessionUnlockedKey(userId));
        }
        localStorage.removeItem("valarchix_app_pin");
        sessionStorage.removeItem("valarchix_session_unlocked");
        setAppUnlockedInSession(false);
        setPasscodeEnabled(false);
        showToast("App Passcode Lock disabled");
      } else {
        setPasscodeModalOpen(true);
      }
    });
  };

  const handleClearCache = () => {
    setConfirmClearCacheOpen(true);
  };

  const executeClearCache = () => {
    sessionStorage.clear();
    setConfirmClearCacheOpen(false);
    showToast("Temporary session cache reset successfully");
  };

  const handleSignOut = () => {
    setConfirmSignOutOpen(true);
  };

  const executeSignOut = async () => {
    // 1. Instant 0ms UI reset
    setConfirmSignOutOpen(false);
    setSession(null);
    setPasscodeEnabled(false);
    setDnaScore(null);
    setGoalsCount(0);
    showToast("Signed out successfully");

    // 2. Complete storage & SDK purge
    await signOutUser();
  };

  const rawUserName = session?.user?.user_metadata?.full_name || session?.user?.email?.split("@")[0] || "ValarchiX Investor";
  const userName = session?.user
    ? getPrimaryFirstName(rawUserName)
    : "Guest Investor";
  const userEmail = session?.user
    ? session.user.email
    : "Not signed in · Connect Google to sync";

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fadeIn pb-16 pt-2">
      
      {/* Toast Notification (High Contrast Floating Pill) */}
      {toastMessage && (
        <div className="fixed bottom-20 sm:bottom-8 right-4 sm:right-8 bg-white dark:bg-slate-900 border border-slate-300 dark:border-border-navy px-5 py-3.5 rounded-2xl shadow-2xl z-50 flex items-center gap-3 animate-slideDown max-w-sm">
          <CheckCircle2 size={19} className="text-emerald shrink-0" />
          <span className="text-xs sm:text-sm font-black !text-slate-900 dark:!text-white leading-tight">{toastMessage}</span>
        </div>
      )}

      {/* Main Profile Identity Card (Sikkanam Layout) */}
      <div className="card-tile-neutral rounded-3xl p-6 sm:p-8 text-center space-y-4 border relative overflow-hidden shadow-xl">
        <div
          className="absolute top-0 right-0 w-32 h-32 bg-emerald/10 rounded-full blur-3xl pointer-events-none"
          style={{ borderRadius: "9999px", filter: "blur(48px)" }}
        />
        
        {/* User Avatar Circle */}
        <div className="relative inline-block mx-auto">
          <UserAvatar
            user={session?.user}
            name={userName}
            sizeClassName="w-20 h-20 sm:w-24 sm:h-24"
            imgClassName="rounded-full border-2 border-emerald shadow-lg shadow-emerald/20 object-cover"
            fallbackClassName="rounded-full bg-emerald/20 border-2 border-emerald flex items-center justify-center text-emerald font-black text-2xl sm:text-3xl shadow-lg shadow-emerald/20"
            guestLogoClassName="rounded-full p-2 bg-[#030a16] border-2 border-emerald shadow-lg shadow-emerald/20 object-contain"
          />
          {session?.user && (
            <div className="absolute -bottom-1 -right-1 bg-emerald text-slate-950 rounded-full p-1 border-2 border-navy-card shadow-sm" title="Verified Member">
              <CheckCircle2 size={15} strokeWidth={3} />
            </div>
          )}
        </div>

        {/* User Full Name & Email */}
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-black text-heading tracking-tight">
            {userName}
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="text-muted-grey font-mono">{userEmail}</span>
            {session?.user && (
              <span className="bg-emerald/15 text-emerald border border-emerald/30 px-2.5 py-0.5 rounded-full font-black text-[10px] uppercase tracking-wider">
                Verified Investor
              </span>
            )}
          </div>
        </div>

        {!session?.user && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => signInWithGoogle("/profile")}
              className="bg-white hover:bg-slate-100 text-slate-900 border border-slate-200 dark:border-white/15 text-xs sm:text-sm font-black px-6 py-2.5 rounded-full transition shadow-md flex items-center gap-2.5 mx-auto cursor-pointer active:scale-95 inline-flex"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"/>
                <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/>
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
              </svg>
              <span>Sign In with Google</span>
            </button>
          </div>
        )}
      </div>

        {/* 2 Quick Summary Tiles (Sikkanam Style) */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <Link
            href="/financial-dna"
            className="card-tile-neutral p-4 rounded-2xl border text-left hover:border-emerald/40 transition group cursor-pointer flex items-center gap-3.5"
          >
            <div className="p-2.5 rounded-xl bg-emerald/10 text-emerald shrink-0">
              <HeartPulse size={20} />
            </div>
            <div>
              <div className="text-sm font-black text-heading">
                {dnaScore ? `${dnaScore} / 100 Score` : "DNA Score"}
              </div>
              <div className="text-xs text-muted-grey">
                {dnaSessions.length ? `${dnaSessions.length} Analysis Sessions` : "Start Assessment"}
              </div>
            </div>
          </Link>

          <Link
            href="/goalx"
            className="card-tile-neutral p-4 rounded-2xl border text-left hover:border-indigo-400/40 transition group cursor-pointer flex items-center gap-3.5"
          >
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400 shrink-0">
              <Target size={20} />
            </div>
            <div>
              <div className="text-sm font-black text-heading">
                {goalsCount ? `${goalsCount} Goals Active` : "0 Goals Active"}
              </div>
              <div className="text-xs text-muted-grey">
                {goalsCount ? "Active Targets" : "Plan Your Goals"}
              </div>
            </div>
          </Link>
        </div>

        {/* Financial DNA Sessions History */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-black uppercase tracking-wider text-muted-grey flex items-center gap-1.5">
              <HeartPulse className="w-3.5 h-3.5 text-emerald" /> Financial DNA Session History ({dnaSessions.length})
            </h2>
            <Link
              href="/financial-dna"
              className="text-[11px] font-bold text-emerald hover:underline flex items-center gap-1"
            >
              + New Analysis
            </Link>
          </div>

          {dnaSessions.length === 0 ? (
            <div className="bg-navy-card border border-border-navy rounded-2xl p-5 text-center space-y-2">
              <p className="text-xs text-muted-grey">No Financial DNA sessions saved yet.</p>
              <Link
                href="/financial-dna"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-500 px-4 py-2 rounded-xl transition"
              >
                <Zap className="w-3.5 h-3.5" /> Start First Assessment
              </Link>
            </div>
          ) : (
            <div className="bg-navy-card border border-border-navy rounded-3xl divide-y divide-border-navy/60 overflow-hidden shadow-sm">
              {dnaSessions.map((s, idx) => {
                const score = s.dnaScore?.overallScore ?? "--";
                const grade = s.dnaScore?.grade ?? "--";
                const surplus = s.dnaScore?.snapshot?.monthlySurplus ?? 0;
                const dateStr = s.createdAt
                  ? new Date(s.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                  : "Saved Session";
                return (
                  <div
                    key={s.id || idx}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-navy-light/30 transition"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="p-2.5 rounded-2xl bg-emerald/10 text-emerald shrink-0">
                        <span className="font-black text-sm">{score}</span>
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-heading">
                            Grade {grade} Analysis
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-navy-bg border border-border-navy text-muted-grey font-mono">
                            {dateStr}
                          </span>
                        </div>
                        <div className="text-xs text-muted-grey mt-0.5">
                          Surplus: <strong className="text-emerald">{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(surplus)}/mo</strong> • {s.dnaScore?.status || "Verified Diagnostic"}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <Link
                        href={`/financial-dna?sessionId=${s.id}`}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-navy-bg hover:bg-navy-light border border-border-navy text-heading text-xs font-bold transition"
                      >
                        <Eye className="w-3.5 h-3.5 text-indigo-400" /> View Insights
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          const dna = s.dnaScore;
                          if (!dna) return;
                          const snapshot = dna.snapshot || {};
                          const fmtINR = (v: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(v || 0);
                          const analyzedDate = escapeHtml(
                            new Date(s.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                          );
                          const reportHtml = `
                            <!DOCTYPE html>
                            <html>
                              <head>
                                <title>ValarchiX Financial DNA Report - ${escapeHtml(dna.overallScore)}/100</title>
                                <style>
                                  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0B0F19; color: #F1F5F9; padding: 40px; margin: 0; }
                                  .container { max-width: 820px; margin: 0 auto; background: #111827; border: 1px solid #1F2937; border-radius: 20px; padding: 36px; }
                                  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #1F2937; padding-bottom: 20px; margin-bottom: 24px; }
                                  .logo { font-size: 24px; font-weight: 900; color: #10B981; }
                                  .badge { background: #064E3B; color: #34D399; padding: 6px 14px; border-radius: 9999px; font-weight: 800; font-size: 13px; }
                                  .score-box { background: #1E293B; border-radius: 16px; padding: 28px; text-align: center; margin-bottom: 24px; }
                                  .score-num { font-size: 68px; font-weight: 900; color: #F8FAFC; margin: 8px 0; }
                                  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; margin-bottom: 24px; }
                                  .card { background: #1E293B; border-radius: 12px; padding: 16px; }
                                  .card-title { font-size: 11px; text-transform: uppercase; color: #94A3B8; font-weight: 800; margin-bottom: 6px; }
                                  .card-val { font-size: 22px; font-weight: 800; color: #F1F5F9; }
                                  .pillar-row { display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid #1F2937; }
                                  .btn-print { background: #10B981; color: white; border: none; padding: 12px 24px; border-radius: 10px; font-weight: 800; cursor: pointer; margin-top: 24px; }
                                  @media print {
                                    .btn-print { display: none; }
                                    body { background: white !important; color: #0f172a !important; padding: 0 !important; }
                                    .container { border: none !important; background: white !important; color: #0f172a !important; }
                                    .card, .score-box { background: #f8fafc !important; border: 1px solid #e2e8f0 !important; }
                                    .score-num, .card-val, .logo { color: #0f172a !important; }
                                    .card-title { color: #64748b !important; }
                                    .pillar-row { border-bottom: 1px solid #e2e8f0 !important; }
                                  }
                                </style>
                              </head>
                              <body>
                                <div class="container">
                                  <div class="header">
                                    <div>
                                      <div class="logo">ValarchiX Financial DNA Diagnostic</div>
                                      <div style="font-size: 12px; color: #94A3B8; margin-top: 4px;">Historical Session Analysis</div>
                                    </div>
                                    <div class="badge">Grade ${escapeHtml(dna.grade)} • Score ${escapeHtml(dna.overallScore)}/100</div>
                                  </div>
                                  <div class="score-box">
                                    <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 1.5px; color: #94A3B8; font-weight: 800;">Diagnostic Result</div>
                                    <div class="score-num">${escapeHtml(dna.overallScore)}<span style="font-size: 24px; color: #64748B;"> / 100</span></div>
                                    <div style="display: inline-block; background: #312E81; color: #A5B4FC; font-size: 12px; font-weight: 800; padding: 4px 12px; border-radius: 8px;">${escapeHtml(dna.status)}</div>
                                    <p style="color: #CBD5E1; font-size: 13px; max-width: 620px; margin: 8px auto 0;">${escapeHtml(dna.summaryText)}</p>
                                  </div>
                                  <h3 style="font-size: 12px; text-transform: uppercase; color: #94A3B8; letter-spacing: 1px; font-weight: 800; margin-bottom: 12px;">Verified Monthly Cash Flow</h3>
                                  <div class="grid">
                                    <div class="card"><div class="card-title">Monthly Take-Home</div><div class="card-val">${escapeHtml(fmtINR(snapshot.monthlyIncome))}</div></div>
                                    <div class="card"><div class="card-title">Essential Needs</div><div class="card-val" style="color: #F87171;">${escapeHtml(fmtINR(snapshot.monthlyNeeds))}</div></div>
                                    <div class="card"><div class="card-title">Discretionary Wants</div><div class="card-val" style="color: #FBBF24;">${escapeHtml(fmtINR(snapshot.monthlyWants))}</div></div>
                                    <div class="card"><div class="card-title">Monthly Cash Surplus</div><div class="card-val" style="color: #34D399;">${escapeHtml(fmtINR(snapshot.monthlySurplus))}</div></div>
                                  </div>
                                  ${dna.pillars && Array.isArray(dna.pillars) ? `
                                    <h3 style="font-size: 12px; text-transform: uppercase; color: #94A3B8; letter-spacing: 1px; font-weight: 800; margin-bottom: 12px;">8 Mathematical Pillars</h3>
                                    <div>
                                      ${dna.pillars.map((p: any) => `
                                        <div class="pillar-row">
                                          <div>
                                            <strong style="font-size: 14px;">${escapeHtml(p.name)}</strong>
                                            <div style="font-size: 12px; color: #94A3B8;">${escapeHtml(p.statusText)} • ${escapeHtml(p.keyMetricLabel)}: <strong>${escapeHtml(p.keyMetricValue)}</strong></div>
                                          </div>
                                          <div style="text-align: right;">
                                            <span style="font-weight: 900; font-size: 16px; color: ${p.score >= 80 ? '#34D399' : p.score >= 60 ? '#FBBF24' : '#F87171'}">${escapeHtml(p.score)} pts</span>
                                          </div>
                                        </div>
                                      `).join('')}
                                    </div>
                                  ` : ''}
                                  <div style="margin-top: 28px; padding-top: 16px; border-top: 1px solid #1F2937; text-align: center; font-size: 11px; color: #64748B;">
                                    Analyzed on ${analyzedDate}
                                  </div>
                                  <div style="text-align: center;">
                                    <button class="btn-print" onclick="window.print()">Print / Save as PDF</button>
                                  </div>
                                </div>
                              </body>
                            </html>
                          `;
                          const printWindow = window.open('', '_blank');
                          if (printWindow) {
                            printWindow.document.write(reportHtml);
                            printWindow.document.close();
                          }
                        }}
                        className="p-1.5 rounded-xl bg-navy-bg hover:bg-navy-light border border-border-navy text-muted-grey hover:text-emerald transition cursor-pointer"
                        title="Download Session Report"
                      >
                        <FileText className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

      {/* =========================================================================
          SECTION 1: SECURITY & PRIVACY
          ========================================================================= */}
      <section className="space-y-2">
        <h2 className="text-xs font-black uppercase tracking-wider text-muted-grey px-1">
          Security &amp; Privacy
        </h2>
        <div className="bg-navy-card border border-border-navy rounded-3xl divide-y divide-border-navy/60 overflow-hidden shadow-sm">
          
          {/* App Passcode Lock (Entire Row Clickable) */}
          <button
            type="button"
            onClick={handleTogglePasscode}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-500 shrink-0">
                <Lock size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-heading">App Passcode Lock</div>
                <div className="text-xs text-muted-grey">
                  {passcodeEnabled ? "4-digit PIN lock enabled (Tap anywhere to disable)" : "Require 4-digit PIN to open ValarchiX"}
                </div>
              </div>
            </div>
            <div
              className={`px-3.5 py-1 rounded-full text-xs font-black transition border shrink-0 ${
                passcodeEnabled
                  ? "bg-emerald/15 text-emerald border-emerald/30"
                  : "bg-navy-bg text-muted-grey border-border-navy"
              }`}
            >
              {passcodeEnabled ? "ON" : "OFF"}
            </div>
          </button>

          {/* Change Passcode */}
          {passcodeEnabled && (
            <button
              onClick={() => setPasscodeModalOpen(true)}
              className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition text-left cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-400 shrink-0">
                  <Key size={18} />
                </div>
                <div>
                  <div className="text-sm font-bold text-heading">Change Passcode</div>
                  <div className="text-xs text-muted-grey">Update your 4-digit PIN code</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-muted-grey" />
            </button>
          )}

          {/* Clear Temporary Cache */}
          <button
            onClick={handleClearCache}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-2xl bg-rose-500/10 text-rose-500 shrink-0">
                <Trash2 size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-heading">Clear Temporary Cache</div>
                <div className="text-xs text-muted-grey">Reset local session state &amp; refresh financial cache</div>
              </div>
            </div>
            <ChevronRight size={16} className="text-muted-grey" />
          </button>

        </div>
      </section>

      {/* =========================================================================
          SECTION 2: APP EXPERIENCE
          ========================================================================= */}
      <section className="space-y-2">
        <h2 className="text-xs font-black uppercase tracking-wider text-muted-grey px-1">
          App Experience
        </h2>
        <div className="bg-navy-card border border-border-navy rounded-3xl divide-y divide-border-navy/60 overflow-hidden shadow-sm">
          
          {/* Appearance & Theme Toggle (Whole Row Clickable) */}
          <button
            type="button"
            onClick={handleToggleTheme}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-500 shrink-0">
                {theme === "dark" ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} className="text-slate-700 dark:text-amber-400" />}
              </div>
              <div>
                <div className="text-sm font-bold text-heading">Appearance &amp; Theme</div>
                <div className="text-xs text-muted-grey">
                  {theme === "dark" ? "Dark" : "Light"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-black bg-navy-bg border border-border-navy text-heading">
                {theme === "dark" ? "Dark" : "Light"}
              </span>
              <ChevronRight size={16} className="text-muted-grey" />
            </div>
          </button>

          {/* ValarchiX App PWA (Whole Row Clickable) */}
          <div
            onClick={() => {
              if (isPwaInstalled) {
                showToast("ValarchiX standalone app is active");
              } else {
                openPwaInstallFlow();
                showToast("Opening app install prompt...");
              }
            }}
            className="p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-2xl bg-emerald/10 text-emerald shrink-0">
                <Smartphone size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-heading">ValarchiX App</div>
                <div className="text-xs text-muted-grey">
                  {isPwaInstalled ? "App is installed & ready on your device" : "Install app on your home screen"}
                </div>
              </div>
            </div>
            {isPwaInstalled ? (
              <span className="bg-emerald/15 text-emerald border border-emerald/30 px-3 py-1 rounded-full text-xs font-black flex items-center gap-1">
                <CheckCircle2 size={12} />
                <span>INSTALLED</span>
              </span>
            ) : (
              <span className="bg-indigo-600 hover:bg-indigo-500 !text-white px-3.5 py-1.5 rounded-full text-xs font-black transition shadow-sm">
                Install App
              </span>
            )}
          </div>

          {/* What's New in ValarchiX */}
          <Link
            href="/whats-new"
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-2xl bg-emerald/10 text-emerald shrink-0">
                <Sparkles size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-heading">What&apos;s New in ValarchiX</div>
                <div className="text-xs text-muted-grey">Release update log &amp; platform improvements (v2.6.2)</div>
              </div>
            </div>
            <ChevronRight size={16} className="text-muted-grey" />
          </Link>

        </div>
      </section>

      {/* =========================================================================
          SECTION 3: SUPPORT & COMMUNITY
          ========================================================================= */}
      <section className="space-y-2">
        <h2 className="text-xs font-black uppercase tracking-wider text-muted-grey px-1">
          Support &amp; Community
        </h2>
        <div className="bg-navy-card border border-border-navy rounded-3xl divide-y divide-border-navy/60 overflow-hidden shadow-sm">
          
          {/* About ValarchiX */}
          <Link
            href="/about"
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-400 shrink-0">
                <Info size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-heading">About ValarchiX</div>
                <div className="text-xs text-muted-grey">Origin, mission &amp; first-principles financial companion</div>
              </div>
            </div>
            <ChevronRight size={16} className="text-muted-grey" />
          </Link>

          {/* Disclaimer & Policy */}
          <Link
            href="/disclaimer"
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-2xl bg-slate-500/10 text-slate-400 shrink-0">
                <FileText size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-heading">Financial Disclaimer</div>
                <div className="text-xs text-muted-grey">Educational tool principles &amp; zero financial advisory liability</div>
              </div>
            </div>
            <ChevronRight size={16} className="text-muted-grey" />
          </Link>

        </div>
      </section>

      {/* =========================================================================
          SIGN OUT BUTTON (Clean Style)
          ========================================================================= */}
      {session?.user && (
        <button
          onClick={handleSignOut}
          className="w-full p-4 sm:p-5 rounded-3xl bg-emerald hover:bg-emerald/90 text-slate-950 font-black text-sm flex items-center justify-between transition shadow-md shadow-emerald/20 cursor-pointer border border-emerald"
        >
          <div className="flex items-center gap-2.5">
            <LogOut size={18} />
            <span>Sign Out</span>
          </div>
          <ChevronRight size={16} />
        </button>
      )}

      {/* Footer Version Tag */}
      <div className="text-center text-xs text-muted-grey font-mono pt-2">
        வளர்ச்சி · ValarchiX v2.6.2
      </div>

      {/* =========================================================================
          MODALS
          ========================================================================= */}

      {/* Guest Feature Unlock Modal */}
      {loginPromptModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-navy-card border border-border-navy rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-5 shadow-2xl animate-slideDown">
            <div className="flex items-center justify-between border-b border-border-navy pb-3">
              <div className="flex items-center gap-2 text-emerald">
                <ShieldCheck size={22} />
                <h3 className="font-black text-base text-heading">Sign In to ValarchiX</h3>
              </div>
              <button onClick={() => setLoginPromptModalOpen(false)} className="text-muted-grey hover:text-heading cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs sm:text-sm text-heading font-black">
                {loginPromptFeature} is an exclusive feature for verified ValarchiX members.
              </p>
              <p className="text-xs text-muted-grey">
                Link your Google account to unlock all features:
              </p>
              
              <div className="space-y-2 text-xs text-muted-grey">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald shrink-0" />
                  <span><strong>App Security Lock</strong> (4-digit biometric / passcode)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald shrink-0" />
                  <span><strong>Financial DNA Cloud Records</strong> (History &amp; trends)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald shrink-0" />
                  <span><strong>Full Factsheet &amp; PDF Downloads</strong> across all tools</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald shrink-0" />
                  <span><strong>Cross-Device Sync</strong> (Mobile, Desktop &amp; Tablets)</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => signInWithGoogle("/profile")}
              className="w-full bg-white hover:bg-slate-100 text-slate-900 border border-slate-200 dark:border-white/15 font-black py-3.5 rounded-2xl text-xs sm:text-sm transition flex items-center justify-center gap-2.5 shadow-lg cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"/>
                <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/>
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
              </svg>
              <span>Continue with Google</span>
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen Set/Change Passcode Screen (Matches App Lock Gate UI) */}
      {passcodeModalOpen && (
        <div className="fixed inset-0 z-[99999] bg-slate-50/95 dark:bg-[#020817]/95 backdrop-blur-2xl flex flex-col items-center justify-start sm:justify-center p-4 py-8 sm:py-6 select-none min-h-[100dvh] overflow-y-auto animate-fadeIn transition-colors duration-200">
          {/* Ambient background glow accents */}
          <div className="absolute top-1/4 -left-20 w-80 h-80 bg-emerald-500/10 rounded-full blur-[100px] pointer-events-none" />
          <div className="absolute bottom-1/4 -right-20 w-80 h-80 bg-teal-500/10 rounded-full blur-[100px] pointer-events-none" />

          {/* Security Vault Card Container */}
          <div className="relative z-10 w-full max-w-sm mx-auto my-auto bg-white dark:bg-[#0c1322] border border-slate-200/90 dark:border-white/10 rounded-3xl p-5 sm:p-8 shadow-2xl text-center flex flex-col items-center space-y-4 sm:space-y-5 transition-colors duration-200">
            
            {/* ValarchiX Official Security Emblem */}
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl bg-slate-50 dark:bg-[#060b17] border border-emerald-500/40 p-2.5 shadow-xl shadow-emerald-500/10 flex items-center justify-center">
                <img
                  src="/logo.svg"
                  alt="ValarchiX"
                  className="w-full h-full object-contain pointer-events-none"
                />
              </div>
              <span className="absolute -bottom-1 -right-1 flex h-4 w-4">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-white dark:border-[#0c1322]"></span>
              </span>
            </div>

            {/* Heading & Subtitle */}
            <div className="space-y-1.5 pt-0.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck size={13} />
                <span>Device Passcode Security</span>
              </div>
              <div
                role="heading"
                aria-level={1}
                className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight"
              >
                {passcodeEnabled ? "Change Passcode PIN" : "Set 4-Digit Passcode"}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                Enter 4 digits to secure ValarchiX on this device
              </p>
            </div>

            {/* 4 Circular PIN Dots */}
            <div className="flex items-center justify-center gap-4 py-2">
              {[0, 1, 2, 3].map((index) => {
                const filled = currentPin.length > index;
                return (
                  <div
                    key={index}
                    className={`transition-all duration-200 ${
                      filled
                        ? "w-4 h-4 rounded-full bg-emerald-500 border border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.7)] scale-110"
                        : "w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800/80"
                    }`}
                  />
                );
              })}
            </div>

            {/* Tactile Keypad */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3 w-full max-w-[280px]">
              {KEYPAD_DIGITS.map((item) => (
                <button
                  key={item.num}
                  type="button"
                  onClick={() => handlePinKeyPress(item.num)}
                  className="h-13 sm:h-14 rounded-2xl bg-slate-100/90 hover:bg-slate-200 active:bg-emerald-500/15 border border-slate-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:active:bg-emerald-500/20 dark:border-white/10 transition-all flex flex-col items-center justify-center cursor-pointer shadow-sm active:scale-95 select-none"
                >
                  <span className="text-xl font-bold text-slate-900 dark:text-white tracking-tight leading-none pointer-events-none">
                    {item.num}
                  </span>
                  {item.sub && (
                    <span className="text-[9px] font-semibold tracking-widest text-slate-500 dark:text-slate-400 uppercase mt-0.5 leading-none pointer-events-none">
                      {item.sub}
                    </span>
                  )}
                </button>
              ))}
              
              {/* Row 4: Lock Icon */}
              <div className="h-13 sm:h-14 flex items-center justify-center text-slate-400 dark:text-slate-500 rounded-2xl pointer-events-none">
                <Lock size={18} />
              </div>

              {/* Row 4: Digit 0 */}
              <button
                type="button"
                onClick={() => handlePinKeyPress("0")}
                className="h-13 sm:h-14 rounded-2xl bg-slate-100/90 hover:bg-slate-200 active:bg-emerald-500/15 border border-slate-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:active:bg-emerald-500/20 dark:border-white/10 transition-all flex flex-col items-center justify-center cursor-pointer shadow-sm active:scale-95 select-none"
              >
                <span className="text-xl font-bold text-slate-900 dark:text-white tracking-tight leading-none pointer-events-none">
                  0
                </span>
                <span className="text-[9px] font-semibold tracking-widest text-slate-500 dark:text-slate-400 uppercase mt-0.5 leading-none pointer-events-none">
                  +
                </span>
              </button>

              {/* Row 4: Backspace Button */}
              <button
                type="button"
                onClick={handlePinDelete}
                className="h-13 sm:h-14 rounded-2xl bg-slate-100/90 hover:bg-rose-50 active:scale-95 border border-slate-200/80 text-slate-700 hover:text-rose-600 dark:bg-white/[0.06] dark:hover:bg-rose-500/20 dark:border-white/10 dark:text-slate-300 dark:hover:text-rose-400 transition-all flex items-center justify-center cursor-pointer shadow-sm select-none"
                title="Delete digit"
              >
                <Delete size={20} className="pointer-events-none" />
              </button>
            </div>

            {/* Cancel Button */}
            <div className="pt-2 w-full flex items-center justify-center min-h-[44px]">
              <button
                type="button"
                onClick={() => {
                  setPasscodeModalOpen(false);
                  setCurrentPin("");
                }}
                className="text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 border border-slate-200 dark:border-white/15 px-5 py-2.5 rounded-full transition cursor-pointer active:scale-95 shadow-sm"
              >
                Cancel &amp; Return to Profile
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Confirmation Modal: Sign Out */}
      {confirmSignOutOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-navy-card border border-border-navy rounded-3xl p-6 sm:p-7 max-w-sm w-full space-y-5 shadow-2xl animate-slideDown text-center">
            <div className="flex justify-center">
              <div className="p-3.5 rounded-full bg-emerald/10 text-emerald border border-emerald/20">
                <LogOut size={26} />
              </div>
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-black text-heading">Sign Out of ValarchiX?</h3>
              <p className="text-xs text-muted-grey">
                Your encrypted data and financial records are securely synced in the cloud.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmSignOutOpen(false)}
                className="flex-1 py-3 rounded-2xl border border-border-navy bg-navy-bg hover:bg-navy-light text-heading text-xs font-black transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeSignOut}
                className="flex-1 py-3 rounded-2xl bg-emerald hover:bg-emerald/90 text-slate-950 text-xs font-black transition shadow-md shadow-emerald/20 cursor-pointer border border-emerald"
              >
                Yes, Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Clear Temporary Cache */}
      {confirmClearCacheOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-navy-card border border-border-navy rounded-3xl p-6 sm:p-7 max-w-sm w-full space-y-5 shadow-2xl animate-slideDown text-center">
            <div className="flex justify-center">
              <div className="p-3.5 rounded-full bg-rose-500/10 text-rose-500 border border-rose-500/20">
                <Trash2 size={26} />
              </div>
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-black text-heading">Reset Session Cache?</h3>
              <p className="text-xs text-muted-grey">
                This clears temporary session variables. Your saved cloud records, DNA scores, and goals remain 100% safe.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearCacheOpen(false)}
                className="flex-1 py-3 rounded-2xl border border-border-navy bg-navy-bg hover:bg-navy-light text-heading text-xs font-black transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeClearCache}
                className="flex-1 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black transition shadow-md shadow-rose-500/20 cursor-pointer"
              >
                Reset Cache
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
