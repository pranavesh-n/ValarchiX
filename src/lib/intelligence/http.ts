/**
 * Shared security, auth, rate-limit, validation, and response helper for
 * `/api/intelligence/*` REST endpoints.
 * Reuses `@/lib/supabase/api-auth`, `@/lib/api/rate-limit`, `@/lib/logger`,
 * and `@/lib/intelligence` `intelligenceService`.
 */

import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { getAuthenticatedSupabase } from "@/lib/supabase/api-auth";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { logger } from "@/lib/logger";
import {
  intelligenceService,
  type IntelligenceItem,
  type IntelligenceResponse,
  type IntelligenceService,
} from "@/lib/intelligence";

const MAX_BODY_BYTES = 4_096;

export interface IntelligenceRouteDeps {
  authenticate?: (req: NextRequest) => Promise<{ user: { id: string } | null }>;
  rateLimit?: typeof checkRateLimit;
  service?: IntelligenceService;
}

function mapErrorStatus(code?: string): number {
  switch (code) {
    case "invalid_input":
      return 400;
    case "paid_blocked":
      return 403;
    case "rate_limited":
    case "quota_exceeded":
      return 429;
    case "disabled":
    case "unconfigured":
    case "provider_unavailable":
      return 503;
    case "timeout":
      return 504;
    default:
      return 502;
  }
}

function sanitizePublicResponse(res: IntelligenceResponse<IntelligenceItem>) {
  return {
    provider: res.provider,
    endpoint: res.endpoint,
    category: res.category,
    status: res.status,
    validationStatus: res.validationStatus,
    verificationStatus: res.verificationStatus ?? "none",
    freshness: res.freshness,
    ...(res.cacheAgeMs !== undefined ? { cacheAgeMs: res.cacheAgeMs } : {}),
    items: res.items,
    sources: res.sources,
    retrievedAt: res.retrievedAt,
    ...(res.publishedAt ? { publishedAt: res.publishedAt } : {}),
    ...(res.error
      ? {
          error: {
            code: res.error.code,
            message: res.error.message,
            retryable: res.error.retryable,
          },
        }
      : {}),
  };
}

export async function handleIntelligencePost<TSchema extends z.ZodTypeAny>(
  req: NextRequest,
  options: {
    routePath: string;
    rateLimitMax: number;
    schema: TSchema;
    execute: (service: IntelligenceService, input: z.infer<TSchema>) => Promise<IntelligenceResponse<IntelligenceItem>>;
    deps?: IntelligenceRouteDeps;
  }
): Promise<NextResponse> {
  const rlFn = options.deps?.rateLimit ?? checkRateLimit;
  const authFn = options.deps?.authenticate ?? getAuthenticatedSupabase;
  const service = options.deps?.service ?? intelligenceService;

  const rl = rlFn(req, options.routePath, options.rateLimitMax, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: { code: "rate_limited", message: "Too many intelligence requests. Please try again later.", retryable: true } },
      { status: 429, headers: rl.headers }
    );
  }

  let user: { id: string } | null = null;
  try {
    const auth = await authFn(req);
    user = auth.user;
  } catch (err) {
    logger.warn("intelligence_auth_error", {
      route: options.routePath,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: { code: "auth_failed", message: "Authentication check failed.", retryable: false } },
      { status: 401, headers: rl.headers }
    );
  }

  if (!user) {
    return NextResponse.json(
      { error: { code: "unauthorized", message: "Authentication required.", retryable: false } },
      { status: 401, headers: rl.headers }
    );
  }

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: { code: "invalid_input", message: "Request payload exceeds size limit.", retryable: false } },
      { status: 413, headers: rl.headers }
    );
  }

  let rawBody: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: { code: "invalid_input", message: "Request payload exceeds size limit.", retryable: false } },
        { status: 413, headers: rl.headers }
      );
    }
    rawBody = JSON.parse(text);
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_input", message: "Request body must be valid JSON.", retryable: false } },
      { status: 400, headers: rl.headers }
    );
  }

  const parsed = options.schema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "invalid_input",
          message: "Invalid request parameters.",
          retryable: false,
        },
      },
      { status: 400, headers: rl.headers }
    );
  }

  const result = await options.execute(service, parsed.data);
  const publicBody = sanitizePublicResponse(result);
  const status = result.status === "ok" ? 200 : mapErrorStatus(result.error?.code);

  return NextResponse.json(publicBody, {
    status,
    headers: {
      ...rl.headers,
      "Cache-Control": "private, no-store",
    },
  });
}

export interface UsageRouteDeps {
  authenticate?: (req: NextRequest) => Promise<{ user: { id: string } | null }>;
  rateLimit?: typeof checkRateLimit;
  service?: IntelligenceService;
}

export async function handleUsageGet(
  req: NextRequest,
  deps: UsageRouteDeps = {}
): Promise<NextResponse> {
  const rlFn = deps.rateLimit ?? checkRateLimit;
  const authFn = deps.authenticate ?? getAuthenticatedSupabase;
  const service = deps.service ?? intelligenceService;

  const rl = rlFn(req, "/api/intelligence/usage", 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: { code: "rate_limited", message: "Too many requests. Please try again later.", retryable: true } },
      { status: 429, headers: rl.headers }
    );
  }

  let user: { id: string } | null = null;
  try {
    const auth = await authFn(req);
    user = auth.user;
  } catch (err) {
    logger.warn("intelligence_usage_auth_error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: { code: "auth_failed", message: "Authentication check failed.", retryable: false } },
      { status: 401, headers: rl.headers }
    );
  }
  if (!user) {
    return NextResponse.json(
      { error: { code: "unauthorized", message: "Authentication required.", retryable: false } },
      { status: 401, headers: rl.headers }
    );
  }

  return NextResponse.json(service.getUsageSnapshot(), {
    status: 200,
    headers: {
      ...rl.headers,
      "Cache-Control": "private, no-store",
    },
  });
}
