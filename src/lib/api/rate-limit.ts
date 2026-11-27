interface RateLimitResult {
  allowed: boolean;
  headers: Record<string, string>;
}

const store = new Map<string, number[]>();

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function pruneStore(now: number, windowMs: number) {
  if (store.size < 1000) return;
  const cutoff = now - windowMs;
  for (const [key, timestamps] of store.entries()) {
    const active = timestamps.filter((t) => t > cutoff);
    if (active.length === 0) {
      store.delete(key);
    } else {
      store.set(key, active);
    }
  }
}

/**
 * Lightweight in-memory sliding-window rate limiter keyed by IP + route.
 */
export function checkRateLimit(
  req: Request,
  route: string,
  limit: number,
  windowMs = 60_000
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const key = `${getClientIp(req)}:${route}`;

  pruneStore(now, windowMs);

  const timestamps = (store.get(key) || []).filter((t) => t > cutoff);

  if (timestamps.length >= limit) {
    const oldest = timestamps[0] ?? now;
    const resetEpochSec = Math.ceil((oldest + windowMs) / 1000);
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(key, timestamps);

    return {
      allowed: false,
      headers: {
        "X-RateLimit-Limit": String(limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(resetEpochSec),
        "Retry-After": String(retryAfterSec),
      },
    };
  }

  timestamps.push(now);
  store.set(key, timestamps);

  const remaining = Math.max(0, limit - timestamps.length);
  const resetEpochSec = Math.ceil((now + windowMs) / 1000);

  return {
    allowed: true,
    headers: {
      "X-RateLimit-Limit": String(limit),
      "X-RateLimit-Remaining": String(remaining),
      "X-RateLimit-Reset": String(resetEpochSec),
    },
  };
}
