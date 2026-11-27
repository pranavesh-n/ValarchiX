import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const groq = Boolean(process.env.GROQ_API_KEY);
  const google = Boolean(process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY);

  return NextResponse.json(
    {
      status: "ok",
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      services: {
        supabase,
        groq,
        google,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
