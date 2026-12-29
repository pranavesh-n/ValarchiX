/**
 * Provider-agnostic contracts for ValarchiX's External Intelligence Layer.
 * Future providers (e.g., Firecrawl, ScrapeGraphAI) implement `IntelligenceProvider`
 * without coupling business logic or Vaathi AI to any single vendor.
 */

export type IntelligenceCategory = "web" | "company" | "seo" | "social";

export type IntelligenceFreshness = "live" | "cached" | "stale" | "unknown";

export type IntelligenceValidationStatus = "valid" | "partial" | "empty" | "invalid";

export type IntelligenceVerificationStatus = "unverified_external" | "none";

export type IntelligenceRequestStatus = "ok" | "error";

export interface IntelligenceSourceRef {
  title: string;
  url: string;
  publishedAt?: string;
}

export interface IntelligenceItem {
  title: string;
  summary: string;
  url?: string;
  publishedAt?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface IntelligenceErrorInfo {
  code: string;
  message: string;
  status?: number;
  retryable: boolean;
}

export interface IntelligenceResponse<T = IntelligenceItem> {
  provider: string;
  endpoint: string;
  category: IntelligenceCategory;
  status: IntelligenceRequestStatus;
  validationStatus: IntelligenceValidationStatus;
  /** Distinguishes structural validation from factual verification. */
  verificationStatus?: IntelligenceVerificationStatus;
  freshness: IntelligenceFreshness;
  /** Age in milliseconds when served from cache. */
  cacheAgeMs?: number;
  items: T[];
  sources: IntelligenceSourceRef[];
  retrievedAt: string;
  publishedAt?: string;
  servedBy?: string;
  latencyMs?: number;
  chargedMicro?: number;
  error?: IntelligenceErrorInfo;
}

export interface ProviderAvailability {
  provider: string;
  available: boolean;
  freeOnly: boolean;
  supportedCategories: readonly IntelligenceCategory[];
  reason?: string;
}

export interface WebSearchRequest {
  query: string;
  limit?: number;
  consumer?: "vaathi" | "rest_api" | "internal";
}

export interface CompanyIdentifyRequest {
  name?: string;
  domain?: string;
  profileUrl?: string;
  consumer?: "vaathi" | "rest_api" | "internal";
}

export interface IndustryResolveRequest {
  query: string;
  consumer?: "vaathi" | "rest_api" | "internal";
}

export interface IntelligenceProvider {
  readonly name: string;
  readonly supportedCategories: readonly IntelligenceCategory[];
  getAvailability(): ProviderAvailability;
  searchWeb(req: WebSearchRequest): Promise<IntelligenceResponse<IntelligenceItem>>;
  identifyCompany?(req: CompanyIdentifyRequest): Promise<IntelligenceResponse<IntelligenceItem>>;
  resolveIndustry?(req: IndustryResolveRequest): Promise<IntelligenceResponse<IntelligenceItem>>;
}
