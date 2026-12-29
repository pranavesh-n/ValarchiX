import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { z } from "zod";
import { handleIntelligencePost } from "../src/lib/intelligence/http";
import {
  createIntelligenceService,
  createTregAdapter,
  type IntelligenceItem,
  type IntelligenceProvider,
} from "../src/lib/intelligence";

const searchSchema = z.object({ query: z.string().trim().min(2).max(240), limit: z.number().int().min(1).max(10).optional() }).strict();
const companySchema = z.object({ name: z.string().trim().min(1).max(120).optional(), domain: z.string().trim().min(3).max(120).optional() }).strict().refine((v) => Boolean(v.name || v.domain));
const industrySchema = z.object({ query: z.string().trim().min(2).max(120) }).strict();

function makeReq(path: string, body: unknown, rawText?: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: rawText ?? JSON.stringify(body),
  });
}

async function run() {
  let providerCalls = 0;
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
      providerCalls++;
      return {
        provider: "treg",
        endpoint: "treg.web.search:free",
        category: "web",
        status: "ok",
        validationStatus: "valid",
        freshness: "live",
        servedBy: "tinyfish.web.search",
        chargedMicro: 0,
        latencyMs: 120,
        items: [{ title: `Hit: ${req.query}`, summary: "Verified", url: "https://www.rbi.org.in/" }],
        sources: [{ title: `Hit: ${req.query}`, url: "https://www.rbi.org.in/" }],
        retrievedAt: new Date().toISOString(),
      };
    },
    identifyCompany: async (req) => ({
      provider: "treg",
      endpoint: "crustdata.companies.identify",
      category: "company",
      status: "ok",
      validationStatus: "valid",
      freshness: "live",
      items: [{ title: req.domain || req.name || "Corp", summary: "Company profile", url: "https://hdfcbank.com" }],
      sources: [{ title: "HDFC Bank", url: "https://hdfcbank.com" }],
      retrievedAt: new Date().toISOString(),
    }),
    resolveIndustry: async (req) => ({
      provider: "treg",
      endpoint: "akta.companies.industry.resolve",
      category: "company",
      status: "ok",
      validationStatus: "valid",
      freshness: "live",
      items: [{ title: req.query, summary: "Industry code: IND_1", metadata: { code: "IND_1" } }],
      sources: [],
      retrievedAt: new Date().toISOString(),
    }),
  };

  const service = createIntelligenceService({ provider: mockProvider });
  const authOk = async () => ({ user: { id: "user-123" } });
  const authAnon = async () => ({ user: null });
  const rlOk = () => ({ allowed: true, headers: { "X-RateLimit-Remaining": "19" } });
  const rlBlocked = () => ({ allowed: false, headers: { "X-RateLimit-Remaining": "0", "Retry-After": "60" } });

  // 1. Unauthenticated request rejected with 401 before calling provider
  const unauthRes = await handleIntelligencePost(makeReq("/api/intelligence/search", { query: "RBI repo rate" }), {
    routePath: "/api/intelligence/search",
    rateLimitMax: 20,
    schema: searchSchema,
    execute: (s, i) => s.searchWeb(i),
    deps: { authenticate: authAnon, rateLimit: rlOk, service },
  });
  assert.equal(unauthRes.status, 401);
  assert.equal(providerCalls, 0, "unauthenticated request must NOT reach provider");

  // 2. Rate-limited request rejected with 429
  const rlRes = await handleIntelligencePost(makeReq("/api/intelligence/search", { query: "RBI repo rate" }), {
    routePath: "/api/intelligence/search",
    rateLimitMax: 20,
    schema: searchSchema,
    execute: (s, i) => s.searchWeb(i),
    deps: { authenticate: authOk, rateLimit: rlBlocked, service },
  });
  assert.equal(rlRes.status, 429);

  // 3. Invalid JSON, missing params, extra arbitrary endpoint field (.strict()), oversized body
  const badJson = await handleIntelligencePost(makeReq("/api/intelligence/search", null, "{bad"), {
    routePath: "/api/intelligence/search",
    rateLimitMax: 20,
    schema: searchSchema,
    execute: (s, i) => s.searchWeb(i),
    deps: { authenticate: authOk, rateLimit: rlOk, service },
  });
  assert.equal(badJson.status, 400);

  const arbitraryEndpoint = await handleIntelligencePost(
    makeReq("/api/intelligence/search", { query: "test", endpoint: "treg.web.extract" }),
    {
      routePath: "/api/intelligence/search",
      rateLimitMax: 20,
      schema: searchSchema,
      execute: (s, i) => s.searchWeb(i),
      deps: { authenticate: authOk, rateLimit: rlOk, service },
    }
  );
  assert.equal(arbitraryEndpoint.status, 400, "caller must NOT be allowed to pass arbitrary endpoint IDs");

  const oversized = await handleIntelligencePost(
    makeReq("/api/intelligence/search", null, JSON.stringify({ query: "x".repeat(5000) })),
    {
      routePath: "/api/intelligence/search",
      rateLimitMax: 20,
      schema: searchSchema,
      execute: (s, i) => s.searchWeb(i),
      deps: { authenticate: authOk, rateLimit: rlOk, service },
    }
  );
  assert.equal(oversized.status, 413);

  // 4. Valid authenticated search + cache reuse + no raw internals exposed
  const ok1 = await handleIntelligencePost(makeReq("/api/intelligence/search", { query: "RBI repo rate", limit: 3 }), {
    routePath: "/api/intelligence/search",
    rateLimitMax: 20,
    schema: searchSchema,
    execute: (s, i) => s.searchWeb(i),
    deps: { authenticate: authOk, rateLimit: rlOk, service },
  });
  assert.equal(ok1.status, 200);
  const body1 = (await ok1.json()) as Record<string, unknown>;
  assert.equal(body1.status, "ok");
  assert.equal(body1.freshness, "live");
  assert.equal(body1.servedBy, undefined, "internal servedBy should not leak unnecessarily");
  assert.equal(body1.chargedMicro, undefined, "internal billing meta should not leak");
  assert.equal(providerCalls, 1);

  const ok2 = await handleIntelligencePost(makeReq("/api/intelligence/search", { query: "RBI repo rate", limit: 3 }), {
    routePath: "/api/intelligence/search",
    rateLimitMax: 20,
    schema: searchSchema,
    execute: (s, i) => s.searchWeb(i),
    deps: { authenticate: authOk, rateLimit: rlOk, service },
  });
  const body2 = (await ok2.json()) as Record<string, unknown>;
  assert.equal(ok2.status, 200);
  assert.equal(body2.freshness, "cached", "repeated API call must reuse IntelligenceService cache");
  assert.equal(providerCalls, 1);

  // 5. Company identification & Industry resolution
  const compOk = await handleIntelligencePost(makeReq("/api/intelligence/company", { domain: "hdfcbank.com" }), {
    routePath: "/api/intelligence/company",
    rateLimitMax: 20,
    schema: companySchema,
    execute: (s, i) => s.identifyCompany(i),
    deps: { authenticate: authOk, rateLimit: rlOk, service },
  });
  assert.equal(compOk.status, 200);
  const compBody = (await compOk.json()) as { items: IntelligenceItem[] };
  assert.equal(compBody.items[0].title, "hdfcbank.com");

  const compMissing = await handleIntelligencePost(makeReq("/api/intelligence/company", {}), {
    routePath: "/api/intelligence/company",
    rateLimitMax: 20,
    schema: companySchema,
    execute: (s, i) => s.identifyCompany(i),
    deps: { authenticate: authOk, rateLimit: rlOk, service },
  });
  assert.equal(compMissing.status, 400);

  const indOk = await handleIntelligencePost(makeReq("/api/intelligence/industry", { query: "asset management" }), {
    routePath: "/api/intelligence/industry",
    rateLimitMax: 30,
    schema: industrySchema,
    execute: (s, i) => s.resolveIndustry(i),
    deps: { authenticate: authOk, rateLimit: rlOk, service },
  });
  assert.equal(indOk.status, 200);

  // 6. Disabled Treg returns safe 503
  const disabledService = createIntelligenceService({
    provider: createTregAdapter({ configOverride: { enabled: false, freeOnly: true, apiKey: "secret-key-xyz" } }),
  });
  const disRes = await handleIntelligencePost(makeReq("/api/intelligence/search", { query: "repo rate" }), {
    routePath: "/api/intelligence/search",
    rateLimitMax: 20,
    schema: searchSchema,
    execute: (s, i) => s.searchWeb(i),
    deps: { authenticate: authOk, rateLimit: rlOk, service: disabledService },
  });
  assert.equal(disRes.status, 503);
  const disText = await disRes.text();
  assert(!disText.includes("secret-key-xyz"), "error response must never leak API keys");

  console.log("✅ ALL MILESTONE 5 AUTHENTICATED API ROUTE CHECKS PASSED");
}

run().catch((err) => {
  console.error("❌ MILESTONE 5 CHECK FAILED:", err);
  process.exit(1);
});
