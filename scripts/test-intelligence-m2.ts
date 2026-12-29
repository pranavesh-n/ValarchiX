import assert from "node:assert/strict";
import {
  createTregAdapter,
  type IntelligenceProvider,
} from "../src/lib/intelligence";

async function run() {
  // 1. Extensibility check: a mock future provider satisfies IntelligenceProvider cleanly
  const futureProvider: IntelligenceProvider = {
    name: "firecrawl-mock",
    supportedCategories: ["web"],
    getAvailability: () => ({
      provider: "firecrawl-mock",
      available: true,
      freeOnly: true,
      supportedCategories: ["web"],
    }),
    searchWeb: async (req) => ({
      provider: "firecrawl-mock",
      endpoint: "mock.search",
      category: "web",
      status: "ok",
      validationStatus: "valid",
      freshness: "live",
      items: [{ title: req.query, summary: "mock", url: "https://example.com" }],
      sources: [{ title: req.query, url: "https://example.com" }],
      retrievedAt: new Date().toISOString(),
    }),
  };
  assert.equal(futureProvider.getAvailability().available, true);
  assert.equal((await futureProvider.searchWeb({ query: "NIFTY 50" })).provider, "firecrawl-mock");

  // 2. TregAdapter availability states
  assert.equal(
    createTregAdapter({ configOverride: { enabled: false, apiKey: "x" } }).getAvailability().available,
    false
  );
  assert.equal(
    createTregAdapter({ configOverride: { enabled: true, apiKey: "" } }).getAvailability().available,
    false
  );
  const avail = createTregAdapter({
    configOverride: { enabled: true, freeOnly: true, apiKey: "x" },
  }).getAvailability();
  assert.equal(avail.available, true);
  assert.equal(avail.freeOnly, true);
  assert.deepEqual(avail.supportedCategories, ["web", "company"]);

  // 3. searchWeb normalizes, deduplicates, strips unsafe URLs, and tracks endpoint/timestamps
  const searchAdapter = createTregAdapter({
    configOverride: { enabled: true, freeOnly: true, apiKey: "mock-key", maxRetries: 0 },
    fetchImpl: async (url) => {
      assert(String(url).endsWith("/call/treg.web.search:free"), `must use :free endpoint, got ${url}`);
      return new Response(
        JSON.stringify({
          _treg: { served_by: "tinyfish.web.search", charged_micro: 0 },
          output: {
            results: [
              { title: "RBI Press", url: "https://www.rbi.org.in/", snippet: "Repo rate", date: "2026-12-01" },
              { title: "Dup", url: "https://www.rbi.org.in/", snippet: "Duplicate" },
              { title: "Unsafe", url: "http://169.254.169.254/latest", snippet: "Blocked" },
              { title: "MoSPI CPI", url: "https://www.mospi.gov.in/", description: "Inflation data" },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
  });

  const searchRes = await searchAdapter.searchWeb({ query: "India repo rate", limit: 5 });
  assert.equal(searchRes.provider, "treg");
  assert.equal(searchRes.endpoint, "treg.web.search:free");
  assert.equal(searchRes.category, "web");
  assert.equal(searchRes.status, "ok");
  assert.equal(searchRes.validationStatus, "valid");
  assert.equal(searchRes.freshness, "live");
  assert.equal(searchRes.chargedMicro, 0);
  assert.equal(searchRes.servedBy, "tinyfish.web.search");
  assert.equal(searchRes.items.length, 2, "must dedupe and filter SSRF URLs");
  assert.equal(searchRes.sources.length, 2);
  assert(Date.parse(searchRes.retrievedAt) > 0, "retrievedAt must be valid ISO timestamp");

  // 4. Empty response & invalid input
  const emptyAdapter = createTregAdapter({
    configOverride: { enabled: true, freeOnly: true, apiKey: "mock-key", maxRetries: 0 },
    fetchImpl: async () =>
      new Response(JSON.stringify({ output: { results: [] }, _treg: { charged_micro: 0 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  });
  assert.equal((await emptyAdapter.searchWeb({ query: "nothing" })).validationStatus, "empty");
  const badInput = await emptyAdapter.searchWeb({ query: "   " });
  assert.equal(badInput.status, "error");
  assert.equal(badInput.error?.code, "invalid_input");

  // 5. Provider failure does not throw — returns normalized error envelope
  const failingAdapter = createTregAdapter({
    configOverride: { enabled: true, freeOnly: true, apiKey: "mock-key", maxRetries: 0 },
    fetchImpl: async () => new Response("rate limited", { status: 429 }),
  });
  const failRes = await failingAdapter.searchWeb({ query: "test" });
  assert.equal(failRes.status, "error");
  assert.equal(failRes.validationStatus, "invalid");
  assert.equal(failRes.error?.code, "rate_limited");
  assert.equal(failRes.error?.status, 429);

  // 6. identifyCompany (verified free endpoint) + invalid input guard
  const companyAdapter = createTregAdapter({
    configOverride: { enabled: true, freeOnly: true, apiKey: "mock-key", maxRetries: 0 },
    fetchImpl: async (url) => {
      assert(String(url).endsWith("/call/crustdata.companies.identify"));
      return new Response(
        JSON.stringify({
          _treg: { served_by: "crustdata", charged_micro: 0 },
          output: {
            companies: [
              { company_name: "HDFC Bank", company_website_domain: "hdfcbank.com", industry: "Banking" },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
  });
  const compRes = await companyAdapter.identifyCompany({ domain: "hdfcbank.com" });
  assert.equal(compRes.status, "ok");
  assert.equal(compRes.category, "company");
  assert.equal(compRes.items[0].title, "HDFC Bank");
  assert.equal(compRes.sources[0].url, "https://hdfcbank.com");
  const badComp = await companyAdapter.identifyCompany({});
  assert.equal(badComp.status, "error");
  assert.equal(badComp.error?.code, "invalid_input");

  // 7. resolveIndustry (verified free GET endpoint)
  const indAdapter = createTregAdapter({
    configOverride: { enabled: true, freeOnly: true, apiKey: "mock-key", maxRetries: 0 },
    fetchImpl: async (url) => {
      assert(String(url).includes("/call/akta.companies.industry.resolve?query=asset+management"));
      return new Response(
        JSON.stringify({
          _treg: { charged_micro: 0 },
          output: { results: [{ name: "Asset Management", code: "IND_42", score: 0.94 }] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
  });
  const indRes = await indAdapter.resolveIndustry({ query: "asset management" });
  assert.equal(indRes.status, "ok");
  assert.equal(indRes.items[0].title, "Asset Management");
  assert.equal(indRes.items[0].metadata?.code, "IND_42");

  console.log("✅ ALL MILESTONE 2 INTELLIGENCE PROVIDER & ADAPTER CHECKS PASSED");
}

run().catch((err) => {
  console.error("❌ MILESTONE 2 CHECK FAILED:", err);
  process.exit(1);
});
