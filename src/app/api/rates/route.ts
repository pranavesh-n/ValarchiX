import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { getLiveRates } from "@/lib/api/rates";

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, "/api/rates", 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: rl.headers }
    );
  }

  const includeProofs = req.nextUrl.searchParams.get("proofs") === "true";
  const rates = await getLiveRates({ includeProofs });

  return NextResponse.json(rates, {
    headers: {
      ...rl.headers,
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
