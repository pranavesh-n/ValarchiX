import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { getAuthenticatedSupabase } from "@/lib/supabase/api-auth";
import { getPrimaryFirstName } from "@/lib/passcode";

export const dynamic = "force-dynamic";

const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(1).max(80).optional(),
    avatarUrl: z
      .string()
      .trim()
      .refine(
        (val) => {
          if (val === "") return true;
          try {
            const parsed = new URL(val);
            return parsed.protocol === "https:";
          } catch {
            return false;
          }
        },
        { message: "avatarUrl must be a valid https:// URL or empty string" }
      )
      .optional(),
  })
  .refine((data) => data.fullName !== undefined || data.avatarUrl !== undefined, {
    message: "At least one updatable field (fullName or avatarUrl) is required",
  });

function resolveAvatar(user: {
  user_metadata?: Record<string, unknown>;
  identities?: Array<{ identity_data?: Record<string, unknown> }>;
}): string | null {
  const candidates = [
    user.user_metadata?.avatar_url,
    user.user_metadata?.picture,
    user.identities?.[0]?.identity_data?.avatar_url,
    user.identities?.[0]?.identity_data?.picture,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().startsWith("https://")) {
      return candidate.trim();
    }
  }
  return null;
}

function formatProfile(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
  identities?: Array<{ identity_data?: Record<string, unknown> }>;
  updated_at?: string;
}) {
  const fullName =
    typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : user.email?.split("@")[0] || "ValarchiX Investor";

  return {
    id: user.id,
    email: user.email || null,
    fullName,
    firstName: getPrimaryFirstName(fullName),
    avatarUrl: resolveAvatar(user),
    provider:
      typeof user.app_metadata?.provider === "string"
        ? user.app_metadata.provider
        : "google",
    updatedAt: user.updated_at || null,
  };
}

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, "/api/profile", 60, 60_000);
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

  return NextResponse.json(
    { profile: formatProfile(user) },
    { headers: { ...rl.headers, "Cache-Control": "no-store" } }
  );
}

export async function PATCH(req: NextRequest) {
  const rl = checkRateLimit(req, "/api/profile", 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: rl.headers }
    );
  }

  const { supabase, user } = await getAuthenticatedSupabase(req);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: { ...rl.headers, "Cache-Control": "no-store" } }
    );
  }

  try {
    const rawBody = await req.json();
    const parsed = updateProfileSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid profile update payload" },
        { status: 400, headers: { ...rl.headers, "Cache-Control": "no-store" } }
      );
    }

    // Explicit allowlist prevents mass assignment of protected metadata fields
    const metadataUpdate: Record<string, string | null> = {};
    if (parsed.data.fullName !== undefined) {
      metadataUpdate.full_name = parsed.data.fullName;
    }
    if (parsed.data.avatarUrl !== undefined) {
      metadataUpdate.avatar_url = parsed.data.avatarUrl === "" ? null : parsed.data.avatarUrl;
    }

    const { data, error } = await supabase.auth.updateUser({ data: metadataUpdate });
    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message || "Failed to update profile" },
        { status: 400, headers: { ...rl.headers, "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { profile: formatProfile(data.user) },
      { headers: { ...rl.headers, "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400, headers: { ...rl.headers, "Cache-Control": "no-store" } }
    );
  }
}
