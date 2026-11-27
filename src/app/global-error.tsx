"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("ValarchiX global error:", {
      message: error.message,
      digest: error.digest,
    });
  }, [error]);

  return (
    <html lang="en" className="dark h-full">
      <body className="min-h-full flex items-center justify-center bg-[#0b0f19] text-[#f8fafc] px-4 py-12 font-sans antialiased">
        <div
          role="alert"
          className="max-w-md w-full rounded-2xl border border-[#1f2937] bg-[#111827] p-8 text-center shadow-lg space-y-5"
        >
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#10b981]">
              ValarchiX
            </p>
            <h1 className="text-xl font-bold text-white">
              Application Error
            </h1>
            <p className="text-sm text-[#cbd5e1] leading-relaxed">
              We hit an unexpected issue loading the application. Please try
              reloading or return to the home page.
            </p>
            {error.digest && (
              <p className="text-xs font-mono text-[#94a3b8] pt-1">
                Reference ID: {error.digest}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={reset}
              className="rounded-lg bg-[#10b981] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
            >
              Reload view
            </button>
            <Link
              href="/"
              className="rounded-lg border border-[#374151] bg-[#1f2937] px-4 py-2.5 text-sm font-semibold text-[#f8fafc] transition-colors hover:border-[#10b981]"
            >
              Go home
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
