import { NextRequest } from "next/server";
import { z } from "zod";
import { handleIntelligencePost } from "@/lib/intelligence/http";

export const runtime = "nodejs";

const searchRequestSchema = z
  .object({
    query: z.string().trim().min(2).max(240),
    limit: z.number().int().min(1).max(10).optional(),
  })
  .strict();

export async function POST(req: NextRequest) {
  return handleIntelligencePost(req, {
    routePath: "/api/intelligence/search",
    rateLimitMax: 20,
    schema: searchRequestSchema,
    execute: (service, input) => service.searchWeb({ query: input.query, limit: input.limit, consumer: "rest_api" }),
  });
}
