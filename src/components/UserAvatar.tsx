"use client";

import React, { useState } from "react";

interface UserLike {
  user_metadata?: {
    avatar_url?: unknown;
    picture?: unknown;
  };
  identities?: Array<{
    identity_data?: {
      avatar_url?: unknown;
      picture?: unknown;
    };
  }>;
}

export function isSafeAvatarUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function resolveUserAvatarUrl(user?: UserLike | null): string | null {
  if (!user) return null;
  const candidates = [
    user.user_metadata?.avatar_url,
    user.user_metadata?.picture,
    user.identities?.[0]?.identity_data?.avatar_url,
    user.identities?.[0]?.identity_data?.picture,
  ];
  for (const candidate of candidates) {
    if (isSafeAvatarUrl(candidate)) {
      return candidate.trim();
    }
  }
  return null;
}

interface UserAvatarProps {
  user?: UserLike | null;
  name: string;
  sizeClassName?: string;
  imgClassName?: string;
  fallbackClassName?: string;
  guestLogoClassName?: string;
}

/**
 * Renders an authenticated user's OAuth avatar with referrerPolicy="no-referrer"
 * and automatic fallback to initials if the remote image fails to load.
 */
export function UserAvatar({
  user,
  name,
  sizeClassName = "w-7 h-7",
  imgClassName = "rounded-full object-cover border border-emerald/50",
  fallbackClassName = "rounded-full bg-emerald/20 border border-emerald flex items-center justify-center text-emerald font-black text-xs",
  guestLogoClassName,
}: UserAvatarProps) {
  const avatarUrl = resolveUserAvatarUrl(user);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const initial = name.trim().charAt(0).toUpperCase() || "V";

  if (avatarUrl && failedUrl !== avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(avatarUrl)}
        className={`${sizeClassName} ${imgClassName}`}
      />
    );
  }

  if (user || !guestLogoClassName) {
    return (
      <div className={`${sizeClassName} ${fallbackClassName}`} aria-label={name}>
        {initial}
      </div>
    );
  }

  return (
    <img
      src="/logo.svg"
      alt="ValarchiX"
      className={`${sizeClassName} ${guestLogoClassName}`}
    />
  );
}
