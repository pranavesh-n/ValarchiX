import assert from "node:assert/strict";
import {
  callTregEndpoint,
  getTregConfig,
  getFreeTierAllowlist,
  assertEndpointAllowed,
  isSafePublicUrl,
  TregError,
} from "../src/lib/intelligence/treg";
import { tregWebSearch, tregWebExtract } from "../src/lib/api/treg";

async function run() {
  // 1. Default config enforces enabled=true and freeOnly=true
  const defaultCfg = getTregConfig({} as NodeJS.ProcessEnv);
  assert.equal(defaultCfg.enabled, true, "TREG_ENABLED should default to true");
  assert.equal(defaultCfg.freeOnly, true, "TREG_FREE_ONLY should default to true");
  assert.equal(defaultCfg.baseUrl, "https://treg.to");

  // 2. Allowlist contains ONLY verified free endpoints with costUsd === 0
  const allowlist = getFreeTierAllowlist();
  assert(allowlist.length >= 1, "free-tier allowlist must not be empty");
  for (const ep of allowlist) {
    assert.equal(ep.freeTier, true, `${ep.id} must be marked freeTier`);
    assert.equal(ep.costUsd, 0, `${ep.id} must have costUsd === 0`);
  }
  assert.equal(assertEndpointAllowed("treg.web.search:free", true).id, "treg.web.search:free");

  // 3. PROOF: Paid & unverified endpoints are BLOCKED before any HTTP fetch runs
  let fetchCalled = false;
  const guardFetch: typeof fetch = async () => {
    fetchCalled = true;
    throw new Error("fetch must NEVER be called for blocked endpoints!");
  };

  for (const paidId of ["treg.web.search", "treg.web.extract", "treg.companies.enrich"]) {
    await assert.rejects(
      () =>
        callTregEndpoint(paidId, {
          body: { q: "test" },
          configOverride: { enabled: true, freeOnly: true, apiKey: "fake-key" },
          fetchImpl: guardFetch,
        }),
      (err: unknown) => err instanceof TregError && err.code === "paid_blocked",
      `${paidId} MUST be blocked with paid_blocked when freeOnly=true`
    );
  }
  await assert.rejects(
    () =>
      callTregEndpoint("unverified.vendor.endpoint", {
        configOverride: { enabled: true, freeOnly: true, apiKey: "fake-key" },
        fetchImpl: guardFetch,
      }),
    (err: unknown) => err instanceof TregError && err.code === "unknown_endpoint"
  );
  assert.equal(fetchCalled, false, "zero upstream HTTP requests may be sent for blocked endpoints");

  // 4. Wrapper tregWebExtract is cleanly blocked in free-only mode (no paid fallback)
  const extractRes = await tregWebExtract("https://www.rbi.org.in/");
  assert.equal(extractRes.content, "");
  assert(
    extractRes.error?.includes("TREG_FREE_ONLY=true") || extractRes.error?.includes("not configured"),
    `expected free-only block message, got: ${extractRes.error}`
  );

  // 5. Disabled & unconfigured states
  await assert.rejects(
    () =>
      callTregEndpoint("treg.web.search:free", {
        configOverride: { enabled: false, freeOnly: true, apiKey: "fake-key" },
        fetchImpl: guardFetch,
      }),
    (err: unknown) => err instanceof TregError && err.code === "disabled"
  );
  await assert.rejects(
    () =>
      callTregEndpoint("treg.web.search:free", {
        configOverride: { enabled: true, freeOnly: true, apiKey: "" },
        fetchImpl: guardFetch,
      }),
    (err: unknown) => err instanceof TregError && err.code === "unconfigured"
  );

  // 6. HTTP error normalization (401, 402, 429, 400) with zero retries on non-retryable errors
  for (const [status, expectedCode] of [
    [401, "auth_failed"],
    [402, "quota_exceeded"],
    [429, "rate_limited"],
    [400, "invalid_input"],
  ] as const) {
    let calls = 0;
    await assert.rejects(
      () =>
        callTregEndpoint("treg.web.search:free", {
          body: { q: "test" },
          configOverride: { enabled: true, freeOnly: true, apiKey: "fake-key", maxRetries: 2 },
          fetchImpl: async () => {
            calls++;
            return new Response("err", {
              status,
              headers: status === 429 ? { "Retry-After": "10" } : {},
            });
          },
        }),
      (err: unknown) => err instanceof TregError && err.code === expectedCode
    );
    assert.equal(calls, 1, `HTTP ${status} must not be retried`);
  }

  // 7. Bounded retry on 503 succeeds on attempt 2
  let retryCalls = 0;
  const retryRes = await callTregEndpoint("treg.web.search:free", {
    body: { q: "test" },
    configOverride: { enabled: true, freeOnly: true, apiKey: "fake-key", maxRetries: 1 },
    fetchImpl: async () => {
      retryCalls++;
      if (retryCalls === 1) return new Response("unavailable", { status: 503 });
      return new Response(JSON.stringify({ output: { results: [] }, _treg: { charged_micro: 0 } }), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Treg-Served-By": "mock" },
      });
    },
  });
  assert.equal(retryCalls, 2);
  assert.equal(retryRes.meta.attempts, 2);
  assert.equal(retryRes.meta.chargedMicro, 0);

  // 8. Timeout normalization
  await assert.rejects(
    () =>
      callTregEndpoint("treg.web.search:free", {
        body: { q: "test" },
        configOverride: { enabled: true, freeOnly: true, apiKey: "fake-key", maxRetries: 0, timeoutMs: 1000 },
        fetchImpl: async () => {
          const e = new Error("The operation timed out.");
          e.name = "TimeoutError";
          throw e;
        },
      }),
    (err: unknown) => err instanceof TregError && err.code === "timeout"
  );

  // 9. SSRF guard
  assert.equal(isSafePublicUrl("https://www.rbi.org.in/"), true);
  assert.equal(isSafePublicUrl("http://169.254.169.254/latest/meta-data/"), false);
  assert.equal(isSafePublicUrl("http://127.0.0.1:3000/"), false);
  assert.equal(isSafePublicUrl("http://localhost/"), false);

  // 10. LIVE SMOKE TEST against verified free endpoint `treg.web.search:free`
  if (process.env.TREG_API_KEY || process.env.TREG_TOKEN) {
    const live = await tregWebSearch("India RBI repo rate latest", { limit: 3 });
    assert.equal(live.configured, true);
    assert.equal(live.error, undefined, `live search error: ${live.error}`);
    assert(live.results.length > 0, "live free search must return at least 1 result");
    console.log(
      `LIVE_FREE_SEARCH_OK provider=${live.provider} results=${live.results.length} first=${live.results[0].url}`
    );
  } else {
    console.log("LIVE_FREE_SEARCH_SKIPPED (TREG_API_KEY not set)");
  }

  console.log("✅ ALL MILESTONE 1 TREG CLIENT CHECKS PASSED");
}

run().catch((err) => {
  console.error("❌ MILESTONE 1 CHECK FAILED:", err);
  process.exit(1);
});
