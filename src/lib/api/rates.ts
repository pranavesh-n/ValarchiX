/**
 * Shared dynamic macro rates fetcher for ValarchiX APIs and Vaathi AI.
 * Reads live India CPI inflation from World Bank API with in-memory TTL cache
 * and optional environment variable overrides (no silent hardcoding).
 */

const WORLD_BANK_INDIA_CPI_URL =
  "https://api.worldbank.org/v2/country/IND/indicator/FP.CPI.TOTL.ZG?format=json&per_page=5";
const CACHE_TTL_MS = 60 * 60 * 1000;

export interface LiveRates {
  repoRate: number;
  bondYield10Y: number;
  inflationRate: number;
  equityPostTaxReturn: number;
  inflationSource: "live" | "env" | "fallback";
  sources: {
    inflationRate: "live" | "env" | "fallback";
    repoRate: "env" | "fallback";
    bondYield10Y: "env" | "fallback";
    equityPostTaxReturn: "env" | "fallback";
  };
  lastUpdated: string;
}

let cachedInflation: { value: number; fetchedAt: number } | null = null;

function parseEnvRate(key: string): number | null {
  const raw = process.env[key];
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 50 ? parsed : null;
}

async function fetchWorldBankInflation(): Promise<{
  value: number;
  source: "live" | "env" | "fallback";
}> {
  const envVal = parseEnvRate("INDIA_CPI_INFLATION");
  if (envVal !== null) {
    return { value: envVal, source: "env" };
  }

  if (cachedInflation && Date.now() - cachedInflation.fetchedAt < CACHE_TTL_MS) {
    return { value: cachedInflation.value, source: "live" };
  }

  try {
    const res = await fetch(WORLD_BANK_INDIA_CPI_URL, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (res.ok) {
      const json = await res.json();
      const entries = Array.isArray(json) && Array.isArray(json[1]) ? json[1] : [];
      const latest = entries.find((e: { value?: number | null }) => typeof e?.value === "number");
      if (latest && typeof latest.value === "number") {
        const rounded = Math.round(latest.value * 100) / 100;
        cachedInflation = { value: rounded, fetchedAt: Date.now() };
        return { value: rounded, source: "live" };
      }
    }
  } catch {
    // Fall back to baseline when World Bank API is unreachable
  }

  return { value: 6.0, source: "fallback" };
}

export async function getLiveRates(): Promise<LiveRates> {
  const inflation = await fetchWorldBankInflation();
  const envRepo = parseEnvRate("RBI_REPO_RATE");
  const envBond = parseEnvRate("INDIA_10Y_BOND_YIELD");
  const envEquity = parseEnvRate("EQUITY_POST_TAX_RETURN");

  return {
    repoRate: envRepo ?? 6.5,
    bondYield10Y: envBond ?? 6.95,
    inflationRate: inflation.value,
    equityPostTaxReturn: envEquity ?? 10.0,
    inflationSource: inflation.source,
    sources: {
      inflationRate: inflation.source,
      repoRate: envRepo !== null ? "env" : "fallback",
      bondYield10Y: envBond !== null ? "env" : "fallback",
      equityPostTaxReturn: envEquity !== null ? "env" : "fallback",
    },
    lastUpdated: new Date().toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
    }),
  };
}
