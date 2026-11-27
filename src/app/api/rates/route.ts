import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/api/rate-limit";

const WORLD_BANK_INDIA_CPI_URL =
  "https://api.worldbank.org/v2/country/IND/indicator/FP.CPI.TOTL.ZG?format=json&per_page=5";
const FALLBACK_INFLATION_RATE = 7.0;
const CACHE_TTL_MS = 60 * 60 * 1000;

let cachedInflation: { value: number; fetchedAt: number } | null = null;

async function getIndiaInflationRate(): Promise<{ inflationRate: number; source: "live" | "fallback" }> {
  if (cachedInflation && Date.now() - cachedInflation.fetchedAt < CACHE_TTL_MS) {
    return { inflationRate: cachedInflation.value, source: "live" };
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
        return { inflationRate: rounded, source: "live" };
      }
    }
  } catch {
    // Fall back to RBI baseline
  }

  return { inflationRate: FALLBACK_INFLATION_RATE, source: "fallback" };
}

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, "/api/rates", 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: rl.headers }
    );
  }

  const { inflationRate, source } = await getIndiaInflationRate();

  const rates = {
    repoRate: 6.50,
    bondYield10Y: 6.95,
    inflationRate,
    equityPostTaxReturn: 10.0,
    inflationSource: source,
    lastUpdated: new Date().toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
    }),
  };

  return NextResponse.json(rates, {
    headers: {
      ...rl.headers,
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
