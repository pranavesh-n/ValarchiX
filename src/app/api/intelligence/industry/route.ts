import { NextRequest } from "next/server";
import { z } from "zod";
import { handleIntelligencePost } from "@/lib/intelligence/http";

export const runtime = "nodejs";

const industryRequestSchema = z
  .object({
    query: z.string().trim().min(2).max(120),
  })
  .strict();

export async function POST(req: NextRequest) {
  return handleIntelligencePost(req, {
    routePath: "/api/intelligence/industry",
    rateLimitMax: 30,
    schema: industryRequestSchema,
    execute: (service, input) => service.resolveIndustry({ query: input.query, consumer: "rest_api" }),
  });
}
