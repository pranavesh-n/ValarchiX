import type { NextRequest } from "next/server";

export const OAUTH_COOKIES = {
  state: "vx_oauth_state",
  verifier: "vx_oauth_verifier",
  nonce: "vx_oauth_nonce",
  next: "vx_oauth_next",
} as const;

export function isSecureOAuthCookie(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  );
}

/**
 * Only allow relative same-origin redirect paths (blocks open redirects, //evil.com, backslashes).
 */
export function getSafeNextPath(raw: string | null | undefined, fallback = "/profile"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Validates the request host against a strict allowlist so redirect_uri can never be spoofed.
 */
export function getAllowedOAuthOrigin(request: NextRequest): string | null {
  const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const host = rawHost.split(",")[0]?.trim().toLowerCase() || "";
  if (!host) return null;

  const hostname = host.split(":")[0]?.toLowerCase() || "";

  if (hostname === "localhost" || hostname === "127.0.0.1") {
    const proto = request.headers.get("x-forwarded-proto") === "https" ? "https" : "http";
    return `${proto}://${host}`;
  }

  const allowedHosts = new Set<string>(["valarchix.vercel.app"]);

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      allowedHosts.add(new URL(siteUrl).hostname.toLowerCase());
    } catch {
      // ignore invalid env value
    }
  }
  if (process.env.VERCEL_URL) {
    allowedHosts.add(process.env.VERCEL_URL.trim().toLowerCase());
  }
  if (process.env.VERCEL_BRANCH_URL) {
    allowedHosts.add(process.env.VERCEL_BRANCH_URL.trim().toLowerCase());
  }

  if (allowedHosts.has(hostname)) {
    return `https://${hostname}`;
  }

  return null;
}

export function clearOAuthCookies(response: { cookies: { set: (name: string, value: string, options: Record<string, unknown>) => void } }) {
  const secure = isSecureOAuthCookie();
  for (const name of Object.values(OAUTH_COOKIES)) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
}
