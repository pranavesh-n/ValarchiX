/**
 * Structural schema validation for external `IntelligenceResponse` envelopes.
 * Clearly separates retrieval (`status`), structural validity (`validationStatus`),
 * and factual verification (`verificationStatus: "unverified_external"`).
 */

import { z } from "zod";
import { isSafePublicUrl } from "./treg/client";
import type { IntelligenceCategory, IntelligenceItem, IntelligenceResponse } from "./types";

const safeUrlSchema = z.string().refine((v) => isSafePublicUrl(v), {
  message: "URL must be a safe public http/https URL",
});

const itemSchema = z.object({
  title: z.string().trim().min(1),
  summary: z.string(),
  url: safeUrlSchema.optional(),
  publishedAt: z.string().optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
});

const sourceRefSchema = z.object({
  title: z.string().trim().min(1),
  url: safeUrlSchema,
  publishedAt: z.string().optional(),
});

const errorInfoSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  status: z.number().optional(),
  retryable: z.boolean(),
});

const responseSchema = z.object({
  provider: z.string().min(1),
  endpoint: z.string().min(1),
  category: z.enum(["web", "company", "seo", "social"]),
  status: z.enum(["ok", "error"]),
  validationStatus: z.enum(["valid", "partial", "empty", "invalid"]),
  verificationStatus: z.enum(["unverified_external", "none"]).optional(),
  freshness: z.enum(["live", "cached", "stale", "unknown"]),
  cacheAgeMs: z.number().nonnegative().optional(),
  items: z.array(itemSchema),
  sources: z.array(sourceRefSchema),
  retrievedAt: z.string().refine((v) => Number.isFinite(Date.parse(v)), {
    message: "retrievedAt must be a valid ISO timestamp",
  }),
  publishedAt: z.string().optional(),
  servedBy: z.string().optional(),
  latencyMs: z.number().nonnegative().optional(),
  chargedMicro: z.number().nonnegative().optional(),
  error: errorInfoSchema.optional(),
});

export function validateIntelligenceResponse(
  raw: unknown,
  fallback: { provider: string; endpoint: string; category: IntelligenceCategory }
): IntelligenceResponse<IntelligenceItem> {
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      provider: fallback.provider,
      endpoint: fallback.endpoint,
      category: fallback.category,
      status: "error",
      validationStatus: "invalid",
      verificationStatus: "none",
      freshness: "unknown",
      items: [],
      sources: [],
      retrievedAt: new Date().toISOString(),
      error: {
        code: "invalid_response",
        message: "Provider response failed schema validation.",
        retryable: false,
      },
    };
  }

  const res = parsed.data;
  if (res.status === "error") {
    return {
      ...res,
      validationStatus: "invalid",
      verificationStatus: "none",
    };
  }

  if (res.items.length === 0) {
    return {
      ...res,
      validationStatus: "empty",
      verificationStatus: "none",
    };
  }

  // Flag missing source attribution on web responses as `partial` rather than fully `valid`
  const missingWebSources =
    res.category === "web" &&
    (res.sources.length === 0 || res.items.some((item) => !item.url));

  return {
    ...res,
    validationStatus: missingWebSources ? "partial" : "valid",
    verificationStatus: "unverified_external",
  };
}
