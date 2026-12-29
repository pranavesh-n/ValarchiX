import assert from "node:assert/strict";
import {
  IntelligenceCache,
  DEFAULT_CACHE_TTLS_MS,
  createIntelligenceService,
  createTregAdapter,
  type IntelligenceItem,
  type IntelligenceProvider,
  type IntelligenceResponse,
} from "../src/lib/intelligence";

function makeOk(
  category: "web" | "company",
  endpoint: string,
  items: IntelligenceItem[],
  includeSources = true
): IntelligenceResponse<IntelligenceItem> {
  return {
    provider: "mock",
    endpoint,
    category,
    status: "ok",
    validationStatus: "valid",
    freshness: "live",
    items,
    sources: includeSources
      ? items.filter((i) => i.url).map((i) => ({ title: i.title, url: i.url! }))
      : [],
    retrievedAt: new Date().toISOString(),
  };
}

async function run() {
  // 1. Different TTL policies by category
  assert(DEFAULT_CACHE_TTLS_MS.web < DEFAULT_CACHE_TTLS_MS.company, "company TTL > web TTL");
  assert(DEFAULT_CACHE_TTLS_MS.company < DEFAULT_CACHE_TTLS_MS.industry, "industry TTL > company TTL");

  // 2. Cache hit/miss, stale indicator, expiry, and invalidation with deterministic clock
  let fakeNow = 1_000_000;
  let webCalls = 0;
  let companyCalls = 0;

  const mockProvider: IntelligenceProvider = {
    name: "mock",
    supportedCategories: ["web", "company"],
    getAvailability: () => ({
      provider: "mock",
      available: true,
      freeOnly: true,
      supportedCategories: ["web", "company"],
    }),
    searchWeb: async (req) => {
      webCalls++;
      await new Promise((r) => setTimeout(r, 25));
      return makeOk("web", "treg.web.search:free", [
        { title: `Result: ${req.query}`, summary: "info", url: "https://www.rbi.org.in/" },
      ]);
    },
    identifyCompany: async (req) => {
      companyCalls++;
      return makeOk("company", "crustdata.companies.identify", [
        { title: req.domain || "Corp", summary: "bank", url: "https://hdfcbank.com" },
      ]);
    },
  };

  const cache = new IntelligenceCache({
    ttlsMs: { web: 1000, company: 5000, industry: 10000 },
    now: () => fakeNow,
  });
  const service = createIntelligenceService({ provider: mockProvider, cache });

  // Concurrent identical requests share 1 upstream call (in-flight dedupe)
  const [c1, c2] = await Promise.all([
    service.searchWeb({ query: "RBI repo rate" }),
    service.searchWeb({ query: "rbi repo rate " }),
  ]);
  assert.equal(webCalls, 1, "concurrent identical requests must deduplicate");
  assert.equal(c1.verificationStatus, "unverified_external");
  assert.equal(c2.validationStatus, "valid");

  // Cache hit within TTL
  fakeNow += 500;
  const hit = await service.searchWeb({ query: "RBI repo rate" });
  assert.equal(webCalls, 1, "second call within TTL must hit cache");
  assert.equal(hit.freshness, "cached");
  assert.equal(hit.cacheAgeMs, 500);

  // Near expiry (>= 80% TTL) marks freshness as `stale`
  fakeNow += 350;
  const stale = await service.searchWeb({ query: "RBI repo rate" });
  assert.equal(stale.freshness, "stale");

  // Expired web entry refetches, while company entry (longer TTL) stays cached
  await service.identifyCompany({ domain: "hdfcbank.com" });
  assert.equal(companyCalls, 1);
  fakeNow += 300; // web age = 1150 > 1000 (expired); company age = 300 < 5000 (cached)
  await service.searchWeb({ query: "RBI repo rate" });
  const compHit = await service.identifyCompany({ domain: "hdfcbank.com" });
  assert.equal(webCalls, 2, "expired web entry must refetch");
  assert.equal(companyCalls, 1, "company entry must still be cached");
  assert.equal(compHit.freshness, "cached");

  // Invalidate by policy
  const removed = service.invalidateCache("company");
  assert.equal(removed, 1);
  await service.identifyCompany({ domain: "hdfcbank.com" });
  assert.equal(companyCalls, 2, "invalidated company entry must refetch");

  const stats = service.getCacheStats();
  assert(stats.hits >= 3 && stats.misses >= 3 && stats.expirations >= 1 && stats.invalidations >= 1);

  // 3. Missing source info on web result -> `partial` validationStatus
  const noSourceService = createIntelligenceService({
    provider: {
      name: "nosrc",
      supportedCategories: ["web"],
      getAvailability: () => ({
        provider: "nosrc",
        available: true,
        freeOnly: true,
        supportedCategories: ["web"],
      }),
      searchWeb: async () =>
        makeOk("web", "mock.web", [{ title: "No URL item", summary: "text" }], false),
    },
  });
  const partialRes = await noSourceService.searchWeb({ query: "test" });
  assert.equal(partialRes.status, "ok");
  assert.equal(partialRes.validationStatus, "partial");

  // 4. Malformed provider response fails schema validation and is NOT cached
  let badCalls = 0;
  const malformedService = createIntelligenceService({
    provider: {
      name: "bad",
      supportedCategories: ["web"],
      getAvailability: () => ({
        provider: "bad",
        available: true,
        freeOnly: true,
        supportedCategories: ["web"],
      }),
      searchWeb: async () => {
        badCalls++;
        return { broken: true } as unknown as IntelligenceResponse<IntelligenceItem>;
      },
    },
  });
  const r1 = await malformedService.searchWeb({ query: "malformed" });
  const r2 = await malformedService.searchWeb({ query: "malformed" });
  assert.equal(r1.status, "error");
  assert.equal(r1.error?.code, "invalid_response");
  assert.equal(r2.status, "error");
  assert.equal(badCalls, 2, "malformed responses must NOT be cached");

  // 5. Disabled Treg returns graceful `provider_unavailable` without crashing
  const disabledService = createIntelligenceService({
    provider: createTregAdapter({ configOverride: { enabled: false, freeOnly: true, apiKey: "x" } }),
  });
  const disRes = await disabledService.searchWeb({ query: "repo rate" });
  assert.equal(disRes.status, "error");
  assert.equal(disRes.error?.code, "provider_unavailable");
  assert.equal(disabledService.getCacheStats().entries, 0);

  console.log("✅ ALL MILESTONE 3 CACHE, VALIDATION & INTELLIGENCESERVICE CHECKS PASSED");
}

run().catch((err) => {
  console.error("❌ MILESTONE 3 CHECK FAILED:", err);
  process.exit(1);
});
