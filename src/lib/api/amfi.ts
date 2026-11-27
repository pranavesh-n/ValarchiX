import fs from "fs";
import os from "os";
import path from "path";

export interface SchemeRecord {
  code: number;
  name: string;
  category: string;
  nav: number | null;
  assetClass: "Equity" | "Debt" | "Hybrid" | "Gold" | "Other";
}

interface CachedSchemesFile {
  timestamp: number;
  data: SchemeRecord[];
}

const CACHE_FILENAME = "schemes-cache.json";
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const AMFI_URL = "https://www.amfiindia.com/spages/NAVAll.txt";

let inFlightFetch: Promise<SchemeRecord[]> | null = null;

function getCacheCandidatePaths(): string[] {
  return [
    path.join(process.cwd(), CACHE_FILENAME),
    path.join(os.tmpdir(), `valarchix-${CACHE_FILENAME}`),
  ];
}

export function getWritableCachePath(filename: string): string {
  const cwdDir = process.cwd();
  try {
    fs.accessSync(cwdDir, fs.constants.W_OK);
    return path.join(cwdDir, filename);
  } catch {
    return path.join(os.tmpdir(), `valarchix-${filename}`);
  }
}

export function classifyAssetClass(category: string): SchemeRecord["assetClass"] {
  const lc = category.toLowerCase();
  if (
    lc.includes("equity") ||
    lc.includes("elss") ||
    lc.includes("small cap") ||
    lc.includes("mid cap") ||
    lc.includes("large cap") ||
    lc.includes("flexi cap") ||
    lc.includes("multi cap") ||
    lc.includes("contra") ||
    lc.includes("value") ||
    lc.includes("focused") ||
    lc.includes("dividend yield") ||
    lc.includes("thematic") ||
    lc.includes("sectoral") ||
    lc.includes("index") ||
    lc.includes("nifty") ||
    lc.includes("sensex") ||
    lc.includes("growth")
  ) {
    return "Equity";
  }
  if (
    lc.includes("debt") ||
    lc.includes("liquid") ||
    lc.includes("money market") ||
    lc.includes("overnight") ||
    lc.includes("ultra short") ||
    lc.includes("short duration") ||
    lc.includes("medium duration") ||
    lc.includes("long duration") ||
    lc.includes("gilt") ||
    lc.includes("corporate bond") ||
    lc.includes("credit risk") ||
    lc.includes("banking") ||
    lc.includes("floater") ||
    lc.includes("dynamic bond") ||
    lc.includes("low duration") ||
    lc.includes("income")
  ) {
    return "Debt";
  }
  if (
    lc.includes("hybrid") ||
    lc.includes("balanced") ||
    lc.includes("aggressive") ||
    lc.includes("conservative") ||
    lc.includes("arbitrage") ||
    lc.includes("equity savings") ||
    lc.includes("multi asset") ||
    lc.includes("retirement") ||
    lc.includes("children") ||
    lc.includes("solution oriented")
  ) {
    return "Hybrid";
  }
  if (lc.includes("gold") || lc.includes("silver") || lc.includes("commodit")) {
    return "Gold";
  }
  return "Other";
}

export function parseAMFIText(rawText: string): SchemeRecord[] {
  const schemes: SchemeRecord[] = [];
  const lines = rawText.split("\n");
  let currentCategory = "";

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (!trimmed.includes(";")) {
      if (trimmed.startsWith("Scheme Code")) continue;
      if (trimmed.toLowerCase().includes("scheme")) {
        currentCategory = trimmed;
      }
      continue;
    }

    const parts = trimmed.split(";");
    if (parts.length < 5) continue;

    const code = parseInt(parts[0], 10);
    if (isNaN(code)) continue;

    const name = parts[3]?.trim() || "";
    if (!name) continue;

    const navStr = parts[4]?.trim();
    const nav = navStr && navStr !== "N.A." ? parseFloat(navStr) : null;

    schemes.push({
      code,
      name,
      category: currentCategory,
      nav: nav !== null && !isNaN(nav) ? nav : null,
      assetClass: classifyAssetClass(currentCategory),
    });
  }

  return schemes;
}

function readCacheFile(): CachedSchemesFile | null {
  for (const filePath of getCacheCandidatePaths()) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      if (parsed && Array.isArray(parsed.data) && parsed.data.length > 0) {
        return parsed as CachedSchemesFile;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function readCachedSchemesSync(): SchemeRecord[] | null {
  return readCacheFile()?.data ?? null;
}

/**
 * Fetches AMFI NAVAll.txt with single-flight dedup, 15s timeout,
 * writable disk cache, and stale-cache fallback on upstream failure.
 */
export async function fetchAmfiSchemes(maxAgeMs = DEFAULT_TTL_MS): Promise<SchemeRecord[]> {
  const cached = readCacheFile();
  if (cached && cached.timestamp && Date.now() - cached.timestamp < maxAgeMs) {
    return cached.data;
  }

  if (inFlightFetch) {
    return inFlightFetch;
  }

  inFlightFetch = (async () => {
    try {
      const res = await fetch(AMFI_URL, {
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });

      if (!res.ok) {
        throw new Error(`AMFI API returned ${res.status}`);
      }

      const rawText = await res.text();
      const schemes = parseAMFIText(rawText);
      if (schemes.length === 0) {
        throw new Error("AMFI response parsed 0 schemes");
      }

      try {
        const writePath = getWritableCachePath(CACHE_FILENAME);
        fs.writeFileSync(
          writePath,
          JSON.stringify({ timestamp: Date.now(), data: schemes }),
          "utf-8"
        );
      } catch {
        // Non-critical cache write failure
      }

      return schemes;
    } catch (err) {
      if (cached?.data && cached.data.length > 0) {
        console.warn("AMFI upstream failed, serving stale cache:", err);
        return cached.data;
      }
      throw err;
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}
