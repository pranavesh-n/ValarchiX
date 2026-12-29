/**
 * Centralized, server-only HTTP client for the Treg gateway (https://treg.to).
 * Enforces:
 * - Feature flag (`TREG_ENABLED`)
 * - Strict free-tier allowlist (`TREG_FREE_ONLY=true` by default) BEFORE any network call
 * - SSRF guard on URLs
 * - Configurable timeouts and bounded exponential-backoff retries (5xx/network only)
 * - Secret-redacting structured logging via `@/lib/logger`
 */

import { logger } from "@/lib/logger";
import { getTregConfig, type TregConfig } from "./config";
import { assertEndpointAllowed, type TregEndpointDef } from "./endpoints";
import { TregError, normalizeHttpError, normalizeThrownError } from "./errors";

const MAX_RESPONSE_BYTES = 1_000_000;

export interface TregCallMeta {
  servedBy?: string;
  provider?: string;
  chargedMicro: number;
  latencyMs: number;
  attempts: number;
}

export interface TregCallResult<T = unknown> {
  endpoint: TregEndpointDef;
  data: T;
  meta: TregCallMeta;
}

/**
 * SSRF guard: allow only public http/https URLs; block loopback, link-local,
 * cloud metadata (169.254.169.254), and private RFC1918/IPv6 ranges.
 */
export function isSafePublicUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return false;

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::"
  ) {
    return false;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return false;
    }
  }

  if (host.includes(":")) {
    if (
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("::ffff:127.")
    ) {
      return false;
    }
  }

  return true;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTregMeta(
  json: unknown,
  servedByHeader: string | null,
  latencyMs: number,
  attempts: number
): TregCallMeta {
  const obj = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  const meta = obj._treg && typeof obj._treg === "object" ? (obj._treg as Record<string, unknown>) : {};
  const servedBy =
    (typeof meta.served_by === "string" && meta.served_by) ||
    servedByHeader ||
    undefined;
  const provider = typeof meta.provider === "string" ? meta.provider : undefined;
  const chargedMicro =
    typeof meta.charged_micro === "number" && Number.isFinite(meta.charged_micro)
      ? meta.charged_micro
      : 0;

  return { servedBy, provider, chargedMicro, latencyMs, attempts };
}

export interface CallTregOptions {
  body?: Record<string, unknown>;
  query?: Record<string, string | number | boolean | undefined>;
  configOverride?: Partial<TregConfig>;
  fetchImpl?: typeof fetch;
}

export async function callTregEndpoint<T = unknown>(
  endpointId: string,
  options: CallTregOptions = {}
): Promise<TregCallResult<T>> {
  const cfg: TregConfig = { ...getTregConfig(), ...(options.configOverride || {}) };

  if (!cfg.enabled) {
    throw new TregError(
      "disabled",
      "Treg external intelligence is disabled (TREG_ENABLED=false).",
      { endpointId, retryable: false }
    );
  }

  // Enforce allowlist & free-tier-only policy BEFORE checking key or making any request
  const endpoint = assertEndpointAllowed(endpointId, cfg.freeOnly);

  if (!cfg.apiKey) {
    throw new TregError(
      "unconfigured",
      "TREG_API_KEY is not configured in server environment.",
      { endpointId, retryable: false }
    );
  }

  if (!isSafePublicUrl(cfg.baseUrl)) {
    throw new TregError(
      "ssrf_blocked",
      "Blocked unsafe TREG_BASE_URL configuration.",
      { endpointId, retryable: false }
    );
  }

  const targetUrl = new URL(`${cfg.baseUrl}/call/${endpoint.id}`);
  if (endpoint.method === "GET" && options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null) {
        targetUrl.searchParams.set(k, String(v));
      }
    }
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const maxAttempts = cfg.maxRetries + 1;
  const startedAt = Date.now();
  let lastError: TregError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchFn(targetUrl.toString(), {
        method: endpoint.method,
        headers: {
          "X-Treg-Token": cfg.apiKey,
          ...(endpoint.method === "POST" ? { "Content-Type": "application/json" } : {}),
        },
        ...(endpoint.method === "POST" ? { body: JSON.stringify(options.body ?? {}) } : {}),
        redirect: "error",
        signal: AbortSignal.timeout(cfg.timeoutMs),
        cache: "no-store",
      });

      if (!res.ok) {
        const httpErr = normalizeHttpError(
          res.status,
          endpoint.id,
          res.headers.get("retry-after")
        );
        if (httpErr.retryable && attempt < maxAttempts) {
          lastError = httpErr;
          await sleep(250 * 2 ** (attempt - 1));
          continue;
        }
        logger.warn("treg_request_failed", {
          endpointId: endpoint.id,
          code: httpErr.code,
          status: httpErr.status,
          attempt,
          latencyMs: Date.now() - startedAt,
        });
        throw httpErr;
      }

      const rawText = await res.text();
      if (rawText.length > MAX_RESPONSE_BYTES) {
        throw new TregError(
          "provider_error",
          `Treg response from ${endpoint.id} exceeded maximum allowed size.`,
          { endpointId: endpoint.id, retryable: false }
        );
      }

      let data: T;
      try {
        data = JSON.parse(rawText) as T;
      } catch {
        throw new TregError(
          "provider_error",
          `Treg endpoint ${endpoint.id} returned malformed JSON.`,
          { endpointId: endpoint.id, retryable: false }
        );
      }
      const meta = extractTregMeta(
        data,
        res.headers.get("x-treg-served-by"),
        Date.now() - startedAt,
        attempt
      );

      if (meta.chargedMicro > 0) {
        logger.warn("treg_unexpected_charge", {
          endpointId: endpoint.id,
          servedBy: meta.servedBy,
          chargedMicro: meta.chargedMicro,
          freeOnly: cfg.freeOnly,
        });
      }

      logger.info("treg_request_ok", {
        endpointId: endpoint.id,
        servedBy: meta.servedBy,
        chargedMicro: meta.chargedMicro,
        attempt,
        latencyMs: meta.latencyMs,
      });

      return { endpoint, data, meta };
    } catch (err) {
      const normalized = normalizeThrownError(err, endpoint.id);
      if (normalized.retryable && attempt < maxAttempts) {
        lastError = normalized;
        await sleep(250 * 2 ** (attempt - 1));
        continue;
      }
      logger.warn("treg_request_error", {
        endpointId: endpoint.id,
        code: normalized.code,
        status: normalized.status,
        attempt,
        latencyMs: Date.now() - startedAt,
      });
      throw normalized;
    }
  }

  throw lastError ?? new TregError("provider_error", `Treg request failed for ${endpoint.id}.`, { endpointId });
}
