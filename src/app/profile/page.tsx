"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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

interface ReleaseMilestone {
  version: string;
  shortVersion: string;
  title: string;
  date: string;
  tag: string;
  tagColor: string;
  isLatest?: boolean;
  summary: string;
  featureGroups: {
    category: string;
    items: string[];
  }[];
}

const VALARCHIX_RELEASES: ReleaseMilestone[] = [
  {
    version: "v2.6.2",
    shortVersion: "v2.6.2",
    title: "Treg Proof-Grounded Vaathi AI, Intelligence APIs & Responsive UX Polish",
    date: "December 2026",
    tag: "Current Release",
    tagColor: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    isLatest: true,
    summary: "Delivers proof-grounded Vaathi AI reasoning via strict free-tier Treg intelligence, authenticated /api/intelligence/* endpoints, clean plain-text formula formatting, updated OpenAPI /docs, and dark/light & mobile-first UX fixes.",
    featureGroups: [
      {
        category: "Vaathi AI Reasoning & Treg Intelligence",
        items: [
          "Upgraded Vaathi AI to a multi-step reasoning loop with live proof citations, source links, and Groq TPM-safe model failover.",
          "Added centralized free-tier-only Treg intelligence layer (TREG_FREE_ONLY=true default), Zod validation, category-tiered caching, in-flight deduplication, and atomic hourly/daily quota caps.",
          "Added prompt-injection sanitization and untrusted-data boundaries for all retrieved external research snippets.",
          "Replaced raw LaTeX output with clean, readable Unicode plain-text formulas (×, ÷, ≈, →) automatically across responses.",
          "Exposed authenticated REST endpoints (/api/intelligence/search, /company, /industry, /usage) and updated /docs OpenAPI 3.0.3 spec."
        ]
      },
      {
        category: "UX, Theme Sync & Responsive Fixes",
        items: [
          "Fixed PIN lock screen (AppLockGate) theme syncing so Dark mode renders obsidian slate and Light mode renders crisp slate automatically.",
          "Updated GoalX Add Life Goal modal so the Custom inflation category has no forced 6% default and starts empty for user input.",
          "Redesigned What's New into a compact, mobile-first Sikkanam-style bottom sheet with pill filters and clean timeline cards.",
          "Hardened global responsiveness across phones, tablets, and desktops with viewport-fit safe areas, form control bounds, and Financial DNA tablet step tabs."
        ]
      }
    ]
  },
  {
    version: "v2.6.1",
    shortVersion: "v2.6.1",
    title: "SIP vs FD Tool, 48 AMC Factsheets, 7% Baseline Inflation & UI Improvements",
    date: "September 2026",
    tag: "Major Update",
    tagColor: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30",
    summary: "Featured release delivering the new SIP vs FD Head-to-Head Comparative Simulator, an expanded 48-AMC Official Factsheets vault, a calibrated 7.0% Indian household baseline inflation default across all engines, and platform-wide UI improvements.",
    featureGroups: [
      {
        category: "SIP vs FD Comparative Tool",
        items: [
          "Head-to-head comparative simulator (/sip-vs-fd) modeling monthly SIP equity compounding against fixed deposit compounding over 1–30 year horizons.",
          "Real-time integration with active RBI repo rates (6.50%) and 10Y sovereign benchmark yields (6.95%) via /api/rates.",
          "Tax-bracket drag analysis simulating post-tax returns under 0%, 5%, 10%, 15%, 20%, 25%, and 30% tax brackets vs equity LTCG (12.5%).",
          "Senior citizen FD bonus toggle (+0.50%), dual nominal vs real wealth charts, and mathematical transparency breakdown."
        ]
      },
      {
        category: "Additional AMC Factsheets Vault",
        items: [
          "Integrated official monthly factsheet and portfolio disclosure portals across 48 AMCs in India (SBI, HDFC, ICICI, Nippon, Kotak, PPFAS, Quant, Mirae, Motilal, DSP, Bandhan, Tata, and more).",
          "One-click direct links to fund houses' statutory disclosure pages and official scheme PDFs in /mutual-funds.",
          "5-Pillar fund evaluation framework: Rolling Returns, Alpha Consistency, Downside Protection (Sortino), Portfolio Concentration, and Direct vs Regular TER drag."
        ]
      },
      {
        category: "Prudent 7.0% Baseline Inflation Default",
        items: [
          "Calibrated universal baseline inflation to 7.00% across all 50+ calculators and diagnostic engines, reflecting real Indian household and lifestyle cost escalation.",
          "Centralized dynamic synchronization with /api/rates with full manual user override support and quick preset buttons (5% CPI, 7% Realistic, 10% Lifestyle/Education).",
          "Interactive inflation-adjusted purchasing power toggles on SIP, Step-Up SIP, SWP, Retirement, and Sovereign scheme calculators."
        ]
      },
      {
        category: "Universal UI Improvements & Theme System",
        items: [
          "Complete WCAG AA contrast compliance: rich, deep text in light mode (Slate-900 / Slate-800) and radiant text in dark mode with zero pale or washed-out fonts.",
          "Eliminated all hardcoded dark background blocks across the platform; pages like /portfolio-intelligence, /decision-replay, and /rent-vs-buy adapt cleanly to light and dark themes.",
          "Brand-new ValarchiX squircle logo emblem with radiant emerald gradient, subtle obsidian slate borders, and tactile spring click feedback.",
          "Dropdown menu icon containers redesigned to non-inverting tinted badges with smooth scaling on hover instead of turning into dark solid blobs.",
          "Seamless 6-tab mobile bottom navigation bar (Home, Engines, Tools, Calc, Vaathi, Profile) with zero text clipping or ellipsis on compact screens (320px–375px)."
        ]
      }
    ]
  },
  {
    version: "v2.5.0",
    shortVersion: "v2.5",
    title: "Sikkanam-Style Security OS, Passcode Vault & Account Architecture",
    date: "August 2026",
    tag: "Security & Cloud",
    tagColor: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30",
    summary: "Introduced enterprise-grade client-side encryption, a custom 4-digit in-app tactile passcode lock, and seamless 1-click Google OAuth cloud synchronization for user financial profiles.",
    featureGroups: [
      {
        category: "Client-Side Zero-Knowledge Encryption",
        items: [
          "Military-grade zero-knowledge encrypted vault storing personal financial metrics, goals, and diagnostic scores with ₹0 data leakage risk.",
          "End-to-end cryptographic privacy where sensitive financial figures are never stored in plain text."
        ]
      },
      {
        category: "4-Digit In-App Passcode Locking",
        items: [
          "Custom telephone-style numeric keypad with tactile sound and vibration feedback for rapid 4-digit passcode entry.",
          "Hardware-grade client-side PIN encryption with strictly isolated per-user session storage keys.",
          "Automatic session lock triggers on inactivity and app backgrounding."
        ]
      },
      {
        category: "Google OAuth & Cross-Device Cloud Sync",
        items: [
          "1-Click Google authentication with seamless session recovery from secure cloud tokens.",
          "Automatic cloud sync of user's Financial DNA diagnostics, GoalX targets, and profile metadata.",
          "Guest mode feature unlock modals gracefully onboarding visitors to authenticated cloud profiles."
        ]
      },
      {
        category: "Progressive Web App (PWA) 2.0",
        items: [
          "Native install prompt trigger ([⬇]) directly accessible from desktop and mobile headers.",
          "Real-time uninstallation detection using navigator.getInstalledRelatedApps() to clear stale cache.",
          "Offline edge caching for sub-second offline app launching."
        ]
      }
    ]
  },
  {
    version: "v2.3.0",
    shortVersion: "v2.3",
    title: "Financial DNA & GoalX Intelligence Engines",
    date: "July 2026",
    tag: "Intelligence Engines",
    tagColor: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30",
    summary: "Launched the flagship Financial DNA diagnostic engine and GoalX multi-tier goal planner, providing scientific financial scoring and automated goal SIP allocation.",
    featureGroups: [
      {
        category: "Financial DNA Diagnostic Engine",
        items: [
          "8 deterministic mathematical pillars: Emergency Runway, Needs/Income Ratio, Wants Velocity, Debt-to-Income (DTI), Term Cover Adequacy, Health Insurance Buffer, Equity Allocation Velocity, and Longevity Horizons.",
          "Objective 0-100 scoring algorithm free of subjective human bias or commission incentives.",
          "Personalized diagnostic prescription highlighting critical financial vulnerabilities and actionable remediation steps."
        ]
      },
      {
        category: "GoalX Multi-Goal Priority Planner",
        items: [
          "Multi-tier priority categorization: Must-Have (Survival/Retirement), Good-to-Have (Home/Vehicle), and Dream Goals (Travel/Luxury).",
          "Category-specific inflation escalators (e.g. 10% for education vs 6% CPI general inflation).",
          "Automated monthly SIP allocation engine distributing available savings across competing life goals.",
          "Probability-of-success metric modeling market return distributions."
        ]
      },
      {
        category: "Portfolio Intelligence & Beyond FDs",
        items: [
          "Portfolio Intelligence engine analyzing asset allocation balance, equity style tilts (Large/Mid/Small cap), and downside stress testing.",
          "Beyond Fixed Deposits Masterclass educating users on the hidden risk of inflation erosion and purchasing power decay."
        ]
      }
    ]
  },
  {
    version: "v2.0.0",
    shortVersion: "v2.0",
    title: "Advanced Actuarial Engines, Decision Replay & Brent-Dekker XIRR",
    date: "June 2026",
    tag: "Actuarial Math",
    tagColor: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
    summary: "Major release introducing deep actuarial simulations, the Decision Replay financial counterfactual machine, a robust Brent-Dekker XIRR solver, and 30-year Rent vs Buy math.",
    featureGroups: [
      {
        category: "Decision Replay (Financial Time Machine)",
        items: [
          "Historical counterfactual engine measuring the true opportunity cost of past purchases (e.g. buying a car or gadget vs investing in Nifty 50).",
          "Visualizes wealth divergence curves, lost compounding dividends, and financial regret index."
        ]
      },
      {
        category: "Rent vs Buy 30-Year Actuarial Engine",
        items: [
          "Full 30-year lifecycle simulation comparing home purchase (down payment, EMI amortization, property tax, maintenance, capital appreciation) vs renting.",
          "Simulates down payment opportunity cost invested in equity index funds alongside rent inflation growth.",
          "Identifies exact net worth crossover inflection point between renting and home ownership."
        ]
      },
      {
        category: "Brent-Dekker Robust XIRR Solver",
        items: [
          "Industry-grade Brent-Dekker root-finding numerical engine eliminating divergence, zero-derivative traps, and NaN anomalies.",
          "Multi-point logarithmic grid bracketing ([-0.999999, +10000.0]) capable of handling extreme, irregular, non-periodic cash flows.",
          "Interactive multiplier series (× [count]) for recurring cash flows with real-time subtext summaries and inflation-adjusted real yields."
        ]
      },
      {
        category: "Debt Funds & Actuarial Planners",
        items: [
          "Debt Funds Analyzer calculating Yield to Maturity (YTM), Macaulay Duration, Modified Duration, and interest rate sensitivity.",
          "Human Life Value (HLV) term insurance calculator and Child Legacy higher education escalating inflation planner."
        ]
      }
    ]
  },
  {
    version: "v1.8.0",
    shortVersion: "v1.8",
    title: "AMFI Master NAV Database & Multi-Format Broker Statement Parser",
    date: "May 2026",
    tag: "Data & Mutual Funds",
    tagColor: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/30",
    summary: "Direct AMFI master database integration powering official mutual fund analytics and multi-format broker statement ingestion.",
    featureGroups: [
      {
        category: "Official AMFI Master NAV Database",
        items: [
          "Direct integration with the Association of Mutual Funds in India (AMFI) official master NAV database.",
          "Zero-latency word-tokenized local cache search engine matching queries in any order with 0ms network lag.",
          "Comprehensive metrics: 1Y, 3Y, 5Y CAGR, annualized Volatility (Standard Deviation), Sharpe Ratio, and Sortino Ratio.",
          "Interactive rebased historical NAV performance charts against benchmark indices (Base 100)."
        ]
      },
      {
        category: "Multi-Format Statement Parser",
        items: [
          "Drag-and-drop parsing of broker statements in PDF, Excel (XLSX/XLS), and CSV exported from Zerodha, Groww, CAMS, and KFintech.",
          "Prefix-based fuzzy matching heuristics resolving scheme names despite typos, abbreviations, or missing spaces.",
          "Folio number filtering preventing account digits from corrupting valuation and units math.",
          "Direct vs Regular Total Expense Ratio (TER) compound drag calculator exposing hidden distributor fees."
        ]
      }
    ]
  },
  {
    version: "v1.5.0",
    shortVersion: "v1.5",
    title: "Sovereign Schemes Suite, Retirement Engines & Union Budget 2025 Tax Hub",
    date: "April 2026",
    tag: "Tax & Sovereign",
    tagColor: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30",
    summary: "Comprehensive tax optimization aligned with Union Budget revised slabs, sovereign retirement schemes (EPF, SSY, NPS, PPF), and FIRE/SWP decumulation models.",
    featureGroups: [
      {
        category: "Union Budget Tax Regime Hub",
        items: [
          "Fully aligned with revised New Tax Regime slabs (FY 2025-26 & FY 2026-27) up to ₹24L+.",
          "Section 87A rebate math modeling ₹0 tax for salaried individuals earning up to ₹12.75 Lakhs with the ₹75,000 standard deduction.",
          "Bracket Creep simulator demonstrating how nominal pay raises push taxpayers into higher effective brackets under inflation.",
          "Section 10(13A) HRA exemption optimization and TDS transactional tax calculator with missing PAN penalty rates."
        ]
      },
      {
        category: "Sovereign Schemes Simulators",
        items: [
          "Sukanya Samriddhi Yojana (SSY) 21-year sovereign savings model at the 8.2% tax-free interest rate.",
          "Employee Provident Fund (EPF) simulating 12% employee/employer splits, EPS ₹1,250 caps, and annual pay hikes.",
          "Public Provident Fund (PPF) 15-year compounding calculator with Section 80C tax benefits.",
          "National Pension System (NPS) Tier I & Tier II models with annuity vs lumpsum maturity splits.",
          "National Savings Certificate (NSC 7.7%) and Post Office Monthly Income Scheme (POMIS 7.4%)."
        ]
      },
      {
        category: "FIRE & SWP Early Retirement Models",
        items: [
          "FIRE (Financial Independence, Retire Early) simulator with Safe Withdrawal Rate (4% SWR) and monthly bridging SIP calculations.",
          "Systematic Withdrawal Plan (SWP) planner modeling post-retirement cash flows and sequence-of-returns risk."
        ]
      }
    ]
  },
  {
    version: "v1.2.0",
    shortVersion: "v1.2",
    title: "Vaathi (வாத்தி) Enterprise Financial AI Mentor",
    date: "March 2026",
    tag: "AI & LLM",
    tagColor: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30",
    summary: "Pioneered Vaathi AI, an institutional-grade financial assistant engineered with single-pass sub-second execution, zero-token guardrail interception, and multi-model failover.",
    featureGroups: [
      {
        category: "Single-Pass Sub-Second LLM Execution",
        items: [
          "Engineered single-pass execution delivering sub-second (~0.6s) response times by eliminating multi-turn tool calling latency.",
          "Achieved an 80% reduction in API token overhead and operational latency."
        ]
      },
      {
        category: "Zero-Token Edge Interceptor & Semantic Cache",
        items: [
          "0-Token Pre-LLM Guardrail Interceptor rejecting out-of-scope non-financial queries at the edge before hitting LLM models.",
          "Zero-latency semantic response cache delivering instantaneous responses (0ms network lag) for common financial questions."
        ]
      },
      {
        category: "Dynamic Multi-Model Failover & Solvers",
        items: [
          "Zero-downtime resilient failover routing requests across high-performance financial intelligence models.",
          "Direct integration with 25+ internal financial math solvers with robust parameter safeguards against ₹0 anomaly outputs."
        ]
      }
    ]
  },
  {
    version: "v1.0.0",
    shortVersion: "v1.0",
    title: "Birth of ValarchiX & Foundational Compounding OS",
    date: "February 2026",
    tag: "Genesis Milestone",
    tagColor: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    summary: "The inception of ValarchiX (வளர்ச்சி - Growth) as a zero-commission, zero-broker-bias financial knowledge operating system built on pure mathematics.",
    featureGroups: [
      {
        category: "Genesis Principles & Philosophy",
        items: [
          "Established core mission: «We don't tell what to pick, we tell how to pick» — empowering investors through first-principles financial mathematics rather than sponsored product recommendations.",
          "100% free, zero-commission, zero-broker-bias educational architecture."
        ]
      },
      {
        category: "Foundational Compounding Math Engines",
        items: [
          "Multi-frequency SIP Calculator supporting Daily, Weekly, Monthly, Quarterly, and Yearly investing intervals.",
          "Lumpsum Compound Interest simulator implementing official RBI quarterly compounding rules.",
          "Step-Up SIP Calculator modeling annual investment percentage and fixed nominal increments.",
          "Bank Fixed Deposit (FD) and Recurring Deposit (RD) compounding simulators."
        ]
      },
      {
        category: "Math Transparency & Debt Amortization",
        items: [
          "Collapsible 'How This is Calculated & Excel Replication' panels with formula proofs and Google Sheets replication formulas (FV, PMT, RATE).",
          "Home & Personal Loan EMI simulator with detailed principal vs interest amortization splits and prepayment savings modeling.",
          "Inflation Purchasing Power Decay simulator modeling the real future value of cash reserves."
        ]
      }
    ]
  }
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
  const [whatsNewModalOpen, setWhatsNewModalOpen] = useState(false);
  const [whatsNewSearchQuery, setWhatsNewSearchQuery] = useState("");
  const [selectedReleaseFilter, setSelectedReleaseFilter] = useState("ALL");
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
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

      // Check PWA Installation
      const isStandalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as any).standalone === true ||
        localStorage.getItem("valarchix_is_installed") === "true";
      setIsPwaInstalled(isStandalone);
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
          showToast(`Logged in successfully as ${name} ✅`);
        }
      } else if (event === "SIGNED_OUT") {
        sessionStorage.removeItem("valarchix_login_toast_shown");
      }
      loadData();
    });

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("valarchix_theme_changed", handleThemeEvent);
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
    showToast(`Switched to ${nextTheme === "light" ? "Light Mode ☀️" : "Dark Mode 🌙"}`);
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
          showToast(isUpdate ? "4-digit PIN updated successfully ✅" : "4-digit PIN enabled successfully ✅");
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
    showToast("Temporary session cache reset successfully ✅");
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
        <div className="absolute top-0 right-0 w-32 h-32 bg-emerald/10 rounded-full blur-3xl -z-10" />
        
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
                  {theme === "dark" ? "Currently using Dark Mode (Tap to switch to Light)" : "Currently using Light Mode (Tap to switch to Dark)"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-black bg-navy-bg border border-border-navy text-heading">
                {theme === "dark" ? "Dark 🌙" : "Light ☀️"}
              </span>
              <ChevronRight size={16} className="text-muted-grey" />
            </div>
          </button>

          {/* ValarchiX App PWA (Whole Row Clickable) */}
          <div
            onClick={() => {
              if (isPwaInstalled) {
                showToast("ValarchiX standalone app is active ✅");
              } else {
                window.dispatchEvent(new Event("valarchix_install_prompt"));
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
          <button
            onClick={() => setWhatsNewModalOpen(true)}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-navy-light/40 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-500 shrink-0">
                <Sparkles size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-heading">What&apos;s New in ValarchiX</div>
                <div className="text-xs text-muted-grey">Feature release notes &amp; suite updates</div>
              </div>
            </div>
            <ChevronRight size={16} className="text-muted-grey" />
          </button>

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
          <button
            onClick={() => setAboutModalOpen(true)}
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
          </button>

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
        வளர்ச்சி · ValarchiX v2.6.1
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
                  <span>🛡️ <strong>App Security Lock</strong> (4-digit biometric / passcode)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald shrink-0" />
                  <span>📊 <strong>Financial DNA Cloud Records</strong> (History &amp; trends)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald shrink-0" />
                  <span>📥 <strong>Full Factsheet &amp; PDF Downloads</strong> across all tools</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald shrink-0" />
                  <span>🎯 <strong>Cross-Device Sync</strong> (Mobile, Desktop &amp; Tablets)</span>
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
                {passcodeEnabled ? "Change Passcode PIN 🔐" : "Set 4-Digit Passcode 🔐"}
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

      {/* What's New Modal: Comprehensive ValarchiX Evolution Chronicle */}
      {whatsNewModalOpen && (() => {
        const query = whatsNewSearchQuery.toLowerCase().trim();
        const filteredReleases = VALARCHIX_RELEASES.filter((rel) => {
          // Version filter
          if (selectedReleaseFilter !== "ALL") {
            if (selectedReleaseFilter !== rel.shortVersion && selectedReleaseFilter !== rel.version) {
              return false;
            }
          }
          // Search query filter
          if (!query) return true;
          const matchVersion = rel.version.toLowerCase().includes(query);
          const matchTitle = rel.title.toLowerCase().includes(query);
          const matchSummary = rel.summary.toLowerCase().includes(query);
          const matchCategory = rel.featureGroups.some((fg) => fg.category.toLowerCase().includes(query));
          const matchItems = rel.featureGroups.some((fg) => fg.items.some((it) => it.toLowerCase().includes(query)));
          return matchVersion || matchTitle || matchSummary || matchCategory || matchItems;
        });

        const totalFeaturesCount = VALARCHIX_RELEASES.reduce(
          (acc, rel) => acc + rel.featureGroups.reduce((gAcc, g) => gAcc + g.items.length, 0),
          0
        );

        return (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn">
            <div className="bg-navy-card border-t sm:border border-border-navy rounded-t-3xl sm:rounded-3xl max-w-xl w-full max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">

              {/* Compact Sikkanam-style Gradient Header */}
              <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-2xl bg-white/15 border border-white/25 grid place-items-center shrink-0">
                    <Sparkles size={18} className="text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-base tracking-tight leading-tight truncate">
                      What&apos;s New
                    </h3>
                    <p className="text-[11px] text-white/85 truncate">
                      {VALARCHIX_RELEASES.length} releases • {totalFeaturesCount}+ features
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setWhatsNewModalOpen(false);
                    setWhatsNewSearchQuery("");
                    setSelectedReleaseFilter("ALL");
                  }}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 grid place-items-center transition cursor-pointer shrink-0"
                  aria-label="Close modal"
                >
                  <X size={16} className="text-white" />
                </button>
              </div>

              {/* Search & Pill Filters */}
              <div className="px-4 pt-3 pb-2.5 space-y-2.5 shrink-0 border-b border-border-navy/70 bg-navy-card">
                <div className="relative">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-grey" />
                  <input
                    type="text"
                    value={whatsNewSearchQuery}
                    onChange={(e) => setWhatsNewSearchQuery(e.target.value)}
                    placeholder="Search updates (e.g., XIRR, SIP, Tax, AMFI)…"
                    className="w-full bg-navy-bg text-heading placeholder:text-muted-grey text-xs pl-9 pr-8 py-2 rounded-full border border-border-navy focus:outline-none focus:ring-2 focus:ring-emerald/30 focus:border-emerald/60 transition"
                  />
                  {whatsNewSearchQuery && (
                    <button
                      onClick={() => setWhatsNewSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-grey hover:text-heading cursor-pointer p-1"
                      aria-label="Clear search"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-[11px] font-bold">
                  <button
                    onClick={() => setSelectedReleaseFilter("ALL")}
                    className={`px-3 py-1 rounded-full transition shrink-0 cursor-pointer border ${
                      selectedReleaseFilter === "ALL"
                        ? "bg-emerald text-slate-950 border-emerald shadow-sm"
                        : "bg-navy-bg text-muted-grey hover:text-heading border-border-navy"
                    }`}
                  >
                    All
                  </button>
                  {VALARCHIX_RELEASES.map((rel) => (
                    <button
                      key={rel.version}
                      onClick={() => setSelectedReleaseFilter(rel.shortVersion)}
                      className={`px-3 py-1 rounded-full transition shrink-0 cursor-pointer border ${
                        selectedReleaseFilter === rel.shortVersion
                          ? "bg-emerald text-slate-950 border-emerald shadow-sm"
                          : "bg-navy-bg text-muted-grey hover:text-heading border-border-navy"
                      }`}
                    >
                      {rel.shortVersion}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clean Scrollable Timeline List */}
              <div className="overflow-y-auto flex-1 px-4 py-3 space-y-3 bg-navy-bg/40">
                {filteredReleases.length === 0 ? (
                  <div className="text-center py-12 space-y-2.5">
                    <History size={30} className="mx-auto text-muted-grey/50" />
                    <div className="text-sm font-bold text-heading">No matching updates</div>
                    <p className="text-xs text-muted-grey">
                      Nothing matched &quot;{whatsNewSearchQuery}&quot;.
                    </p>
                    <button
                      onClick={() => {
                        setWhatsNewSearchQuery("");
                        setSelectedReleaseFilter("ALL");
                      }}
                      className="text-xs font-bold text-emerald hover:underline cursor-pointer"
                    >
                      Reset filters
                    </button>
                  </div>
                ) : (
                  filteredReleases.map((rel) => (
                    <div
                      key={rel.version}
                      className={`bg-navy-card border rounded-2xl p-4 space-y-3 transition ${
                        rel.isLatest
                          ? "border-emerald/45 shadow-sm"
                          : "border-border-navy"
                      }`}
                    >
                      {/* Compact Version + Date Row */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald/10 text-emerald border border-emerald/25 shrink-0">
                            {rel.version}
                          </span>
                          {rel.isLatest && (
                            <span className="text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald text-slate-950 shrink-0">
                              Latest
                            </span>
                          )}
                        </div>
                        <span className="flex items-center gap-1 text-[11px] text-muted-grey shrink-0">
                          <Calendar size={12} />
                          {rel.date}
                        </span>
                      </div>

                      {/* Title & Summary */}
                      <div className="space-y-1">
                        <h4 className="text-sm font-bold text-heading leading-snug">
                          {rel.title}
                        </h4>
                        <p className="text-xs text-muted-grey leading-relaxed">
                          {rel.summary}
                        </p>
                      </div>

                      {/* Clean Highlight Rows (no nested card clutter) */}
                      <div className="space-y-2.5 pt-2 border-t border-border-navy/60">
                        {rel.featureGroups.map((group, gIdx) => (
                          <div key={gIdx} className="space-y-1">
                            <div className="text-[11px] font-bold text-emerald uppercase tracking-wider">
                              {group.category}
                            </div>
                            <ul className="space-y-1 text-xs text-muted-grey leading-relaxed">
                              {group.items.map((item, iIdx) => (
                                <li key={iIdx} className="flex items-start gap-2">
                                  <CheckCircle2 size={13} className="text-emerald shrink-0 mt-0.5" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Minimal Bottom Bar */}
              <div className="px-4 py-3 border-t border-border-navy bg-navy-card shrink-0 flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-grey font-medium truncate">
                  v1.0 → v2.6.2 Live
                </span>
                <Link
                  href="/about"
                  onClick={() => setWhatsNewModalOpen(false)}
                  className="font-bold text-emerald hover:underline flex items-center gap-1 shrink-0"
                >
                  <span>About ValarchiX</span>
                  <ChevronRight size={13} />
                </Link>
              </div>

            </div>
          </div>
        );
      })()}

      {/* About ValarchiX Modal */}
      {aboutModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-navy-card border border-border-navy rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl animate-slideDown max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border-navy pb-3">
              <h3 className="font-black text-base text-heading flex items-center gap-2">
                <Info size={18} className="text-emerald" />
                <span>About ValarchiX</span>
              </h3>
              <button onClick={() => setAboutModalOpen(false)} className="text-muted-grey hover:text-heading cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3 text-xs text-muted-grey leading-relaxed">
              <p>
                <strong className="text-heading">«We don&apos;t tell what to pick, we tell how to pick»</strong> &mdash; ValarchiX is an institutional-grade, zero-commission financial knowledge operating system built for India.
              </p>
              <p>
                Unlike traditional fintech platforms that push high-commission regular mutual funds or sponsored loans, ValarchiX provides 100% mathematical, deterministic clarity with zero broker bias.
              </p>
              <div className="pt-2 text-center">
                <Link
                  href="/about"
                  onClick={() => setAboutModalOpen(false)}
                  className="text-xs font-black text-indigo-400 hover:underline"
                >
                  View Full About &amp; Architecture Page ➔
                </Link>
              </div>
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
