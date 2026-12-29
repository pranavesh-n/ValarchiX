/**
 * Normalized error types for Treg gateway requests.
 */

export type TregErrorCode =
  | "disabled"
  | "unconfigured"
  | "paid_blocked"
  | "unknown_endpoint"
  | "invalid_input"
  | "ssrf_blocked"
  | "rate_limited"
  | "quota_exceeded"
  | "auth_failed"
  | "timeout"
  | "network_error"
  | "provider_error";

export class TregError extends Error {
  readonly code: TregErrorCode;
  readonly status?: number;
  readonly endpointId?: string;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(
    code: TregErrorCode,
    message: string,
    options: {
      status?: number;
      endpointId?: string;
      retryable?: boolean;
      retryAfterMs?: number;
    } = {}
  ) {
    super(message);
    this.name = "TregError";
    this.code = code;
    this.status = options.status;
    this.endpointId = options.endpointId;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs;
  }
}

export function normalizeHttpError(
  status: number,
  endpointId: string,
  retryAfterHeader?: string | null
): TregError {
  const parsedRetry = retryAfterHeader ? Number.parseFloat(retryAfterHeader) : NaN;
  const retryAfterMs =
    Number.isFinite(parsedRetry) && parsedRetry > 0 ? Math.round(parsedRetry * 1000) : undefined;

  if (status === 401 || status === 403) {
    return new TregError(
      "auth_failed",
      `Treg authentication failed (HTTP ${status}). Verify TREG_API_KEY in server environment.`,
      { status, endpointId, retryable: false }
    );
  }
  if (status === 402) {
    return new TregError(
      "quota_exceeded",
      `Treg quota or credit limit reached (HTTP 402) for ${endpointId}. Paid fallback is disabled.`,
      { status, endpointId, retryable: false }
    );
  }
  if (status === 429) {
    return new TregError(
      "rate_limited",
      `Treg rate limit reached (HTTP 429) for ${endpointId}.`,
      { status, endpointId, retryable: false, retryAfterMs }
    );
  }
  if (status === 400 || status === 422) {
    return new TregError(
      "invalid_input",
      `Treg rejected request parameters (HTTP ${status}) for ${endpointId}.`,
      { status, endpointId, retryable: false }
    );
  }
  return new TregError(
    "provider_error",
    `Treg endpoint ${endpointId} returned HTTP ${status}.`,
    { status, endpointId, retryable: status >= 500 }
  );
}

export function normalizeThrownError(err: unknown, endpointId: string): TregError {
  if (err instanceof TregError) return err;
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);

  if (name === "TimeoutError" || name === "AbortError" || /timed?\s*out/i.test(message)) {
    return new TregError("timeout", `Treg request to ${endpointId} timed out.`, {
      endpointId,
      retryable: true,
    });
  }
  return new TregError(
    "network_error",
    `Treg network request failed for ${endpointId}: ${message}`,
    { endpointId, retryable: true }
  );
}
