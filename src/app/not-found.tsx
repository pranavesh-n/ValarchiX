import Link from "next/link";
import { Compass, Home, Calculator } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full rounded-2xl border border-border-navy bg-navy-card p-8 text-center shadow-lg space-y-5">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald/10 text-emerald">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald">
            404 — Page Not Found
          </p>
          <h1 className="text-2xl font-bold text-heading">
            This route doesn&apos;t exist
          </h1>
          <p className="text-sm text-muted-grey leading-relaxed">
            The page you&apos;re looking for may have moved or the URL might be
            mistyped.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            Back to Home
          </Link>
          <Link
            href="/sip"
            className="inline-flex items-center gap-2 rounded-lg border border-border-navy bg-navy-light px-4 py-2.5 text-sm font-semibold text-light-grey transition-colors hover:border-emerald/50"
          >
            <Calculator className="h-4 w-4" aria-hidden="true" />
            SIP Calculator
          </Link>
        </div>
      </div>
    </div>
  );
}
