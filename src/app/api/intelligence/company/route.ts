import { NextRequest } from "next/server";
import { z } from "zod";
import { handleIntelligencePost } from "@/lib/intelligence/http";

export const runtime = "nodejs";

const companyRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    domain: z.string().trim().min(3).max(120).optional(),
    profileUrl: z.string().trim().url().max(400).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.name || v.domain || v.profileUrl), {
    message: "Provide at least one of name, domain, or profileUrl.",
  });

export async function POST(req: NextRequest) {
  return handleIntelligencePost(req, {
    routePath: "/api/intelligence/company",
    rateLimitMax: 20,
    schema: companyRequestSchema,
    execute: (service, input) => service.identifyCompany({ ...input, consumer: "rest_api" }),
  });
}
