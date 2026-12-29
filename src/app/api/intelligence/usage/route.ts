import { NextRequest } from "next/server";
import { handleUsageGet } from "@/lib/intelligence/http";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return handleUsageGet(req);
}
