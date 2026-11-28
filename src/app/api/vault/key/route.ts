import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { getAuthenticatedSupabase } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

/**
 * Derives a per-user vault wrapping secret using a server-only HMAC secret.
 * Prevents offline decryption of leaked `digital_twins` rows using only public user IDs.
 */
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, "/api/vault/key", 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: rl.headers }
    );
  }

  const { user } = await getAuthenticatedSupabase(req);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: { ...rl.headers, "Cache-Control": "no-store" } }
    );
  }

  const serverSecret =
    process.env.VAULT_ENCRYPTION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!serverSecret) {
    return NextResponse.json(
      { error: "Vault key service is not configured on the server" },
      { status: 503, headers: { ...rl.headers, "Cache-Control": "no-store" } }
    );
  }

  const keyMaterial = crypto
    .createHmac("sha256", serverSecret)
    .update(`valarchix-vault-v2:${user.id}`)
    .digest("base64");

  return NextResponse.json(
    { keyMaterial },
    { headers: { ...rl.headers, "Cache-Control": "no-store" } }
  );
}
