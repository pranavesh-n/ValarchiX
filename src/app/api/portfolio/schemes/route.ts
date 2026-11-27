import { NextRequest, NextResponse } from "next/server";
import { fetchAmfiSchemes } from "@/lib/api/amfi";
import { checkRateLimit } from "@/lib/api/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, "/api/portfolio/schemes", 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many requests. Please try again later." },
      { status: 429, headers: rl.headers }
    );
  }

  try {
    const schemes = await fetchAmfiSchemes();
    const lightweight = schemes.map((s) => ({
      code: s.code,
      name: s.name,
      category: s.category,
      assetClass: s.assetClass,
      nav: s.nav,
    }));

    return NextResponse.json(
      {
        success: true,
        count: lightweight.length,
        data: lightweight,
      },
      {
        headers: {
          ...rl.headers,
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      }
    );
  } catch (err) {
    console.error("Failed to fetch AMFI scheme list:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch AMFI scheme list" },
      { status: 500, headers: rl.headers }
    );
  }
}
