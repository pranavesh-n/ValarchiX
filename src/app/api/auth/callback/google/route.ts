import crypto from "crypto";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import {
  clearOAuthCookies,
  getAllowedOAuthOrigin,
  getSafeNextPath,
  OAUTH_COOKIES,
} from "@/lib/supabase/oauth-helpers";

/**
 * Handles Google's OAuth callback on valarchix.vercel.app:
 * 1. Timing-safe state check + PKCE verifier exchange for Google's signed id_token.
 * 2. Passes id_token + rawNonce to Supabase's native signInWithIdToken(), which verifies
 *    the signature & nonce, creates/links auth.users (preserving user_id & RLS), and sets
 *    standard @supabase/ssr session cookies.
 */
export async function GET(request: NextRequest) {
  const origin = getAllowedOAuthOrigin(request);
  if (!origin) {
    return NextResponse.json({ error: "Invalid request host for OAuth callback." }, { status: 400 });
  }

  const nextPath = getSafeNextPath(request.cookies.get(OAUTH_COOKIES.next)?.value, "/profile");
  const fail = (reason: string) => {
    const res = NextResponse.redirect(`${origin}/auth?auth_error=${encodeURIComponent(reason)}`, 302);
    res.headers.set("Cache-Control", "no-store, private");
    clearOAuthCookies(res);
    return res;
  };

  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    return fail("cancelled");
  }

  const state = request.nextUrl.searchParams.get("state") || "";
  const expectedState = request.cookies.get(OAUTH_COOKIES.state)?.value || "";
  const codeVerifier = request.cookies.get(OAUTH_COOKIES.verifier)?.value || "";
  const rawNonce = request.cookies.get(OAUTH_COOKIES.nonce)?.value || "";
  const code = request.nextUrl.searchParams.get("code") || "";

  const stateValid =
    state.length > 0 &&
    state.length === expectedState.length &&
    crypto.timingSafeEqual(Buffer.from(state), Buffer.from(expectedState));

  if (!stateValid || codeVerifier.length < 43 || codeVerifier.length > 128 || rawNonce.length < 16) {
    return fail("invalid_state");
  }

  if (!code || code.length > 2048) {
    return fail("missing_code");
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return fail("not_configured");
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        code_verifier: codeVerifier,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/auth/callback/google`,
        grant_type: "authorization_code",
      }).toString(),
      signal: AbortSignal.timeout(6000),
    });

    const tokenData = (await tokenRes.json().catch(() => ({}))) as {
      id_token?: string;
      error?: string;
    };

    if (!tokenRes.ok || tokenData.error || !tokenData.id_token) {
      return fail("token_exchange");
    }

    const successRes = NextResponse.redirect(`${origin}${nextPath}`, 302);
    successRes.headers.set("Cache-Control", "no-store, private");
    clearOAuthCookies(successRes);

    const { url, anonKey } = getSupabaseConfig();
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            successRes.cookies.set(name, value, options)
          );
        },
      },
    });

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "google",
      token: tokenData.id_token,
      nonce: rawNonce,
    });

    if (error || !data?.session) {
      return fail("supabase_session_failed");
    }

    return successRes;
  } catch {
    return fail("server_error");
  }
}
