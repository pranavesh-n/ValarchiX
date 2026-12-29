import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export interface SupportPageHeaderProps {
  badge: string;
  badgeIcon?: React.ReactNode;
  meta?: string;
  metaIcon?: React.ReactNode;
  title: string;
  description: string;
  backHref?: string;
  backLabel?: string;
  action?: React.ReactNode;
}

export function SupportPageHeader({
  badge,
  badgeIcon,
  meta,
  metaIcon,
  title,
  description,
  backHref = "/profile",
  backLabel = "Back to Profile",
  action,
}: SupportPageHeaderProps) {
  return (
    <div className="space-y-6">
      {/* Top Sub-Header Bar (Sikkanam-style) */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-border-navy">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-grey hover:text-heading transition"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>{backLabel}</span>
        </Link>
        <div className="flex items-center gap-2 shrink-0">
          {action}
          <img
            src="/logo.svg"
            alt="ValarchiX"
            className="w-7 h-7 rounded-lg object-contain border border-border-navy bg-navy-card p-0.5"
          />
          <span className="hidden sm:inline text-sm font-extrabold tracking-tight text-heading">
            ValarchiX
          </span>
        </div>
      </div>

      {/* Editorial Heading Block */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald/12 border border-emerald/25 text-[11px] font-bold uppercase tracking-wider text-emerald">
            {badgeIcon}
            {badge}
          </span>
          {meta && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-navy-card border border-border-navy text-[11px] font-semibold text-muted-grey">
              {metaIcon}
              {meta}
            </span>
          )}
        </div>

        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-heading leading-tight">
          {title}
        </h1>
        <p className="text-sm sm:text-base text-muted-grey max-w-2xl leading-relaxed">
          {description}
        </p>
      </header>
    </div>
  );
}
