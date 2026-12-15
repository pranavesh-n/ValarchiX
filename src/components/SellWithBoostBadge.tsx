"use client";

import { useState } from "react";

/** Renders the Sell With Boost listing badge with a clean text fallback if the external SVG fails to load. */
export function SellWithBoostBadge({ className = "" }: { className?: string }) {
  const [lightFailed, setLightFailed] = useState(false);
  const [darkFailed, setDarkFailed] = useState(false);

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <a
        href="https://sellwithboost.com"
        target="_blank"
        rel="noopener noreferrer"
        className="dark:hidden inline-flex items-center transition-opacity hover:opacity-85"
      >
        {lightFailed ? (
          <span className="px-3 py-1.5 rounded-lg border border-border-navy bg-navy-card text-xs font-semibold text-muted-grey">
            Listed on Sell With Boost
          </span>
        ) : (
          <img
            src="https://sellwithboost.com/badge/listing.svg"
            alt="Listed on Sell With boost"
            style={{ height: "40px", width: "auto" }}
            onError={() => setLightFailed(true)}
          />
        )}
      </a>
      <a
        href="https://sellwithboost.com"
        target="_blank"
        rel="noopener noreferrer"
        className="hidden dark:inline-flex items-center transition-opacity hover:opacity-85"
      >
        {darkFailed ? (
          <span className="px-3 py-1.5 rounded-lg border border-border-navy bg-navy-card text-xs font-semibold text-muted-grey">
            Listed on Sell With Boost
          </span>
        ) : (
          <img
            src="https://sellwithboost.com/badge/listing-dark.svg"
            alt="Listed on Sell With boost"
            style={{ height: "40px", width: "auto" }}
            onError={() => setDarkFailed(true)}
          />
        )}
      </a>
    </div>
  );
}
