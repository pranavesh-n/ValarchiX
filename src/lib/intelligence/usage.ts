/**
 * Centralized, in-memory intelligence usage tracker & quota guard.
 *
 * Scope note: On Vercel serverless deployments, counters live in-memory per
 * warm instance (no external DB/Redis dependency). They are application safety
 * caps based on Treg's documented free-tier limits (50/hr, 350/day), NOT an
 * authoritative global Treg account balance.
 */

import type { IntelligenceCategory } from "./types";

export type IntelligenceConsumer = "vaathi" | "rest_api" | "internal";

export interface UsageConfig {
  enabled: boolean;
  hourlyLimit: number;
  dailyLimit: number;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseBoolDefaultTrue(raw: string | undefined): boolean {
  if (raw === undefined || raw.trim() === "") return true;
  return raw.trim().toLowerCase() !== "false" && raw.trim() !== "0";
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getUsageConfig(env: NodeJS.ProcessEnv = process.env): UsageConfig {
  return {
    enabled: parseBoolDefaultTrue(env.TREG_USAGE_TRACKING_ENABLED),
    hourlyLimit: parsePositiveInt(env.TREG_HOURLY_LIMIT, 50),
    dailyLimit: parsePositiveInt(env.TREG_DAILY_LIMIT, 350),
  };
}

export interface UsageSnapshot {
  trackingEnabled: boolean;
  scope: "in_memory_instance";
  note: string;
  quotaStatus: "ok" | "hourly_exhausted" | "daily_exhausted" | "tracking_disabled";
  totalRequests: number;
  cacheHits: number;
  cacheMisses: number;
  upstreamCalls: number;
  upstreamSucceeded: number;
  upstreamFailed: number;
  rateLimitEvents: number;
  quotaExhaustedEvents: number;
  avgLatencyMs: number;
  hourly: {
    used: number;
    limit: number;
    remaining: number;
    resetAt: string;
  };
  daily: {
    used: number;
    limit: number;
    remaining: number;
    resetAt: string;
  };
  byEndpoint: Record<string, number>;
  byCategory: Record<string, number>;
  byConsumer: Record<string, number>;
}

export interface IntelligenceUsageTrackerOptions {
  configOverride?: Partial<UsageConfig>;
  now?: () => number;
}

export class IntelligenceUsageTracker {
  private readonly config: UsageConfig;
  private readonly now: () => number;

  private hourWindowStart: number;
  private dayWindowStart: number;
  private hourlyUpstream = 0;
  private dailyUpstream = 0;
  private inFlightReservations = 0;

  private totalRequests = 0;
  private cacheHits = 0;
  private cacheMisses = 0;
  private upstreamCalls = 0;
  private upstreamSucceeded = 0;
  private upstreamFailed = 0;
  private rateLimitEvents = 0;
  private quotaExhaustedEvents = 0;
  private latencySumMs = 0;
  private latencyCount = 0;

  private byEndpoint = new Map<string, number>();
  private byCategory = new Map<string, number>();
  private byConsumer = new Map<string, number>();

  constructor(options: IntelligenceUsageTrackerOptions = {}) {
    this.config = { ...getUsageConfig(), ...(options.configOverride || {}) };
    this.now = options.now ?? (() => Date.now());
    const start = this.now();
    this.hourWindowStart = start;
    this.dayWindowStart = start;
  }

  private rollWindows(): void {
    const current = this.now();
    if (current - this.hourWindowStart >= HOUR_MS) {
      this.hourWindowStart = current;
      this.hourlyUpstream = 0;
    }
    if (current - this.dayWindowStart >= DAY_MS) {
      this.dayWindowStart = current;
      this.dailyUpstream = 0;
    }
  }

  private bump(map: Map<string, number>, key: string): void {
    map.set(key, (map.get(key) || 0) + 1);
  }

  recordRequest(consumer: IntelligenceConsumer): void {
    if (!this.config.enabled) return;
    this.rollWindows();
    this.totalRequests++;
    this.bump(this.byConsumer, consumer);
  }

  recordCacheHit(): void {
    if (!this.config.enabled) return;
    this.cacheHits++;
  }

  recordCacheMiss(): void {
    if (!this.config.enabled) return;
    this.cacheMisses++;
  }

  /**
   * Check application-side hourly & daily caps BEFORE initiating an upstream Treg call.
   */
  checkQuota(): { allowed: true } | { allowed: false; reason: "hourly_exhausted" | "daily_exhausted"; message: string } {
    if (!this.config.enabled) return { allowed: true };
    this.rollWindows();

    if (this.hourlyUpstream + this.inFlightReservations >= this.config.hourlyLimit) {
      this.quotaExhaustedEvents++;
      return {
        allowed: false,
        reason: "hourly_exhausted",
        message: `Hourly intelligence quota cap reached (${this.config.hourlyLimit}/hr). Try again after window reset. Paid fallback is disabled.`,
      };
    }

    if (this.dailyUpstream + this.inFlightReservations >= this.config.dailyLimit) {
      this.quotaExhaustedEvents++;
      return {
        allowed: false,
        reason: "daily_exhausted",
        message: `Daily intelligence quota cap reached (${this.config.dailyLimit}/day). Try again tomorrow. Paid fallback is disabled.`,
      };
    }

    return { allowed: true };
  }

  /**
   * Atomically reserve a quota slot for an upcoming upstream call so concurrent
   * distinct requests cannot bypass hourly or daily caps within this instance.
   */
  reserveQuota(): { allowed: true } | { allowed: false; reason: "hourly_exhausted" | "daily_exhausted"; message: string } {
    const check = this.checkQuota();
    if (!check.allowed) return check;
    if (this.config.enabled) {
      this.inFlightReservations++;
    }
    return { allowed: true };
  }

  releaseQuota(): void {
    if (this.inFlightReservations > 0) {
      this.inFlightReservations--;
    }
  }

  recordUpstreamCall(entry: {
    endpoint: string;
    category: IntelligenceCategory;
    ok: boolean;
    rateLimited?: boolean;
    latencyMs?: number;
  }): void {
    if (!this.config.enabled) return;
    this.rollWindows();
    this.upstreamCalls++;
    this.hourlyUpstream++;
    this.dailyUpstream++;
    this.bump(this.byEndpoint, entry.endpoint);
    this.bump(this.byCategory, entry.category);

    if (entry.ok) {
      this.upstreamSucceeded++;
    } else {
      this.upstreamFailed++;
    }
    if (entry.rateLimited) {
      this.rateLimitEvents++;
    }
    if (typeof entry.latencyMs === "number" && Number.isFinite(entry.latencyMs) && entry.latencyMs >= 0) {
      this.latencySumMs += entry.latencyMs;
      this.latencyCount++;
    }
  }

  getSnapshot(): UsageSnapshot {
    this.rollWindows();
    const quotaStatus: UsageSnapshot["quotaStatus"] = !this.config.enabled
      ? "tracking_disabled"
      : this.hourlyUpstream >= this.config.hourlyLimit
        ? "hourly_exhausted"
        : this.dailyUpstream >= this.config.dailyLimit
          ? "daily_exhausted"
          : "ok";

    return {
      trackingEnabled: this.config.enabled,
      scope: "in_memory_instance",
      note: "Application-level in-memory counters for this serverless instance; not an authoritative Treg account-wide balance.",
      quotaStatus,
      totalRequests: this.totalRequests,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      upstreamCalls: this.upstreamCalls,
      upstreamSucceeded: this.upstreamSucceeded,
      upstreamFailed: this.upstreamFailed,
      rateLimitEvents: this.rateLimitEvents,
      quotaExhaustedEvents: this.quotaExhaustedEvents,
      avgLatencyMs:
        this.latencyCount > 0 ? Math.round(this.latencySumMs / this.latencyCount) : 0,
      hourly: {
        used: this.hourlyUpstream,
        limit: this.config.hourlyLimit,
        remaining: Math.max(0, this.config.hourlyLimit - this.hourlyUpstream),
        resetAt: new Date(this.hourWindowStart + HOUR_MS).toISOString(),
      },
      daily: {
        used: this.dailyUpstream,
        limit: this.config.dailyLimit,
        remaining: Math.max(0, this.config.dailyLimit - this.dailyUpstream),
        resetAt: new Date(this.dayWindowStart + DAY_MS).toISOString(),
      },
      byEndpoint: Object.fromEntries(this.byEndpoint.entries()),
      byCategory: Object.fromEntries(this.byCategory.entries()),
      byConsumer: Object.fromEntries(this.byConsumer.entries()),
    };
  }
}
