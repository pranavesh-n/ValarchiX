/**
 * Unified External Intelligence Service for ValarchiX.
 * Coordinates provider availability, category-based caching, in-flight request
 * deduplication, and Zod structural validation on top of `IntelligenceProvider`.
 */

import { logger } from "@/lib/logger";
import {
  IntelligenceCache,
  buildIntelligenceCacheKey,
  type CachePolicyName,
  type IntelligenceCacheOptions,
  type IntelligenceCacheStats,
} from "./cache";
import {
  IntelligenceUsageTracker,
  type IntelligenceConsumer,
  type IntelligenceUsageTrackerOptions,
  type UsageSnapshot,
} from "./usage";
import { createTregAdapter } from "./treg/adapter";
import type {
  CompanyIdentifyRequest,
  IndustryResolveRequest,
  IntelligenceCategory,
  IntelligenceItem,
  IntelligenceProvider,
  IntelligenceResponse,
  ProviderAvailability,
  WebSearchRequest,
} from "./types";
import { validateIntelligenceResponse } from "./validation";

export interface IntelligenceServiceOptions {
  provider?: IntelligenceProvider;
  cache?: IntelligenceCache;
  cacheOptions?: IntelligenceCacheOptions;
  usageTracker?: IntelligenceUsageTracker;
  usageOptions?: IntelligenceUsageTrackerOptions;
}

function unavailableResponse(
  provider: string,
  endpoint: string,
  category: IntelligenceCategory,
  reason: string
): IntelligenceResponse<IntelligenceItem> {
  return {
    provider,
    endpoint,
    category,
    status: "error",
    validationStatus: "invalid",
    verificationStatus: "none",
    freshness: "unknown",
    items: [],
    sources: [],
    retrievedAt: new Date().toISOString(),
    error: {
      code: "provider_unavailable",
      message: reason,
      retryable: false,
    },
  };
}

export class IntelligenceService {
  private readonly provider: IntelligenceProvider;
  private readonly cache: IntelligenceCache;
  private readonly usage: IntelligenceUsageTracker;
  private readonly inFlight = new Map<string, Promise<IntelligenceResponse<IntelligenceItem>>>();

  constructor(options: IntelligenceServiceOptions = {}) {
    this.provider = options.provider ?? createTregAdapter();
    this.cache = options.cache ?? new IntelligenceCache(options.cacheOptions);
    this.usage = options.usageTracker ?? new IntelligenceUsageTracker(options.usageOptions);
  }

  getProviderAvailability(): ProviderAvailability {
    return this.provider.getAvailability();
  }

  getCacheStats(): IntelligenceCacheStats {
    return this.cache.getStats();
  }

  getUsageSnapshot(): UsageSnapshot & { cache: IntelligenceCacheStats } {
    return {
      ...this.usage.getSnapshot(),
      cache: this.cache.getStats(),
    };
  }

  invalidateCache(policy?: CachePolicyName): number {
    if (policy) {
      return this.cache.invalidateByPolicy(policy);
    }
    const count = this.cache.getStats().entries;
    this.cache.clear();
    return count;
  }

  private async executeCached(
    policy: CachePolicyName,
    category: IntelligenceCategory,
    endpoint: string,
    consumer: IntelligenceConsumer,
    params: Record<string, string | number | boolean | undefined>,
    invoke: () => Promise<IntelligenceResponse<IntelligenceItem>>
  ): Promise<IntelligenceResponse<IntelligenceItem>> {
    this.usage.recordRequest(consumer);

    const availability = this.provider.getAvailability();
    if (!availability.available) {
      return unavailableResponse(
        this.provider.name,
        endpoint,
        category,
        availability.reason || `${this.provider.name} provider is unavailable.`
      );
    }

    const cacheKey = buildIntelligenceCacheKey(this.provider.name, policy, params);
    const cached = this.cache.get(cacheKey);
    if (cached) {
      this.usage.recordCacheHit();
      return cached;
    }

    this.usage.recordCacheMiss();

    // Deduplicate concurrent identical requests to preserve free-tier quota
    const existing = this.inFlight.get(cacheKey);
    if (existing) {
      return existing;
    }

    // Atomically reserve a quota slot BEFORE starting the async upstream call
    // so concurrent distinct requests cannot bypass hourly/daily caps.
    const quota = this.usage.reserveQuota();
    if (!quota.allowed) {
      return {
        provider: this.provider.name,
        endpoint,
        category,
        status: "error",
        validationStatus: "invalid",
        verificationStatus: "none",
        freshness: "unknown",
        items: [],
        sources: [],
        retrievedAt: new Date().toISOString(),
        error: {
          code: "quota_exceeded",
          message: quota.message,
          retryable: false,
        },
      };
    }

    const task = (async () => {
      const startedAt = Date.now();
      let recorded = false;
      try {
        const raw = await invoke();
        const validated = validateIntelligenceResponse(raw, {
          provider: this.provider.name,
          endpoint,
          category,
        });
        this.usage.recordUpstreamCall({
          endpoint: validated.endpoint || endpoint,
          category,
          ok: validated.status === "ok",
          rateLimited: validated.error?.code === "rate_limited",
          latencyMs: validated.latencyMs ?? Date.now() - startedAt,
        });
        recorded = true;
        this.cache.set(cacheKey, policy, validated);
        return validated;
      } catch (err) {
        if (!recorded) {
          this.usage.recordUpstreamCall({
            endpoint,
            category,
            ok: false,
            latencyMs: Date.now() - startedAt,
          });
        }
        logger.warn("intelligence_service_error", {
          provider: this.provider.name,
          endpoint,
          category,
          error: err instanceof Error ? err.message : String(err),
        });
        return unavailableResponse(
          this.provider.name,
          endpoint,
          category,
          err instanceof Error ? err.message : "Intelligence provider call failed."
        );
      } finally {
        this.usage.releaseQuota();
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, task);
    return task;
  }

  async searchWeb(req: WebSearchRequest): Promise<IntelligenceResponse<IntelligenceItem>> {
    const limit = Math.min(Math.max(1, req.limit ?? 5), 10);
    const query = (req.query || "").trim();
    if (!query) {
      return {
        provider: this.provider.name,
        endpoint: "searchWeb",
        category: "web",
        status: "error",
        validationStatus: "invalid",
        verificationStatus: "none",
        freshness: "unknown",
        items: [],
        sources: [],
        retrievedAt: new Date().toISOString(),
        error: { code: "invalid_input", message: "Search query is required.", retryable: false },
      };
    }

    return this.executeCached(
      "web",
      "web",
      "searchWeb",
      req.consumer ?? "internal",
      { q: query, limit },
      () => this.provider.searchWeb({ query, limit })
    );
  }

  async identifyCompany(
    req: CompanyIdentifyRequest
  ): Promise<IntelligenceResponse<IntelligenceItem>> {
    if (!this.provider.identifyCompany) {
      return unavailableResponse(
        this.provider.name,
        "identifyCompany",
        "company",
        `Provider "${this.provider.name}" does not support identifyCompany.`
      );
    }

    return this.executeCached(
      "company",
      "company",
      "identifyCompany",
      req.consumer ?? "internal",
      { name: req.name, domain: req.domain, profileUrl: req.profileUrl },
      () => this.provider.identifyCompany!(req)
    );
  }

  async resolveIndustry(
    req: IndustryResolveRequest
  ): Promise<IntelligenceResponse<IntelligenceItem>> {
    if (!this.provider.resolveIndustry) {
      return unavailableResponse(
        this.provider.name,
        "resolveIndustry",
        "company",
        `Provider "${this.provider.name}" does not support resolveIndustry.`
      );
    }

    const query = (req.query || "").trim();
    if (!query) {
      return {
        provider: this.provider.name,
        endpoint: "resolveIndustry",
        category: "company",
        status: "error",
        validationStatus: "invalid",
        verificationStatus: "none",
        freshness: "unknown",
        items: [],
        sources: [],
        retrievedAt: new Date().toISOString(),
        error: { code: "invalid_input", message: "Industry query is required.", retryable: false },
      };
    }

    return this.executeCached(
      "industry",
      "company",
      "resolveIndustry",
      req.consumer ?? "internal",
      { q: query },
      () => this.provider.resolveIndustry!(req)
    );
  }
}

export function createIntelligenceService(
  options: IntelligenceServiceOptions = {}
): IntelligenceService {
  return new IntelligenceService(options);
}

export const intelligenceService = createIntelligenceService();
