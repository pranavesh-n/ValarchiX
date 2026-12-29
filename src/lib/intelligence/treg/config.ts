/**
 * Server-only configuration and environment validation for the Treg gateway.
 * Free-tier-only mode (`TREG_FREE_ONLY`) defaults to `true` so no request can
 * silently consume prepaid credits unless an operator explicitly sets it to "false".
 */

export const DEFAULT_TREG_BASE_URL = "https://treg.to";
export const DEFAULT_TREG_TIMEOUT_MS = 8_000;
export const DEFAULT_TREG_MAX_RETRIES = 1;

export interface TregConfig {
  enabled: boolean;
  freeOnly: boolean;
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  maxRetries: number;
}

function parseBooleanDefaultTrue(raw: string | undefined): boolean {
  if (raw === undefined || raw.trim() === "") return true;
  return raw.trim().toLowerCase() !== "false" && raw.trim() !== "0";
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

function sanitizeBaseUrl(raw: string | undefined): string {
  const candidate = (raw || DEFAULT_TREG_BASE_URL).trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return candidate;
    }
  } catch {
    // Fall back to official default base URL
  }
  return DEFAULT_TREG_BASE_URL;
}

export function getTregConfig(env: NodeJS.ProcessEnv = process.env): TregConfig {
  return {
    enabled: parseBooleanDefaultTrue(env.TREG_ENABLED),
    freeOnly: parseBooleanDefaultTrue(env.TREG_FREE_ONLY),
    apiKey: (env.TREG_API_KEY || env.TREG_TOKEN || "").trim(),
    baseUrl: sanitizeBaseUrl(env.TREG_BASE_URL),
    timeoutMs: parseBoundedInt(env.TREG_TIMEOUT_MS, DEFAULT_TREG_TIMEOUT_MS, 1_000, 30_000),
    maxRetries: parseBoundedInt(env.TREG_MAX_RETRIES, DEFAULT_TREG_MAX_RETRIES, 0, 2),
  };
}

export function isTregConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const cfg = getTregConfig(env);
  return cfg.enabled && cfg.apiKey.length > 0;
}
