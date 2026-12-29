/**
 * Treg implementation of `IntelligenceProvider`.
 * Uses ONLY verified free-tier endpoints via the centralized M1 client (`./client`).
 * Never throws unhandled provider errors — always returns a normalized `IntelligenceResponse`.
 */

import type {
  CompanyIdentifyRequest,
  IndustryResolveRequest,
  IntelligenceCategory,
  IntelligenceItem,
  IntelligenceProvider,
  IntelligenceResponse,
  IntelligenceSourceRef,
  ProviderAvailability,
  WebSearchRequest,
} from "../types";
import { getTregConfig, type TregConfig } from "./config";
import { callTregEndpoint, isSafePublicUrl } from "./client";
import { TregError } from "./errors";

export interface TregAdapterOptions {
  configOverride?: Partial<TregConfig>;
  fetchImpl?: typeof fetch;
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeErrorResponse(
  endpoint: string,
  category: IntelligenceCategory,
  err: unknown
): IntelligenceResponse<IntelligenceItem> {
  if (err instanceof TregError) {
    return {
      provider: "treg",
      endpoint,
      category,
      status: "error",
      validationStatus: "invalid",
      freshness: "unknown",
      items: [],
      sources: [],
      retrievedAt: nowIso(),
      error: {
        code: err.code,
        message: err.message,
        status: err.status,
        retryable: err.retryable,
      },
    };
  }
  return {
    provider: "treg",
    endpoint,
    category,
    status: "error",
    validationStatus: "invalid",
    freshness: "unknown",
    items: [],
    sources: [],
    retrievedAt: nowIso(),
    error: {
      code: "provider_error",
      message: err instanceof Error ? err.message : "Unknown provider error",
      retryable: false,
    },
  };
}

/**
 * Shared normalizer for heterogeneous Treg web search provider rows.
 * Deduplicates URLs and enforces SSRF safety on every returned URL.
 */
export function normalizeTregSearchPayload(
  payload: unknown,
  limit = 5
): { items: IntelligenceItem[]; sources: IntelligenceSourceRef[]; servedBy?: string } {
  const obj = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const output = obj.output && typeof obj.output === "object" ? (obj.output as Record<string, unknown>) : {};
  const raw = obj.raw && typeof obj.raw === "object" ? (obj.raw as Record<string, unknown>) : {};
  const meta = obj._treg && typeof obj._treg === "object" ? (obj._treg as Record<string, unknown>) : {};

  const servedBy = cleanText(meta.served_by || meta.provider || "", 60) || undefined;
  const candidates =
    (Array.isArray(output.results) && output.results) ||
    (Array.isArray(raw.results) && raw.results) ||
    (Array.isArray(obj.results) && obj.results) ||
    (Array.isArray(raw.organic) && raw.organic) ||
    (Array.isArray(raw.data) && raw.data) ||
    [];

  const seen = new Set<string>();
  const items: IntelligenceItem[] = [];
  const sources: IntelligenceSourceRef[] = [];

  for (const rowUnknown of candidates) {
    if (!rowUnknown || typeof rowUnknown !== "object") continue;
    const row = rowUnknown as Record<string, unknown>;
    const url = cleanText(row.url || row.link || row.href || "", 500);
    if (!url || !isSafePublicUrl(url) || seen.has(url)) continue;

    const title = cleanText(row.title || row.name || url, 180) || url;
    const rawSnippet =
      row.snippet ||
      row.description ||
      row.content ||
      row.text ||
      row.summary ||
      (Array.isArray(row.excerpts) ? row.excerpts.join(" ") : "") ||
      "";
    const summary = cleanText(rawSnippet, 500);
    const publishedAt =
      cleanText(row.publishedDate || row.published_date || row.date || row.age || "", 40) ||
      undefined;

    seen.add(url);
    items.push({ title, summary, url, publishedAt });
    sources.push({ title, url, publishedAt });
    if (items.length >= limit) break;
  }

  return { items, sources, servedBy };
}

function normalizeCompanyPayload(payload: unknown): {
  items: IntelligenceItem[];
  sources: IntelligenceSourceRef[];
} {
  const obj = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const output = obj.output && typeof obj.output === "object" ? (obj.output as Record<string, unknown>) : {};
  const raw = obj.raw;
  const rows: unknown[] = Array.isArray(output.companies)
    ? output.companies
    : Array.isArray(output.results)
      ? output.results
      : Array.isArray(raw)
        ? raw
        : [];

  const items: IntelligenceItem[] = [];
  const sources: IntelligenceSourceRef[] = [];

  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    const name = cleanText(r.company_name || r.name || r.domain || "", 180);
    if (!name) continue;
    const domain = cleanText(r.company_website_domain || r.domain || "", 200);
    const rawUrl = cleanText(r.company_website || r.website || (domain ? `https://${domain}` : ""), 400);
    const url = rawUrl && isSafePublicUrl(rawUrl) ? rawUrl : undefined;
    const summary = cleanText(
      r.description || r.summary || r.industry || (domain ? `Domain: ${domain}` : ""),
      400
    );

    items.push({
      title: name,
      summary,
      url,
      metadata: {
        domain: domain || null,
        industry: cleanText(r.industry || "", 120) || null,
      },
    });
    if (url) sources.push({ title: name, url });
    if (items.length >= 10) break;
  }

  return { items, sources };
}

function normalizeIndustryPayload(payload: unknown): IntelligenceItem[] {
  const obj = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const output = obj.output && typeof obj.output === "object" ? (obj.output as Record<string, unknown>) : {};
  const raw = obj.raw;
  const rows: unknown[] = Array.isArray(output.results)
    ? output.results
    : Array.isArray(output.industries)
      ? output.industries
      : Array.isArray(raw)
        ? raw
        : [];

  const items: IntelligenceItem[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    const title = cleanText(r.name || r.label || r.industry || "", 180);
    if (!title) continue;
    const code = cleanText(String(r.code ?? r.id ?? ""), 80);
    const score = typeof r.score === "number" && Number.isFinite(r.score) ? r.score : null;
    items.push({
      title,
      summary: code ? `Industry code: ${code}` : title,
      metadata: { code: code || null, score },
    });
    if (items.length >= 10) break;
  }
  return items;
}

export class TregAdapter implements IntelligenceProvider {
  readonly name = "treg";
  readonly supportedCategories = ["web", "company"] as const;
  private readonly options: TregAdapterOptions;

  constructor(options: TregAdapterOptions = {}) {
    this.options = options;
  }

  private effectiveConfig(): TregConfig {
    return { ...getTregConfig(), ...(this.options.configOverride || {}) };
  }

  getAvailability(): ProviderAvailability {
    const cfg = this.effectiveConfig();
    if (!cfg.enabled) {
      return {
        provider: this.name,
        available: false,
        freeOnly: cfg.freeOnly,
        supportedCategories: this.supportedCategories,
        reason: "TREG_ENABLED is false",
      };
    }
    if (!cfg.apiKey) {
      return {
        provider: this.name,
        available: false,
        freeOnly: cfg.freeOnly,
        supportedCategories: this.supportedCategories,
        reason: "TREG_API_KEY is not configured",
      };
    }
    return {
      provider: this.name,
      available: true,
      freeOnly: cfg.freeOnly,
      supportedCategories: this.supportedCategories,
    };
  }

  async searchWeb(req: WebSearchRequest): Promise<IntelligenceResponse<IntelligenceItem>> {
    const endpoint = "treg.web.search:free";
    const query = cleanText(req.query, 300);
    const limit = Math.min(Math.max(1, req.limit ?? 5), 10);

    if (!query) {
      return makeErrorResponse(
        endpoint,
        "web",
        new TregError("invalid_input", "Search query is required.", { endpointId: endpoint })
      );
    }

    try {
      const { data, meta } = await callTregEndpoint<unknown>(endpoint, {
        body: { q: query, limit },
        configOverride: this.options.configOverride,
        fetchImpl: this.options.fetchImpl,
      });
      const { items, sources, servedBy } = normalizeTregSearchPayload(data, limit);
      return {
        provider: this.name,
        endpoint,
        category: "web",
        status: "ok",
        validationStatus: items.length > 0 ? "valid" : "empty",
        freshness: "live",
        items,
        sources,
        retrievedAt: nowIso(),
        publishedAt: items.find((i) => i.publishedAt)?.publishedAt,
        servedBy: servedBy || meta.servedBy,
        latencyMs: meta.latencyMs,
        chargedMicro: meta.chargedMicro,
      };
    } catch (err) {
      return makeErrorResponse(endpoint, "web", err);
    }
  }

  async identifyCompany(
    req: CompanyIdentifyRequest
  ): Promise<IntelligenceResponse<IntelligenceItem>> {
    const endpoint = "crustdata.companies.identify";
    const names = req.name ? [cleanText(req.name, 160)].filter(Boolean) : [];
    const domains = req.domain ? [cleanText(req.domain, 160)].filter(Boolean) : [];
    const urls =
      req.profileUrl && isSafePublicUrl(req.profileUrl) ? [cleanText(req.profileUrl, 400)] : [];

    if (names.length === 0 && domains.length === 0 && urls.length === 0) {
      return makeErrorResponse(
        endpoint,
        "company",
        new TregError(
          "invalid_input",
          "Provide at least one valid company name, domain, or public profileUrl.",
          { endpointId: endpoint }
        )
      );
    }

    try {
      const body: Record<string, unknown> = {};
      if (domains.length > 0) body.domains = domains;
      if (names.length > 0) body.names = names;
      if (urls.length > 0) body.professional_network_profile_urls = urls;

      const { data, meta } = await callTregEndpoint<unknown>(endpoint, {
        body,
        configOverride: this.options.configOverride,
        fetchImpl: this.options.fetchImpl,
      });
      const { items, sources } = normalizeCompanyPayload(data);
      return {
        provider: this.name,
        endpoint,
        category: "company",
        status: "ok",
        validationStatus: items.length > 0 ? "valid" : "empty",
        freshness: "live",
        items,
        sources,
        retrievedAt: nowIso(),
        servedBy: meta.servedBy,
        latencyMs: meta.latencyMs,
        chargedMicro: meta.chargedMicro,
      };
    } catch (err) {
      return makeErrorResponse(endpoint, "company", err);
    }
  }

  async resolveIndustry(
    req: IndustryResolveRequest
  ): Promise<IntelligenceResponse<IntelligenceItem>> {
    const endpoint = "akta.companies.industry.resolve";
    const query = cleanText(req.query, 160);
    if (!query) {
      return makeErrorResponse(
        endpoint,
        "company",
        new TregError("invalid_input", "Industry query is required.", { endpointId: endpoint })
      );
    }

    try {
      const { data, meta } = await callTregEndpoint<unknown>(endpoint, {
        query: { query },
        configOverride: this.options.configOverride,
        fetchImpl: this.options.fetchImpl,
      });
      const items = normalizeIndustryPayload(data);
      return {
        provider: this.name,
        endpoint,
        category: "company",
        status: "ok",
        validationStatus: items.length > 0 ? "valid" : "empty",
        freshness: "live",
        items,
        sources: [],
        retrievedAt: nowIso(),
        servedBy: meta.servedBy,
        latencyMs: meta.latencyMs,
        chargedMicro: meta.chargedMicro,
      };
    } catch (err) {
      return makeErrorResponse(endpoint, "company", err);
    }
  }
}

export function createTregAdapter(options: TregAdapterOptions = {}): TregAdapter {
  return new TregAdapter(options);
}
