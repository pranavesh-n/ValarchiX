/**
 * Project-local Playwright-over-CDP smoke test runner backed by Obscura.
 * Usage:
 *   npm run test:obscura
 *   node scripts/test-obscura.mjs http://127.0.0.1:3000 / /sip /mutual-funds
 *
 * Keeps real Chromium available for visual/CSS, PWA, and OAuth-popup checks.
 */

import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";

const require = createRequire(import.meta.url);

function loadPlaywrightCore() {
  for (const pkg of ["playwright-core", "playwright"]) {
    try {
      return require(pkg);
    } catch {
      // Try global @playwright/cli bundle next
    }
  }
  const npmRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
  const bundled = path.join(npmRoot, "@playwright", "cli", "node_modules", "playwright-core");
  if (fs.existsSync(bundled)) {
    return require(bundled);
  }
  throw new Error("playwright-core not found locally or in global @playwright/cli");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      server.close(() => resolve(addr.port));
    });
    server.on("error", reject);
  });
}

function isLoopbackUrl(rawUrl) {
  try {
    const { hostname } = new URL(rawUrl);
    return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
  } catch {
    return false;
  }
}

async function waitForCdp(cdpUrl, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${cdpUrl}/json/version`, { signal: AbortSignal.timeout(1000) });
      if (res.ok) return await res.json();
    } catch {
      // Server still initializing
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Obscura CDP server did not respond at ${cdpUrl} within ${timeoutMs}ms`);
}

async function main() {
  const [, , rawBaseUrl, ...routeArgs] = process.argv;
  const baseUrl = rawBaseUrl || process.env.BASE_URL || "http://127.0.0.1:3000";
  const routes = routeArgs.length > 0 ? routeArgs : ["/", "/sip", "/mutual-funds"];
  const port = process.env.OBSCURA_PORT ? Number(process.env.OBSCURA_PORT) : await getFreePort();
  const cdpUrl = `http://127.0.0.1:${port}`;
  const obscuraBin = process.env.OBSCURA_BIN || "obscura";

  const { chromium } = loadPlaywrightCore();

  const args = ["serve", "--port", String(port), "--quiet"];
  // Enable loopback access only when testing a local dev server
  if (isLoopbackUrl(baseUrl)) {
    args.push("--allow-private-network");
  }

  const obscura = spawn(obscuraBin, args, {
    stdio: "ignore",
    windowsHide: true,
  });

  let spawnError = null;
  obscura.on("error", (err) => {
    spawnError = err;
  });

  let browser;
  let failed = 0;

  try {
    const version = await waitForCdp(cdpUrl);
    if (spawnError) throw spawnError;
    console.log(`Connected to Obscura (${version.Browser}) at ${cdpUrl}`);

    browser = await chromium.connectOverCDP(cdpUrl);
    const context = browser.contexts()[0] || (await browser.newContext());
    const page = context.pages()[0] || (await context.newPage());

    for (const route of routes) {
      const targetUrl = new URL(route, baseUrl).toString();
      const pageErrors = [];
      const consoleErrors = [];
      const onPageError = (err) => pageErrors.push(err.message);
      const onConsole = (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      };

      page.on("pageerror", onPageError);
      page.on("console", onConsole);

      const started = Date.now();
      try {
        const res = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15_000 });
        const status = res?.status() ?? 0;
        const title = await page.title();
        const textLen = await page.evaluate(() => (document.body?.innerText || "").trim().length);
        const ms = Date.now() - started;

        const ok = status >= 200 && status < 400 && textLen > 0 && pageErrors.length === 0;
        if (!ok) failed++;

        console.log(
          `${ok ? "PASS" : "FAIL"} ${status} ${targetUrl} (${ms}ms) title=${JSON.stringify(title)} textLen=${textLen}` +
            (pageErrors.length ? ` pageErrors=${pageErrors.length}` : "") +
            (consoleErrors.length ? ` consoleErrors=${consoleErrors.length}` : "")
        );
        for (const err of pageErrors) console.error(`  pageerror: ${err}`);
      } catch (err) {
        failed++;
        console.error(`FAIL ${targetUrl}: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        page.off("pageerror", onPageError);
        page.off("console", onConsole);
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (!obscura.killed) obscura.kill();
  }

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
