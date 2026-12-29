/**
 * Category-aware in-memory TTL cache for normalized intelligence responses.
 * Tracks hits, misses, expirations, and invalidations without external DB dependencies.
 */

import type { IntelligenceItem, IntelligenceResponse } from "./types";

export type CachePolicyName = "web" | "company" | "industry" | "seo" | "social";

export const DEFAULT_CACHE_TTLS_MS: Record<CachePolicyName, number> = {
  web: 10 * 60 * 1000, // 10 minutes — live rates/news change frequently
  company: 24 * 60 * 60 * 1000, // 24 hours — company identity is relatively stable
  industry: 7 * 24 * 60 * 60 * 1000, // 7 days — taxonomy codes rarely change
  seo: 6 * 60 * 60 * 1000, // 6 hours
  social: 5 * 60 * 1000, // 5 minutes
};

const STALE_THRESHOLD_RATIO = 0.8;

interface CacheEntry {
  policy: CachePolicyName;
  response: IntelligenceResponse<IntelligenceItem>;
  storedAt: number;
  expiresAt: number;
  ttlMs: number;
}

export interface IntelligenceCacheStats {
  entries: number;
  hits: number;
  misses: number;
  expirations: number;
  invalidations: number;
  hitRate: number;
}

export interface IntelligenceCacheOptions {
  ttlsMs?: Partial<Record<CachePolicyName, number>>;
  maxEntries?: number;
  now?: () => number;
}

export function buildIntelligenceCacheKey(
  provider: string,
  policy: CachePolicyName,
  params: Record<string, string | number | boolean | undefined>
): string {
  const normalized = Object.keys(params)
    .sort()
    .map((k) => {
      const v = params[k];
      return v === undefined ? "" : `${k}=${String(v).trim().toLowerCase()}`;
    })
    .filter(Boolean)
    .join("&");
  return `${provider}:${policy}:${normalized}`;
}

export class IntelligenceCache {
  private readonly store = new Map<string, CacheEntry>();
  private readonly ttlsMs: Record<CachePolicyName, number>;
  private readonly maxEntries: number;
  private readonly now: () => number;

  private hits = 0;
  private misses = 0;
  private expirations = 0;
  private invalidations = 0;

  constructor(options: IntelligenceCacheOptions = {}) {
    this.ttlsMs = { ...DEFAULT_CACHE_TTLS_MS, ...(options.ttlsMs || {}) };
    this.maxEntries = options.maxEntries ?? 300;
    this.now = options.now ?? (() => Date.now());
  }

  getTtlMs(policy: CachePolicyName): number {
    return this.ttlsMs[policy];
  }

  get(key: string): IntelligenceResponse<IntelligenceItem> | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }

    const current = this.now();
    if (current >= entry.expiresAt) {
      this.store.delete(key);
      this.expirations++;
      this.misses++;
      return null;
    }

    // Refresh insertion order for basic LRU eviction
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits++;

    const ageMs = Math.max(0, current - entry.storedAt);
    const freshness = ageMs >= entry.ttlMs * STALE_THRESHOLD_RATIO ? "stale" : "cached";

    return {
      ...entry.response,
      freshness,
      cacheAgeMs: ageMs,
    };
  }

  set(key: string, policy: CachePolicyName, response: IntelligenceResponse<IntelligenceItem>): void {
    // Never cache failed, malformed, or empty responses as successful results
    if (
      response.status !== "ok" ||
      response.validationStatus === "invalid" ||
      response.validationStatus === "empty" ||
      response.items.length === 0
    ) {
      return;
    }

    const ttlMs = this.ttlsMs[policy];
    if (ttlMs <= 0) return;

    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }

    const current = this.now();
    this.store.set(key, {
      policy,
      response,
      storedAt: current,
      expiresAt: current + ttlMs,
      ttlMs,
    });
  }

  invalidate(key: string): boolean {
    const deleted = this.store.delete(key);
    if (deleted) this.invalidations++;
    return deleted;
  }

  invalidateByPolicy(policy: CachePolicyName): number {
    let removed = 0;
    for (const [key, entry] of this.store.entries()) {
      if (entry.policy === policy) {
        this.store.delete(key);
        removed++;
      }
    }
    this.invalidations += removed;
    return removed;
  }

  clear(): void {
    this.invalidations += this.store.size;
    this.store.clear();
  }

  getStats(): IntelligenceCacheStats {
    const totalLookups = this.hits + this.misses;
    return {
      entries: this.store.size,
      hits: this.hits,
      misses: this.misses,
      expirations: this.expirations,
      invalidations: this.invalidations,
      hitRate: totalLookups > 0 ? Math.round((this.hits / totalLookups) * 1000) / 10 : 0,
    };
  }
}
