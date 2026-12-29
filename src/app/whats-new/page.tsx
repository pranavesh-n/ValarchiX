"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  Sparkles,
  ShieldCheck,
  Zap,
  Scale,
  Calculator,
  Layers,
  Target,
  Clock,
  Cpu,
  Smartphone,
  Layout,
  Lock,
  TrendingUp,
} from "lucide-react";

type UpdateIconKey =
  | "sparkles"
  | "shield"
  | "zap"
  | "scale"
  | "calculator"
  | "layers"
  | "target"
  | "clock"
  | "cpu"
  | "smartphone"
  | "layout"
  | "lock"
  | "trending";

interface UpdateCard {
  icon: UpdateIconKey;
  title: string;
  badge: string;
  badgeTone: "emerald" | "teal" | "amber" | "sky" | "indigo";
  description: string;
}

interface ReleaseLog {
  version: string;
  month: string;
  isLatest?: boolean;
  tagline: string;
  updates: UpdateCard[];
}

const RELEASE_LOGS: ReleaseLog[] = [
  {
    version: "v2.6.2",
    month: "December 2026",
    isLatest: true,
    tagline: "Treg Proof-Grounded Vaathi AI, Free-Tier Intelligence APIs & Responsive UX Polish",
    updates: [
      {
        icon: "sparkles",
        title: "Proof-Grounded Vaathi AI Reasoning",
        badge: "AI & Real-Time Intelligence",
        badgeTone: "emerald",
        description:
          "Upgraded Vaathi AI to a multi-step reasoning loop with live proof citations, clickable source links, readable plain-text Unicode formulas (no raw LaTeX), and Groq TPM-safe failover.",
      },
      {
        icon: "shield",
        title: "Free-Tier Treg Intelligence Layer",
        badge: "Architecture & Security",
        badgeTone: "teal",
        description:
          "Centralized IntelligenceService with TREG_FREE_ONLY=true allowlisting, Zod schema validation, category-tiered caching, in-flight deduplication, atomic hourly/daily quota caps, and prompt-injection protection.",
      },
      {
        icon: "cpu",
        title: "Authenticated Intelligence APIs & Docs",
        badge: "Backend & OpenAPI",
        badgeTone: "sky",
        description:
          "Exposed /api/intelligence/search, /company, /industry, and /usage behind Supabase auth and rate limits, and updated the /docs OpenAPI 3.0.3 Swagger reference.",
      },
      {
        icon: "layout",
        title: "Theme Sync, GoalX & Responsive Polish",
        badge: "UX & Modern Interface",
        badgeTone: "amber",
        description:
          "Fixed AppLockGate dark/light theme syncing, removed the forced 6% default from GoalX Custom inflation, added iOS safe-area support, and refined tablet/mobile layouts across the app.",
      },
    ],
  },
  {
    version: "v2.6.1",
    month: "September 2026",
    tagline: "SIP vs FD Comparator, 48 AMC Factsheets, 7% Baseline Inflation & Contrast Upgrade",
    updates: [
      {
        icon: "scale",
        title: "SIP vs FD Head-to-Head Simulator",
        badge: "Comparators & Math",
        badgeTone: "emerald",
        description:
          "Side-by-side compounding simulator modeling marginal tax-slab drag against Equity LTCG (12.5%), live macro rates via /api/rates, and a senior citizen FD bonus toggle.",
      },
      {
        icon: "layers",
        title: "48 AMC Official Factsheets Vault",
        badge: "Mutual Funds & Data",
        badgeTone: "teal",
        description:
          "One-click access to statutory monthly factsheets and portfolio disclosures across 48 Indian AMCs paired with a 5-pillar fund evaluation guide.",
      },
      {
        icon: "trending",
        title: "Calibrated 7.0% Baseline Inflation",
        badge: "Financial Accuracy",
        badgeTone: "amber",
        description:
          "Standardized realistic Indian household inflation defaults across calculators with instant manual override and quick preset pills.",
      },
      {
        icon: "layout",
        title: "Universal WCAG AA Theme System",
        badge: "UX & Accessibility",
        badgeTone: "sky",
        description:
          "Removed hardcoded dark surfaces, improved dark/light text contrast, refined dropdown icon badges, and tuned the 6-tab mobile bottom navigation bar.",
      },
    ],
  },
  {
    version: "v2.5.0",
    month: "August 2026",
    tagline: "Encrypted Vault, 4-Digit Passcode Lock, Google OAuth Sync & PWA 2.0",
    updates: [
      {
        icon: "lock",
        title: "Zero-Knowledge Encrypted Vault",
        badge: "Security & Privacy",
        badgeTone: "emerald",
        description:
          "Client-side AES-GCM encryption protecting personal financial records, goals, and diagnostic snapshots without exposing plaintext data.",
      },
      {
        icon: "shield",
        title: "4-Digit In-App Passcode Lock",
        badge: "Access Control",
        badgeTone: "teal",
        description:
          "Per-user salted PIN hashing, tactile numeric keypad with keyboard support, and progressive lockout protection against repeated failed attempts.",
      },
      {
        icon: "smartphone",
        title: "Google OAuth & PWA 2.0",
        badge: "Cloud & Offline",
        badgeTone: "indigo",
        description:
          "One-click Google sign-in with cross-device profile syncing and improved Progressive Web App installation and offline service-worker support.",
      },
    ],
  },
  {
    version: "v2.3.0",
    month: "July 2026",
    tagline: "Financial DNA 8-Pillar Engine, GoalX Navigation & Portfolio Intelligence",
    updates: [
      {
        icon: "target",
        title: "Financial DNA & GoalX Engines",
        badge: "Diagnostic Engines",
        badgeTone: "emerald",
        description:
          "Introduced the 8-pillar resilience score (0–100) and multi-tier GoalX priority planner with inflation-escalated SIP distribution.",
      },
      {
        icon: "layers",
        title: "Portfolio Intelligence & Beyond FDs",
        badge: "Education & Analytics",
        badgeTone: "teal",
        description:
          "Added allocation overlap checks, equity tilt diagnostics, historical drawdown stress tests, and the Beyond FDs purchasing-power guide.",
      },
    ],
  },
  {
    version: "v2.0.0",
    month: "June 2026",
    tagline: "Decision Replay, Rent vs Buy 30-Year Engine & Brent-Dekker XIRR Solver",
    updates: [
      {
        icon: "clock",
        title: "Decision Replay & Rent vs Buy",
        badge: "Actuarial Simulators",
        badgeTone: "amber",
        description:
          "Launched counterfactual opportunity-cost replays and 30-year real estate vs renting + index investing crossover simulations.",
      },
      {
        icon: "calculator",
        title: "Brent-Dekker Numerical XIRR Solver",
        badge: "Mathematical Precision",
        badgeTone: "sky",
        description:
          "High-precision root finder with logarithmic grid bracketing and recurring cash-flow series support alongside Debt Funds yield metrics.",
      },
    ],
  },
  {
    version: "v1.8.0",
    month: "May 2026",
    tagline: "Official AMFI Master NAV Database & Statement Parser",
    updates: [
      {
        icon: "layers",
        title: "AMFI Screener & Risk Metrics",
        badge: "Market Data",
        badgeTone: "teal",
        description:
          "Direct daily AMFI NAV integration with 1Y/3Y/5Y CAGR, volatility, Sharpe and Sortino ratios, and Direct vs Regular TER drag math.",
      },
      {
        icon: "zap",
        title: "Multi-Format Statement Parser",
        badge: "Portfolio Import",
        badgeTone: "emerald",
        description:
          "Fuzzy-matching parser for broker CSV/Excel/plain-text statements with automatic folio sanitization and AMFI scheme mapping.",
      },
    ],
  },
  {
    version: "v1.5.0",
    month: "April 2026",
    tagline: "Union Budget Tax Regime Hub & Sovereign Savings Suite",
    updates: [
      {
        icon: "scale",
        title: "Old vs New Tax Regime Hub",
        badge: "Tax Planning",
        badgeTone: "amber",
        description:
          "Updated New Tax Regime slabs, Section 87A rebate calculations, HRA exemption math, Gratuity, and TDS rate tools.",
      },
      {
        icon: "shield",
        title: "Sovereign Pension & Savings Tools",
        badge: "Government Schemes",
        badgeTone: "emerald",
        description:
          "Dedicated calculators for SSY, EPF, PPF, NPS Tier I/II, NSC, APY, POMIS, FIRE, and SWP retirement cashflows.",
      },
    ],
  },
  {
    version: "v1.2.0",
    month: "March 2026",
    tagline: "Introducing Vaathi AI Financial Educator",
    updates: [
      {
        icon: "sparkles",
        title: "Vaathi AI Mentor",
        badge: "AI Assistant",
        badgeTone: "emerald",
        description:
          "Launched Valarchi Vaathi with pre-LLM scope guardrails, FAQ caching, multi-model failover, and 25 bound financial calculator tools.",
      },
    ],
  },
  {
    version: "v1.0.0",
    month: "February 2026",
    tagline: "Genesis Release — Core Compounding & Loan Amortization",
    updates: [
      {
        icon: "calculator",
        title: "Foundational Financial Calculators",
        badge: "Core Platform",
        badgeTone: "teal",
        description:
          "Initial release featuring SIP, Step-Up SIP, Lumpsum Compound Interest, FD, RD, and Loan EMI calculators with formula transparency.",
      },
    ],
  },
];

const BADGE_STYLES: Record<UpdateCard["badgeTone"], string> = {
  emerald: "bg-emerald/12 text-emerald border-emerald/25",
  teal: "bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25",
  amber: "bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25",
  sky: "bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25",
  indigo: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/25",
};

function renderUpdateIcon(key: UpdateIconKey) {
  const cls = "w-4.5 h-4.5";
  switch (key) {
    case "sparkles":
      return <Sparkles className={cls} />;
    case "shield":
      return <ShieldCheck className={cls} />;
    case "zap":
      return <Zap className={cls} />;
    case "scale":
      return <Scale className={cls} />;
    case "calculator":
      return <Calculator className={cls} />;
    case "layers":
      return <Layers className={cls} />;
    case "target":
      return <Target className={cls} />;
    case "clock":
      return <Clock className={cls} />;
    case "cpu":
      return <Cpu className={cls} />;
    case "smartphone":
      return <Smartphone className={cls} />;
    case "layout":
      return <Layout className={cls} />;
    case "lock":
      return <Lock className={cls} />;
    case "trending":
      return <TrendingUp className={cls} />;
  }
}

export default function WhatsNewPage() {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    [RELEASE_LOGS[0].version]: true,
  });

  const toggleRelease = (version: string) => {
    setExpanded((prev) => ({ ...prev, [version]: !prev[version] }));
  };

  return (
    <div className="max-w-5xl mx-auto px-1 sm:px-2 pb-16 space-y-8 animate-fadeIn">
      {/* Top Sub-Header Bar (Sikkanam-style) */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-border-navy">
        <Link
          href="/profile"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-grey hover:text-heading transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Profile</span>
        </Link>
        <div className="flex items-center gap-2 shrink-0">
          <img
            src="/logo.svg"
            alt="ValarchiX"
            className="w-7 h-7 rounded-lg object-contain border border-border-navy bg-navy-card p-0.5"
          />
          <span className="text-sm font-extrabold tracking-tight text-heading">
            ValarchiX
          </span>
        </div>
      </div>

      {/* Hero Heading */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald/12 border border-emerald/25 text-[11px] font-bold uppercase tracking-wider text-emerald">
            <Sparkles className="w-3.5 h-3.5" />
            Release Update Log
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-navy-card border border-border-navy text-[11px] font-semibold text-muted-grey">
            <Calendar className="w-3.5 h-3.5" />
            Last Updated: December 2026
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-heading leading-tight">
          What&apos;s New in ValarchiX
        </h1>
        <p className="text-sm sm:text-base text-muted-grey max-w-2xl leading-relaxed">
          The latest features, architectural upgrades, and continuous improvements shipped to ValarchiX. Currently on{" "}
          <span className="font-semibold text-heading">{RELEASE_LOGS[0].version}</span>.
        </p>
      </header>

      {/* Collapsible Monthly Release Cards */}
      <div className="space-y-5">
        {RELEASE_LOGS.map((release) => {
          const isOpen = Boolean(expanded[release.version]);
          return (
            <section
              key={release.version}
              className="bg-navy-card border border-border-navy rounded-2xl overflow-hidden shadow-sm transition-colors"
            >
              {/* Accordion Header */}
              <button
                type="button"
                onClick={() => toggleRelease(release.version)}
                className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 hover:bg-navy-light/35 transition text-left cursor-pointer"
                aria-expanded={isOpen}
              >
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <h2 className="text-base sm:text-lg font-extrabold text-heading tracking-tight">
                    {release.month}
                    {release.isLatest ? " (Latest)" : ""}
                  </h2>
                  <span className="font-mono text-xs font-semibold px-2.5 py-0.5 rounded-full bg-navy-bg border border-border-navy text-muted-grey">
                    {release.version}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="hidden sm:inline text-xs font-medium text-muted-grey">
                    {release.updates.length}{" "}
                    {release.updates.length === 1 ? "update" : "updates"}
                  </span>
                  <span className="w-7 h-7 rounded-full bg-emerald/12 border border-emerald/25 text-emerald grid place-items-center">
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </div>
              </button>

              {/* Accordion Body */}
              {isOpen && (
                <div className="px-5 sm:px-6 pb-6 pt-3 border-t border-border-navy/70 space-y-5">
                  <p className="text-sm italic font-medium text-emerald leading-relaxed">
                    &ldquo;{release.tagline}&rdquo;
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {release.updates.map((card) => (
                      <article
                        key={card.title}
                        className="bg-navy-bg/60 border border-border-navy rounded-2xl p-5 flex items-start gap-4 hover:border-emerald/35 transition-colors"
                      >
                        <div className="w-10 h-10 rounded-xl bg-emerald/10 border border-emerald/20 text-emerald grid place-items-center shrink-0">
                          {renderUpdateIcon(card.icon)}
                        </div>
                        <div className="space-y-2 min-w-0">
                          <h3 className="text-sm sm:text-base font-bold text-heading leading-snug">
                            {card.title}
                          </h3>
                          <span
                            className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${BADGE_STYLES[card.badgeTone]}`}
                          >
                            {card.badge}
                          </span>
                          <p className="text-xs sm:text-sm text-muted-grey leading-relaxed">
                            {card.description}
                          </p>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
