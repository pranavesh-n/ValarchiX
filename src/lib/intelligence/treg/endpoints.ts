/**
 * Verified Treg endpoint registry with strict free-tier allowlisting.
 * Every endpoint listed here was checked against https://treg.to/catalog/search.
 * When `freeOnly` is true (the default), any endpoint NOT explicitly marked
 * `freeTier: true` is blocked BEFORE any upstream HTTP request is sent.
 */

import { TregError } from "./errors";

export type TregCategory = "web" | "company" | "seo" | "social";

export interface TregEndpointDef {
  id: string;
  category: TregCategory;
  method: "GET" | "POST";
  freeTier: boolean;
  /** Verified catalog cost in USD (0 = free). */
  costUsd: number;
  description: string;
}

export const TREG_ENDPOINTS = {
  "treg.web.search:free": {
    id: "treg.web.search:free",
    category: "web",
    method: "POST",
    freeTier: true,
    costUsd: 0,
    description: "Routed open-web search restricted strictly to free-tier providers (:free suffix).",
  },
  "crustdata.companies.identify": {
    id: "crustdata.companies.identify",
    category: "company",
    method: "POST",
    freeTier: true,
    costUsd: 0,
    description: "Resolve a company from domain, name, or profile URL.",
  },
  "akta.companies.industry.resolve": {
    id: "akta.companies.industry.resolve",
    category: "company",
    method: "GET",
    freeTier: true,
    costUsd: 0,
    description: "Resolve free-text industry description to Akta industry codes.",
  },
  "forager.industries.autocomplete": {
    id: "forager.industries.autocomplete",
    category: "company",
    method: "GET",
    freeTier: true,
    costUsd: 0,
    description: "Look up industry IDs by name.",
  },
  "tomba.web.domain.disposable": {
    id: "tomba.web.domain.disposable",
    category: "web",
    method: "GET",
    freeTier: true,
    costUsd: 0,
    description: "Check whether a web/email domain is disposable.",
  },
  // Paid routed endpoints — registered strictly so free-only mode explicitly blocks them
  "treg.web.search": {
    id: "treg.web.search",
    category: "web",
    method: "POST",
    freeTier: false,
    costUsd: 0.00089,
    description: "Paid routed web search across 19 providers.",
  },
  "treg.web.extract": {
    id: "treg.web.extract",
    category: "web",
    method: "POST",
    freeTier: false,
    costUsd: 0.00038,
    description: "Paid routed web page content extraction across 15 providers.",
  },
  "treg.companies.enrich": {
    id: "treg.companies.enrich",
    category: "company",
    method: "POST",
    freeTier: false,
    costUsd: 0.00074,
    description: "Paid routed company enrichment across 36 providers.",
  },
} as const satisfies Record<string, TregEndpointDef>;

export type TregEndpointId = keyof typeof TREG_ENDPOINTS;

export function getFreeTierAllowlist(): TregEndpointDef[] {
  return Object.values(TREG_ENDPOINTS).filter((ep) => ep.freeTier && ep.costUsd === 0);
}

/**
 * Enforce endpoint allowlist and strict free-tier-only policy BEFORE any network call.
 */
export function assertEndpointAllowed(endpointId: string, freeOnly: boolean): TregEndpointDef {
  const def = (TREG_ENDPOINTS as Record<string, TregEndpointDef>)[endpointId];
  if (!def) {
    throw new TregError(
      "unknown_endpoint",
      `Blocked unverified Treg endpoint "${endpointId}". Add it to TREG_ENDPOINTS after verifying catalog pricing.`,
      { endpointId, retryable: false }
    );
  }
  if (freeOnly && (!def.freeTier || def.costUsd > 0)) {
    throw new TregError(
      "paid_blocked",
      `Blocked paid Treg endpoint "${endpointId}" ($${def.costUsd}/call) because TREG_FREE_ONLY=true.`,
      { endpointId, retryable: false }
    );
  }
  return def;
}
