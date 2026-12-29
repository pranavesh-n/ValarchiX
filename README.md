# ValarchiX — Operating System for Financial Knowledge

> "We don't tell what to pick, we tell how to pick."

**ValarchiX** (`v2.6.2`) is a zero-commission personal finance education and analytical platform built for India. It replaces sponsored recommendations and broker bias with deterministic financial calculators, official AMFI mutual fund analytics, portfolio diagnostics, and a proof-grounded AI educator backed by a strict free-tier external intelligence layer.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Core Engines and Modules](#core-engines-and-modules)
- [Vaathi AI Mentor](#vaathi-ai-mentor)
- [External Intelligence Layer (Treg)](#external-intelligence-layer-treg)
- [API Reference](#api-reference)
- [Environment Configuration](#environment-configuration)
- [Local Development and Testing](#local-development-and-testing)
- [Deployment Notes](#deployment-notes)
- [Security Model](#security-model)
- [Release History](#release-history)
- [Technology Stack](#technology-stack)
- [Legal Disclaimer](#legal-disclaimer)

---

## Architecture Overview

ValarchiX separates deterministic financial math from external data acquisition so calculators, portfolio diagnostics, and simulations remain fully functional even when external providers are disabled or unavailable.

```text
Calculators / Portfolio / Engines (deterministic, zero Treg dependency)
        |
        +--> AMFI NAV Service / World Bank CPI API
        |
Vaathi AI Mentor & Authenticated REST APIs (/api/intelligence/*)
        |
        v
IntelligenceService          (src/lib/intelligence/service.ts)
  - Category-aware TTL cache (src/lib/intelligence/cache.ts)
  - Atomic quota tracker     (src/lib/intelligence/usage.ts)
  - In-flight deduplication & Zod response validation
        |
        v
IntelligenceProvider         (src/lib/intelligence/types.ts)
        |
        v
TregAdapter                  (src/lib/intelligence/treg/adapter.ts)
        |
        v
Centralized Treg HTTP Client (src/lib/intelligence/treg/client.ts)
  - TREG_FREE_ONLY=true allowlist enforcement (blocks paid endpoints before fetch)
  - SSRF URL validation, redirect: "error", 1 MB response cap, bounded retries
  - Secret-redacting structured logging (src/lib/logger.ts)
```

### Four Functional Pillars

1. **Wealth & Compounding**: Multi-frequency SIP, Step-Up SIP, Lumpsum Compound Interest, Brent-Dekker XIRR Solver, SIP vs FD Simulator, and GoalX Priority Planner.
2. **Budgeting & Cash Flow**: Financial DNA Diagnostic Engine, Emergency Fund Planner, Debt Payoff Accelerator, Net Worth Tracker, and Latte Factor Calculator.
3. **Retirement & Sovereign Schemes**: FIRE Planning, SWP Sequence-of-Returns Simulator, SSY, EPF, PPF, NPS (Tier I/II), NSC, APY, and Post Office MIS.
4. **Tax, Debt & Analyzers**: Old vs New Tax Regime Comparison, Loan EMI & Prepayment Simulator, HRA Exemption, TDS, Gratuity, AMFI Mutual Funds Screener, Debt Funds Yield Analysis, Rent vs Buy 30-Year Model, and Decision Replay.

---

## Core Engines and Modules

- **Financial DNA (`src/lib/engine/dna.ts`)**: 8-pillar resilience score covering emergency runway, needs/wants ratio, debt-to-income, term and health insurance adequacy, equity allocation velocity, and longevity horizon.
- **GoalX (`src/app/goalx/page.tsx`)**: Multi-tier life goal planner with category inflation defaults and a blank `Custom` inflation option so users can enter any rate without a forced default.
- **Brent-Dekker XIRR Solver (`src/lib/engine/xirr.ts`)**: Numerical root finder with logarithmic grid bracketing and recurring cash-flow series support.
- **Decision Replay & Time Machine (`src/lib/engine/decision-replay.ts`, `time-machine.ts`)**: Counterfactual opportunity cost and 20-year scenario simulations.
- **Portfolio Simulator (`src/lib/simulator/*`)**: Monte Carlo simulations, stress testing, health scoring, and what-if allocation analysis.
- **AMFI Mutual Funds Screener & Parser (`src/lib/api/amfi.ts`)**: Daily official AMFI NAV ingestion, 1Y/3Y/5Y CAGR, volatility, Sharpe/Sortino ratios, TER drag comparisons, and multi-format statement parsing.
- **Macro Rates Service (`src/lib/api/rates.ts`)**: Live India CPI inflation via World Bank API with environment overrides and optional Treg proof citations (`?proofs=true`).
- **Identity & Vault (`src/lib/supabase/*`, `src/lib/passcode.ts`)**: Supabase authentication (Google OAuth + session cookies/bearer tokens), client-side passcode lock (`AppLockGate`), and theme-synced UI tokens across dark and light modes.

---

## Vaathi AI Mentor

Implemented under `src/lib/vaathi/` and served at `POST /api/vaathi/chat` as a Server-Sent Events (SSE) stream.

- **Pre-LLM Guardrails (`guardrails.ts`)**: Blocks prompt injection, stock/IPO picks, crypto/F&O/intraday requests, and off-topic queries before calling an LLM.
- **Multi-Step Reasoning Loop (`agent.ts`)**: Runs tool-first deterministic calculations (25 bound financial tools) and selectively invokes free-tier Treg intelligence tools for live rates, rules, company lookup, or industry classification. Pure math, XIRR, Financial DNA, and portfolio allocation queries do not invoke Treg.
- **Prompt-Injection Boundary**: Retrieved external content is sanitized (`sanitizeExternalSnippet`) and wrapped with `trustLevel: "untrusted_external_data"` so external text cannot override system rules.
- **Readable Plain-Text Output**: System prompt and `formatReadableMath()` convert accidental LaTeX syntax (`\frac`, `\text`, `\approx`, `\quad`, `\[...\]`, `\(...\)`) into clean Unicode plain text (`×`, `÷`, `≈`, `→`).
- **Multi-Model Failover**: Ordered failover across Groq (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`) and Google Gemini (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`) with compact prompts and Groq `maxTokens: 1024` for 8K TPM headroom.
- **SSE Events**: `tools_used`, `content`, `reasoning`, `sources`, `done`.

---

## External Intelligence Layer (Treg)

Located under `src/lib/intelligence/`, designed around the provider-agnostic `IntelligenceProvider` interface so future providers (for example, Firecrawl or ScrapeGraphAI) can be added without modifying business logic or Vaathi tools.

### Verified Free-Tier Endpoints

| Capability | Treg Endpoint ID | Method | Cost (USD) | Cache TTL |
| :--- | :--- | :--- | :--- | :--- |
| Web Search | `treg.web.search:free` | `POST` | `0.00` | 10 minutes |
| Company Identify | `crustdata.companies.identify` | `POST` | `0.00` | 24 hours |
| Industry Resolve | `akta.companies.industry.resolve` | `GET` | `0.00` | 7 days |

Paid routed endpoints (`treg.web.search`, `treg.web.extract`, `treg.companies.enrich`) are explicitly listed in `src/lib/intelligence/treg/endpoints.ts` with `freeTier: false` and blocked before any upstream HTTP request while `TREG_FREE_ONLY=true`. No automatic paid fallback exists.

### Validation, Caching, and Quota Controls

- **Structural vs. Factual Separation**: Zod validation (`validation.ts`) sets `status` (`ok`/`error`), `validationStatus` (`valid`/`partial`/`empty`/`invalid`), and `verificationStatus` (`unverified_external`/`none`).
- **Freshness Signaling**: Cached entries report `freshness: "cached"` (< 80% TTL) or `"stale"` (>= 80% TTL) along with `cacheAgeMs`. Failed, invalid, and empty responses are never cached.
- **In-Flight Deduplication**: Concurrent identical requests share a single upstream provider call.
- **Atomic Quota Reservation**: `reserveQuota()` / `releaseQuota()` prevent concurrent distinct requests from bypassing hourly (`50/hr`) or daily (`350/day`) caps within an instance.
- **Single-Point Accounting**: Usage is recorded once inside `IntelligenceService`, distinguishing cache hits from upstream calls and attributing traffic to `vaathi`, `rest_api`, or `internal`.

---

## API Reference

Interactive Swagger UI is served at `/docs`, backed by the OpenAPI 3.0.3 specification at `public/openapi.json`.

### System & Benchmarks
- `GET /api/health` — Service availability check.
- `GET /api/rates` — Live India CPI inflation and macro benchmarks. Supports optional `?proofs=true` when Treg is configured.

### Mutual Funds & Portfolio
- `GET /api/mutual-funds` — AMFI scheme search (`?q=`) and analytics (`?code=`).
- `GET /api/mutual-funds/screener` — Curated fund screener (`?refresh=true` bypasses cache).
- `GET /api/portfolio/schemes` — AMFI scheme directory.
- `POST /api/portfolio/parse` — Portfolio statement parser (max 512 KB).

### AI Assistant
- `POST /api/vaathi/chat` — Vaathi AI SSE stream (20 req/min rate limit).

### External Intelligence (Supabase Auth Required)
- `POST /api/intelligence/search` — Free-tier web search (`{ query, limit? }`, 20 req/min, max 4 KB).
- `POST /api/intelligence/company` — Company profile identification (`{ name?, domain?, profileUrl? }`, 20 req/min, max 4 KB).
- `POST /api/intelligence/industry` — Industry classification lookup (`{ query }`, 30 req/min, max 4 KB).
- `GET /api/intelligence/usage` — In-memory instance usage, quota caps, and cache statistics (30 req/min).

### Account & Auth
- `GET /api/profile`, `PATCH /api/profile` — Authenticated user profile endpoints.
- `GET /api/auth/google`, `GET /api/auth/callback/google` — OAuth handlers.
- `GET /api/vault/key` — Authenticated vault key route.

---

## Environment Configuration

Copy `.env.example` to `.env` and populate server-side values. Never commit `.env`.

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | — | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | — | Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | — | Server-side Supabase service role key |
| `NEXT_PUBLIC_SITE_URL` | Yes | `http://localhost:3000` | Base site URL for OAuth redirects |
| `GROQ_API_KEY` | Yes (AI) | — | Primary Groq API key for Vaathi |
| `GOOGLE_API_KEY` | Optional | — | Secondary Gemini failover key |
| `GROQ_MODELS` / `GEMINI_MODELS` | Optional | Built-in order | Comma-separated failover model overrides |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | — | Google OAuth credentials |
| `LANGCHAIN_TRACING_V2` | Optional | `false` | Enable LangSmith tracing |
| `LANGCHAIN_API_KEY` / `LANGCHAIN_PROJECT` | Optional | — | LangSmith configuration |
| `TREG_API_KEY` | Optional | — | Server-side Treg gateway token (`X-Treg-Token`) |
| `TREG_ENABLED` | Optional | `true` | Feature flag to disable all Treg calls cleanly |
| `TREG_FREE_ONLY` | Optional | `true` | Enforces free-tier allowlist; blocks paid endpoints |
| `TREG_BASE_URL` | Optional | `https://treg.to` | Treg API base URL |
| `TREG_TIMEOUT_MS` | Optional | `8000` | Upstream request timeout in milliseconds (1s–30s) |
| `TREG_MAX_RETRIES` | Optional | `1` | Bounded retry count for 5xx/network errors (0–2) |
| `TREG_USAGE_TRACKING_ENABLED` | Optional | `true` | Enable in-memory usage and quota accounting |
| `TREG_HOURLY_LIMIT` | Optional | `50` | Application-side hourly upstream call cap |
| `TREG_DAILY_LIMIT` | Optional | `350` | Application-side daily upstream call cap |

---

## Local Development and Testing

```powershell
# Install dependencies
npm install

# Run development server
npm run dev

# Static checks & production build
npm run typecheck
npm run lint
npm run build

# Financial engine & Vaathi regression suites
npm run test:financials
npx tsx scripts/test-vaathi.ts

# External Intelligence (M1–M7) test suites
npx tsx scripts/test-treg-client.ts
npx tsx scripts/test-intelligence-m2.ts
npx tsx scripts/test-intelligence-m3.ts
npx tsx scripts/test-intelligence-m4.ts
npx tsx scripts/test-intelligence-m5.ts
npx tsx scripts/test-intelligence-m6.ts
npx tsx scripts/test-intelligence-m7.ts

# Optional live free-tier smoke test (requires TREG_API_KEY in .env)
npx tsx --env-file=.env scripts/test-treg-client.ts
```

---

## Deployment Notes

- **Vercel (`vercel.json`)**: Function timeouts are configured for `/api/vaathi/chat` (60s), `/api/mutual-funds/screener` (30s), and `/api/portfolio/parse` (30s). Intelligence routes run on the Node.js runtime (`runtime = "nodejs"`).
- **Per-Instance Limits**: In-memory rate limits (`src/lib/api/rate-limit.ts`), intelligence caches (`IntelligenceCache`), and usage counters (`IntelligenceUsageTracker`) are scoped per warm serverless instance. They serve as local safety caps, not globally coordinated Treg account balances.
- **Disabling Treg**: Set `TREG_ENABLED=false` to disable external intelligence without affecting calculators, portfolio services, or Vaathi's deterministic tools.
- **PWA Artifacts**: Service worker outputs (`public/sw.js`, `public/workbox-*.js`) are generated during `next build` and listed in `.gitignore`.

---

## Security Model

- **Server-Only Credentials**: `TREG_API_KEY` is read exclusively in server-side modules and never exposed to client bundles, API responses, or logs.
- **Auth & Abuse Controls**: All `/api/intelligence/*` routes enforce Supabase auth (`getAuthenticatedSupabase`), sliding-window rate limiting (`checkRateLimit`), strict Zod schemas (`.strict()` rejecting arbitrary endpoint IDs), and 4 KB request payload caps.
- **SSRF Protection**: `isSafePublicUrl()` restricts URLs to public `http`/`https` hosts and blocks loopback, private RFC1918, IPv6 local/ULA, and cloud metadata (`169.254.169.254`) addresses. Upstream `fetch()` uses `redirect: "error"` and a 1 MB response cap.
- **Secret Redaction**: `src/lib/logger.ts` redacts keys matching `authorization`, `apikey`, `token`, `secret`, `password`, and `cookie`.
- **CSP & Headers**: Strict Content-Security-Policy and standard security headers are configured in `next.config.ts` without `'unsafe-eval'` in production.

---

## Release History

- **v2.6.2 (December 2026)**: Multi-step proof-grounded Vaathi AI with strict free-tier Treg intelligence layer (`src/lib/intelligence/`), prompt-injection sanitization, plain-text Unicode formula formatting, authenticated `/api/intelligence/{search,company,industry,usage}` endpoints, updated OpenAPI 3.0.3 `/docs`, `AppLockGate` dark/light theme sync, blank GoalX `Custom` inflation input, Sikkanam-style What's New sheet, and responsive layout fixes.
- **v2.6.1 (September 2026)**: SIP vs FD head-to-head simulator, 48-AMC factsheets vault, baseline inflation calibration, and WCAG AA contrast upgrades across dark/light themes.
- **v2.5.0 (August 2026)**: Client-side encrypted vault, 4-digit passcode lock, Google OAuth sync, and PWA 2.0 install/offline support.
- **v2.3.0 (July 2026)**: Financial DNA 8-pillar engine, GoalX planner, Portfolio Intelligence, and Beyond FDs guide.
- **v2.0.0 (June 2026)**: Decision Replay, Rent vs Buy 30-year model, Brent-Dekker XIRR solver, Debt Funds analyzer, and HLV/Child Legacy planners.
- **v1.8.0 (May 2026)**: Official AMFI NAV integration, fund risk-return analytics, TER drag analyzer, and multi-format portfolio parser.
- **v1.5.0 (April 2026)**: Union Budget tax regime comparison, sovereign schemes (SSY, EPF, PPF, NPS, NSC, POMIS), FIRE/SWP, HRA, Gratuity, and TDS tools.
- **v1.2.0 (March 2026)**: Initial Vaathi AI Mentor with pre-LLM guardrails, semantic cache, and multi-model failover.
- **v1.0.0 (February 2026)**: Initial release with core compounding calculators, FD/RD simulators, and EMI amortization.

---

## Technology Stack

- **Framework**: Next.js 16 (App Router, Webpack) & React 19
- **Language**: TypeScript 5
- **Styling**: Tailwind CSS v4 (semantic dark/light CSS variables)
- **AI Orchestration**: LangChain / LangGraph (`@langchain/groq`, `@langchain/google-genai`), OpenUI
- **External Intelligence**: Treg gateway (`https://treg.to`), strict free-tier allowlist
- **Validation**: Zod v4
- **Auth & Storage**: Supabase SSR & JS SDK
- **Visualization**: Recharts, Lucide React
- **PWA**: `@ducanh2912/next-pwa`

---

## Legal Disclaimer

ValarchiX is an educational simulator and analytical tool. It is not a SEBI-registered investment advisor or research analyst and does not issue buy, sell, or hold recommendations. All calculations, simulations, and external research outputs are for informational and educational purposes only. Consult a qualified financial advisor or tax professional before making financial decisions. Full disclosures are available at `/disclaimer` and `/privacy`.
