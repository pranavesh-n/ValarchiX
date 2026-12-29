/**
 * Backward-compatible Treg helper exports for existing Vaathi AI tools and rates API.
 * Delegates all upstream HTTP, free-tier enforcement, timeouts, retries, SSRF checks,
 * and secret-redacting logging to `src/lib/intelligence/treg/`.
 */

import {
  callTregEndpoint,
  getTregConfig,
  intelligenceService,
  isSafePublicUrl,
  isTregConfigured as isTregReady,
  normalizeTregSearchPayload,
  TregError,
} from "@/lib/intelligence";

export { isSafePublicUrl };

export interface ProofSource {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
  provider?: string;
}

export interface TregSearchResponse {
  configured: boolean;
  query: string;
  results: ProofSource[];
  provider?: string;
  cached?: boolean;
  error?: string;
}

export interface TregExtractResponse {
  configured: boolean;
  url: string;
  title?: string;
  content: string;
  provider?: string;
  error?: string;
}

export function getTregToken(): string {
  return getTregConfig().apiKey;
}

export function isTregConfigured(): boolean {
  return isTregReady();
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

/**
 * Normalize heterogeneous provider rows returned by Treg's routed search endpoint.
 */
export function normalizeTregSearchResults(payload: unknown, limit = 5): {
  results: ProofSource[];
  provider?: string;
} {
  const { items, servedBy } = normalizeTregSearchPayload(payload, limit);
  return {
    provider: servedBy,
    results: items.map((item) => ({
      title: item.title,
      url: item.url || "",
      snippet: item.summary,
      publishedDate: item.publishedAt,
      provider: servedBy,
    })),
  };
}

export async function tregWebSearch(
  query: string,
  options: { limit?: number; contents?: boolean; freeTier?: boolean } = {}
): Promise<TregSearchResponse> {
  const cleanQuery = cleanText(query, 300);
  const limit = Math.min(Math.max(1, options.limit ?? 5), 10);

  if (!cleanQuery) {
    return { configured: isTregConfigured(), query: "", results: [], error: "Search query is empty." };
  }

  // Strictly route through IntelligenceService (free-tier-only + category cache + schema validation)
  const res = await intelligenceService.searchWeb({ query: cleanQuery, limit });
  if (res.status === "error") {
    return {
      configured:
        res.error?.code !== "provider_unavailable" &&
        res.error?.code !== "unconfigured" &&
        res.error?.code !== "disabled",
      query: cleanQuery,
      results: [],
      error: res.error?.message,
    };
  }

  return {
    configured: true,
    query: cleanQuery,
    results: res.items.map((item) => ({
      title: item.title,
      url: item.url || "",
      snippet: item.summary,
      publishedDate: item.publishedAt,
      provider: res.servedBy,
    })),
    provider: res.servedBy,
    cached: res.freshness === "cached" || res.freshness === "stale",
  };
}

export async function tregWebExtract(targetUrl: string): Promise<TregExtractResponse> {
  const cleanUrl = cleanText(targetUrl, 1000);
  if (!isSafePublicUrl(cleanUrl)) {
    return {
      configured: isTregConfigured(),
      url: cleanUrl,
      content: "",
      error: "Blocked URL: only valid public http/https URLs are allowed.",
    };
  }

  try {
    const { data, meta } = await callTregEndpoint<Record<string, unknown>>("treg.web.extract", {
      body: { url: cleanUrl },
    });

    const output = data.output && typeof data.output === "object" ? (data.output as Record<string, unknown>) : {};
    const pages = Array.isArray(output.pages) ? output.pages : [];
    const first = pages[0] && typeof pages[0] === "object" ? (pages[0] as Record<string, unknown>) : {};

    const title = cleanText(first.title || output.title || "", 200) || undefined;
    const rawContent = first.markdown || first.content || first.text || output.markdown || output.content || "";
    const content = cleanText(rawContent, 4000);

    return {
      configured: true,
      url: cleanUrl,
      title,
      content,
      provider: meta.servedBy,
    };
  } catch (err) {
    if (err instanceof TregError) {
      return {
        configured: err.code !== "unconfigured" && err.code !== "disabled",
        url: cleanUrl,
        content: "",
        error: err.message,
      };
    }
    return {
      configured: isTregConfigured(),
      url: cleanUrl,
      content: "",
      error: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

export function dedupeSources(sources: ProofSource[]): ProofSource[] {
  const seen = new Set<string>();
  const out: ProofSource[] = [];
  for (const s of sources) {
    if (!s?.url || !isSafePublicUrl(s.url) || seen.has(s.url)) continue;
    seen.add(s.url);
    out.push(s);
  }
  return out;
}
