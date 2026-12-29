import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  IntelligenceUsageTracker,
  IntelligenceCache,
  createIntelligenceService,
  getUsageConfig,
  type IntelligenceProvider,
} from "../src/lib/intelligence";
import { handleUsageGet } from "../src/lib/intelligence/http";

async function run() {
  // 1. Default config matches documented free-tier safety caps
  const defaultCfg = getUsageConfig({} as NodeJS.ProcessEnv);
  assert.equal(defaultCfg.enabled, true);
  assert.equal(defaultCfg.hourlyLimit, 50);
  assert.equal(defaultCfg.dailyLimit, 350);

  // 2. Deterministic clock test for accounting, cache hits, no double counting, hourly & daily resets
  let fakeNow = 10_000_000;
  let calls = 0;
  let failNext = false;

  const mockProvider: IntelligenceProvider = {
    name: "treg",
    supportedCategories: ["web", "company"],
    getAvailability: () => ({
      provider: "treg",
      available: true,
      freeOnly: true,
      supportedCategories: ["web", "company"],
    }),
    searchWeb: async (req) => {
      calls++;
      if (failNext) {
        failNext = false;
        return {
          provider: "treg",
          endpoint: "treg.web.search:free",
          category: "web",
          status: "error",
          validationStatus: "invalid",
          freshness: "unknown",
          items: [],
          sources: [],
          retrievedAt: new Date(fakeNow).toISOString(),
          error: { code: "rate_limited", message: "429", status: 429, retryable: false },
        };
      }
      return {
        provider: "treg",
        endpoint: "treg.web.search:free",
        category: "web",
        status: "ok",
        validationStatus: "valid",
        freshness: "live",
        latencyMs: 120,
        items: [{ title: req.query, summary: "ok", url: "https://www.rbi.org.in/" }],
        sources: [{ title: req.query, url: "https://www.rbi.org.in/" }],
        retrievedAt: new Date(fakeNow).toISOString(),
      };
    },
  };

  const tracker = new IntelligenceUsageTracker({
    configOverride: { enabled: true, hourlyLimit: 2, dailyLimit: 3 },
    now: () => fakeNow,
  });
  const cache = new IntelligenceCache({ ttlsMs: { web: 60_000 }, now: () => fakeNow });
  const service = createIntelligenceService({ provider: mockProvider, cache, usageTracker: tracker });

  // Request 1 (vaathi, miss -> upstream success)
  await service.searchWeb({ query: "q1", consumer: "vaathi" });
  // Request 2 (rest_api, cache hit -> must NOT increment upstreamCalls or quota!)
  await service.searchWeb({ query: "q1", consumer: "rest_api" });
  // Request 3 (internal, miss -> upstream failure + rateLimited)
  failNext = true;
  await service.searchWeb({ query: "q2", consumer: "internal" });

  let snap = service.getUsageSnapshot();
  assert.equal(calls, 2, "cache hit must NOT call provider");
  assert.equal(snap.totalRequests, 3);
  assert.equal(snap.cacheHits, 1);
  assert.equal(snap.cacheMisses, 2);
  assert.equal(snap.upstreamCalls, 2, "no double counting");
  assert.equal(snap.upstreamSucceeded, 1);
  assert.equal(snap.upstreamFailed, 1);
  assert.equal(snap.rateLimitEvents, 1);
  assert.equal(snap.byConsumer.vaathi, 1);
  assert.equal(snap.byConsumer.rest_api, 1);
  assert.equal(snap.byConsumer.internal, 1);
  assert.equal(snap.byEndpoint["treg.web.search:free"], 2);
  assert.equal(snap.quotaStatus, "hourly_exhausted");

  // Request 4: blocked by hourly cap BEFORE calling provider
  const blockedHour = await service.searchWeb({ query: "q3", consumer: "vaathi" });
  assert.equal(blockedHour.status, "error");
  assert.equal(blockedHour.error?.code, "quota_exceeded");
  assert.equal(calls, 2, "hourly cap must block upstream call");

  // Advance 1 hour -> hourly resets, 1 more call allowed (hits daily cap of 3)
  fakeNow += 60 * 60 * 1000;
  await service.searchWeb({ query: "q4", consumer: "vaathi" });
  assert.equal(calls, 3);
  snap = service.getUsageSnapshot();
  assert.equal(snap.quotaStatus, "daily_exhausted");

  const blockedDay = await service.searchWeb({ query: "q5", consumer: "vaathi" });
  assert.equal(blockedDay.error?.code, "quota_exceeded");
  assert.equal(calls, 3, "daily cap must block upstream call");

  // 3. Usage API authentication & response shape
  const anon = await handleUsageGet(new NextRequest("http://localhost:3000/api/intelligence/usage"), {
    authenticate: async () => ({ user: null }),
    service,
  });
  assert.equal(anon.status, 401);

  const authed = await handleUsageGet(new NextRequest("http://localhost:3000/api/intelligence/usage"), {
    authenticate: async () => ({ user: { id: "u1" } }),
    service,
  });
  assert.equal(authed.status, 200);
  const body = (await authed.json()) as Record<string, unknown>;
  assert.equal(body.scope, "in_memory_instance");
  assert.equal(body.upstreamCalls, 3);
  assert(body.cache && typeof body.cache === "object");

  // 4. Disabled tracking allows requests and reports tracking_disabled
  const disabledTracker = new IntelligenceUsageTracker({
    configOverride: { enabled: false, hourlyLimit: 1, dailyLimit: 1 },
  });
  assert.equal(disabledTracker.checkQuota().allowed, true);
  assert.equal(disabledTracker.getSnapshot().quotaStatus, "tracking_disabled");

  console.log("✅ ALL MILESTONE 6 USAGE TRACKING, QUOTA & API CHECKS PASSED");
}

run().catch((err) => {
  console.error("❌ MILESTONE 6 CHECK FAILED:", err);
  process.exit(1);
});
