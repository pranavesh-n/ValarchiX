import crypto from "crypto";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import {
  getAllowedOAuthOrigin,
  getSafeNextPath,
  isSecureOAuthCookie,
  OAUTH_COOKIES,
} from "@/lib/supabase/oauth-helpers";

/**
 * Initiates first-party Google OAuth 2.0 + PKCE + Nonce on valarchix.vercel.app
 * so Google's consent screen displays valarchix.vercel.app instead of *.supabase.co.
 * Falls back cleanly to Supabase's built-in Google OAuth until GOOGLE_CLIENT_ID
 * and GOOGLE_CLIENT_SECRET are configured.
 */
export async function GET(request: NextRequest) {
  const origin = getAllowedOAuthOrigin(request);
  if (!origin) {
    return NextResponse.json({ error: "Invalid request host for OAuth redirect." }, { status: 400 });
  }

  const nextPath = getSafeNextPath(request.nextUrl.searchParams.get("next"), "/profile");
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  // Safe zero-downtime fallback until first-party Google OAuth env vars are set
  if (!clientId || !clientSecret) {
    const pendingCookies: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];
    const { url, anonKey } = getSupabaseConfig();
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach((c) => pendingCookies.push(c));
        },
      },
    });
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error || !data?.url) {
      return NextResponse.redirect(`${origin}/auth?auth_error=oauth_init_failed`);
    }
    const fallbackRes = NextResponse.redirect(data.url, 302);
    fallbackRes.headers.set("Cache-Control", "no-store, private");
    for (const { name, value, options } of pendingCookies) {
      fallbackRes.cookies.set(name, value, options);
    }
    return fallbackRes;
  }

  const state = crypto.randomBytes(16).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const rawNonce = crypto.randomBytes(32).toString("base64url");
  const hashedNonce = crypto.createHash("sha256").update(rawNonce).digest("hex");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}/api/auth/callback/google`,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    nonce: hashedNonce,
  });

  const response = NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    302
  );
  response.headers.set("Cache-Control", "no-store, private");

  const cookieOpts = {
    httpOnly: true,
    secure: isSecureOAuthCookie(),
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 10,
  };

  response.cookies.set(OAUTH_COOKIES.state, state, cookieOpts);
  response.cookies.set(OAUTH_COOKIES.verifier, codeVerifier, cookieOpts);
  response.cookies.set(OAUTH_COOKIES.nonce, rawNonce, cookieOpts);
  response.cookies.set(OAUTH_COOKIES.next, nextPath, cookieOpts);

  return response;
}
