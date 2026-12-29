"use client";

import React, { useEffect, useRef, useState } from "react";
import { Download, Loader2, Code2 } from "lucide-react";
import { SupportPageHeader } from "@/components/SupportPageHeader";

const SWAGGER_VERSION = "5.17.14";
const SWAGGER_CSS_URL = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}/swagger-ui.css`;
const SWAGGER_JS_URL = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}/swagger-ui-bundle.js`;

type SwaggerBundleFn = (config: {
  url: string;
  domNode: HTMLElement;
  deepLinking: boolean;
  docExpansion: "list" | "full" | "none";
  filter: boolean;
  tryItOutEnabled: boolean;
  displayRequestDuration: boolean;
  defaultModelsExpandDepth: number;
  persistAuthorization: boolean;
  requestInterceptor?: (req: { url: string; credentials?: string }) => { url: string; credentials?: string };
}) => unknown;

declare global {
  interface Window {
    SwaggerUIBundle?: SwaggerBundleFn;
  }
}

export default function SwaggerDocs() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const handleSelectTag = (tag: string) => {
    const next = activeTag === tag ? null : tag;
    setActiveTag(next);

    const root = containerRef.current;
    if (!root) return;

    const filterInput = root.querySelector(
      "input.operation-filter-input"
    ) as HTMLInputElement | null;
    if (filterInput) {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value"
      )?.set;
      setter?.call(filterInput, next ?? "");
      filterInput.dispatchEvent(new Event("input", { bubbles: true }));
    }

    if (next && sectionRef.current) {
      sectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  useEffect(() => {
    let cancelled = false;

    const ensureCss = () => {
      if (document.querySelector(`link[href="${SWAGGER_CSS_URL}"]`)) return;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = SWAGGER_CSS_URL;
      document.head.appendChild(link);
    };

    const initSwagger = () => {
      if (cancelled || !containerRef.current || !window.SwaggerUIBundle) return;
      containerRef.current.innerHTML = "";
      window.SwaggerUIBundle({
        url: "/openapi.json?v=2.6.2",
        domNode: containerRef.current,
        deepLinking: true,
        docExpansion: "list",
        filter: true,
        tryItOutEnabled: true,
        displayRequestDuration: true,
        defaultModelsExpandDepth: -1,
        persistAuthorization: false,
        requestInterceptor: (req) => {
          if (req.url.startsWith(window.location.origin) || req.url.startsWith("/")) {
            req.credentials = "same-origin";
          }
          return req;
        },
      });
      setStatus("ready");
    };

    ensureCss();

    if (window.SwaggerUIBundle) {
      initSwagger();
      return;
    }

    const existingScript = document.querySelector(`script[src="${SWAGGER_JS_URL}"]`) as HTMLScriptElement | null;
    const script = existingScript ?? document.createElement("script");
    const onLoad = () => initSwagger();
    const onError = () => {
      if (!cancelled) setStatus("error");
    };

    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);

    if (!existingScript) {
      script.src = SWAGGER_JS_URL;
      script.async = true;
      document.body.appendChild(script);
    }

    return () => {
      cancelled = true;
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-1 sm:px-2 space-y-6 pb-16 animate-fadeIn">
      <SupportPageHeader
        badge="OpenAPI 3.0.3"
        badgeIcon={<Code2 className="w-3.5 h-3.5" />}
        meta="v2.6.2 • 12 Endpoints"
        title="ValarchiX API Reference"
        description="Interactive documentation for live macro rates, AMFI mutual funds, portfolio parsing, Vaathi AI SSE streaming, authenticated Treg external intelligence APIs, and account endpoints."
        action={
          <a
            href="/openapi.json"
            download="valarchix-openapi.json"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:opacity-90 transition-opacity"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">OpenAPI JSON</span>
          </a>
        }
      />

      {/* Clickable Category Filter Pills */}
      <div ref={sectionRef} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs scroll-mt-20">
        {[
          { label: "System", tag: "System", count: "2 routes" },
          { label: "Mutual Funds", tag: "Mutual Funds", count: "2 routes" },
          { label: "Portfolio", tag: "Portfolio", count: "2 routes" },
          { label: "AI Assistant", tag: "AI Assistant", count: "1 stream" },
          { label: "Intelligence", tag: "External Intelligence", count: "4 routes" },
          { label: "Account", tag: "Account", count: "2 ops" },
        ].map((g) => {
          const isSelected = activeTag === g.tag;
          return (
            <button
              key={g.label}
              type="button"
              onClick={() => handleSelectTag(g.tag)}
              aria-pressed={isSelected}
              className={`rounded-xl px-3 py-2.5 text-center border transition cursor-pointer active:scale-[0.98] ${
                isSelected
                  ? "bg-emerald/15 border-emerald text-emerald shadow-sm"
                  : "bg-navy-card border-border-navy hover:border-emerald/50 hover:bg-navy-light/40 text-heading"
              }`}
            >
              <div className={`font-bold truncate ${isSelected ? "text-emerald" : "text-heading"}`}>
                {g.label}
              </div>
              <div className={`text-[11px] ${isSelected ? "text-emerald/85" : "text-muted-grey"}`}>
                {g.count}
              </div>
            </button>
          );
        })}
      </div>

      {/* Theme-Aware Swagger UI Container */}
      <section className="rounded-xl border border-border-navy bg-navy-card overflow-hidden">
        {status === "loading" && (
          <div className="flex items-center justify-center gap-2.5 py-20 text-sm text-muted-grey">
            <Loader2 className="h-4 w-4 animate-spin text-emerald" />
            Loading API reference...
          </div>
        )}
        {status === "error" && (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-rose-400">
              Could not load Swagger UI assets from CDN.
            </p>
            <p className="text-xs text-muted-grey">
              Download the specification directly:{" "}
              <a href="/openapi.json" className="underline font-semibold text-emerald">
                /openapi.json
              </a>
            </p>
          </div>
        )}
        <div
          ref={containerRef}
          className={`valarchix-swagger px-3 py-4 sm:px-6 sm:py-6 ${
            activeTag ? "valarchix-swagger-filtered" : ""
          } ${status === "loading" ? "hidden" : ""}`}
        />
      </section>

      <style jsx global>{`
        /* =====================================================================
           VALARCHIX NATIVE SWAGGER UI THEME (DARK + LIGHT)
           Uses ValarchiX CSS tokens from globals.css for high WCAG contrast
           ===================================================================== */
        .valarchix-swagger .swagger-ui {
          font-family: var(--font-sans), ui-sans-serif, system-ui, sans-serif;
          color: var(--text-main-color);
          background: transparent;
        }

        .valarchix-swagger .swagger-ui .topbar {
          display: none !important;
        }

        .valarchix-swagger .swagger-ui .wrapper {
          padding: 0;
          max-width: 100%;
        }

        /* Compact filtered view: jump endpoints right below the category pills */
        .valarchix-swagger-filtered .swagger-ui .info,
        .valarchix-swagger-filtered .swagger-ui .filter-container {
          display: none !important;
        }
        .valarchix-swagger-filtered .swagger-ui .scheme-container {
          padding: 10px 14px;
          margin-bottom: 12px;
        }

        /* Info Header */
        .valarchix-swagger .swagger-ui .info {
          margin: 0 0 24px;
        }

        .valarchix-swagger .swagger-ui .info .title {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
          color: var(--heading-color) !important;
          font-size: 1.875rem;
          font-weight: 800;
          letter-spacing: -0.025em;
          font-family: var(--font-sans), ui-sans-serif, system-ui, sans-serif;
        }

        .valarchix-swagger .swagger-ui .info .title small {
          top: 0;
          margin: 0;
          padding: 3px 10px;
          border-radius: 9999px;
          font-size: 0.75rem;
          font-weight: 700;
          font-family: var(--font-mono), ui-monospace, monospace;
          background: var(--card-hover-bg-color);
          border: 1px solid var(--border-subtle);
          color: var(--text-main-color);
        }

        .valarchix-swagger .swagger-ui .info .title small pre {
          color: inherit !important;
          font-family: inherit;
        }

        .valarchix-swagger .swagger-ui .info .title small.version-stamp {
          background: rgba(16, 185, 129, 0.14);
          border: 1px solid rgba(16, 185, 129, 0.35);
          color: var(--emerald-color);
        }

        .valarchix-swagger .swagger-ui .info .main .url,
        .valarchix-swagger .swagger-ui .info a {
          color: var(--emerald-color) !important;
          font-family: var(--font-mono), ui-monospace, monospace;
          font-size: 0.8125rem;
          font-weight: 600;
          text-decoration: none;
        }

        .valarchix-swagger .swagger-ui .info a:hover {
          text-decoration: underline;
        }

        .valarchix-swagger .swagger-ui .info p,
        .valarchix-swagger .swagger-ui .info li,
        .valarchix-swagger .swagger-ui .info table {
          color: var(--text-muted-color) !important;
          font-size: 0.9rem;
          line-height: 1.6;
        }

        /* Servers & Authorize Bar */
        .valarchix-swagger .swagger-ui .scheme-container {
          background: var(--bg-color) !important;
          border: 1px solid var(--border-color) !important;
          border-radius: 12px;
          box-shadow: none !important;
          padding: 16px 18px;
          margin: 0 0 20px;
        }

        .valarchix-swagger .swagger-ui .servers-title,
        .valarchix-swagger .swagger-ui .servers label {
          color: var(--heading-color) !important;
          font-size: 0.75rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .valarchix-swagger .swagger-ui select {
          background: var(--card-bg-color) !important;
          color: var(--heading-color) !important;
          border: 1px solid var(--border-subtle) !important;
          border-radius: 8px;
          box-shadow: none !important;
          font-family: var(--font-mono), ui-monospace, monospace;
          font-size: 0.8125rem;
          padding: 8px 12px;
        }

        .valarchix-swagger .swagger-ui select:focus {
          border-color: var(--emerald-color) !important;
          outline: none;
        }

        /* Filter Input */
        .valarchix-swagger .swagger-ui .filter-container {
          padding: 0;
          margin: 0 0 24px;
        }

        .valarchix-swagger .swagger-ui .filter .operation-filter-input {
          width: 100%;
          margin: 0;
          padding: 10px 14px;
          background: var(--bg-color) !important;
          color: var(--heading-color) !important;
          border: 1px solid var(--border-subtle) !important;
          border-radius: 10px;
          font-size: 0.875rem;
          transition: border-color 150ms ease;
        }

        .valarchix-swagger .swagger-ui .filter .operation-filter-input::placeholder {
          color: var(--text-muted-color);
          opacity: 0.65;
        }

        .valarchix-swagger .swagger-ui .filter .operation-filter-input:focus {
          border-color: var(--emerald-color) !important;
          outline: none;
          box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.15);
        }

        /* Tag Group Headers */
        .valarchix-swagger .swagger-ui .opblock-tag-section {
          margin-bottom: 20px;
        }

        .valarchix-swagger .swagger-ui .opblock-tag {
          border-bottom: 1px solid var(--border-color) !important;
          padding: 12px 4px;
          margin: 0 0 12px;
          color: var(--heading-color) !important;
          font-family: var(--font-sans), ui-sans-serif, system-ui, sans-serif;
          font-size: 1.25rem;
          font-weight: 700;
        }

        .valarchix-swagger .swagger-ui .opblock-tag:hover {
          background: transparent !important;
        }

        .valarchix-swagger .swagger-ui .opblock-tag small {
          color: var(--text-muted-color) !important;
          font-size: 0.8125rem;
          font-weight: 400;
        }

        .valarchix-swagger .swagger-ui .opblock-tag svg,
        .valarchix-swagger .swagger-ui svg.arrow,
        .valarchix-swagger .swagger-ui .expand-operation svg,
        .valarchix-swagger .swagger-ui .model-toggle::after {
          fill: var(--text-muted-color) !important;
          color: var(--text-muted-color) !important;
        }

        /* Operation Cards */
        .valarchix-swagger .swagger-ui .opblock {
          background: var(--bg-color) !important;
          border: 1px solid var(--border-subtle) !important;
          border-radius: 12px;
          box-shadow: none !important;
          margin: 0 0 12px;
          overflow: hidden;
        }

        .valarchix-swagger .swagger-ui .opblock .opblock-summary {
          padding: 10px 14px;
          border-bottom: 1px solid transparent;
        }

        .valarchix-swagger .swagger-ui .opblock.is-open .opblock-summary {
          border-bottom-color: var(--border-color) !important;
        }

        .valarchix-swagger .swagger-ui .opblock .opblock-summary-path,
        .valarchix-swagger .swagger-ui .opblock .opblock-summary-path__deprecated {
          color: var(--heading-color) !important;
          font-family: var(--font-mono), ui-monospace, monospace;
          font-size: 0.875rem;
          font-weight: 600;
        }

        .valarchix-swagger .swagger-ui .opblock .opblock-summary-description {
          color: var(--text-muted-color) !important;
          font-size: 0.8125rem;
          font-weight: 500;
        }

        .valarchix-swagger .swagger-ui .opblock .opblock-summary-method {
          min-width: 72px;
          border-radius: 6px;
          font-family: var(--font-mono), ui-monospace, monospace;
          font-size: 0.75rem;
          font-weight: 800;
          letter-spacing: 0.04em;
          padding: 6px 10px;
          text-shadow: none;
        }

        /* Semantic Method Accents - Dark Mode */
        .valarchix-swagger .swagger-ui .opblock.opblock-get {
          border-color: rgba(16, 185, 129, 0.35) !important;
        }
        .valarchix-swagger .swagger-ui .opblock.opblock-get .opblock-summary {
          background: rgba(16, 185, 129, 0.08) !important;
        }
        .valarchix-swagger .swagger-ui .opblock.opblock-get .opblock-summary-method {
          background: #10b981 !important;
          color: #020617 !important;
        }

        .valarchix-swagger .swagger-ui .opblock.opblock-post {
          border-color: rgba(56, 189, 248, 0.35) !important;
        }
        .valarchix-swagger .swagger-ui .opblock.opblock-post .opblock-summary {
          background: rgba(56, 189, 248, 0.08) !important;
        }
        .valarchix-swagger .swagger-ui .opblock.opblock-post .opblock-summary-method {
          background: #38bdf8 !important;
          color: #020617 !important;
        }

        .valarchix-swagger .swagger-ui .opblock.opblock-patch,
        .valarchix-swagger .swagger-ui .opblock.opblock-put {
          border-color: rgba(245, 158, 11, 0.35) !important;
        }
        .valarchix-swagger .swagger-ui .opblock.opblock-patch .opblock-summary,
        .valarchix-swagger .swagger-ui .opblock.opblock-put .opblock-summary {
          background: rgba(245, 158, 11, 0.08) !important;
        }
        .valarchix-swagger .swagger-ui .opblock.opblock-patch .opblock-summary-method,
        .valarchix-swagger .swagger-ui .opblock.opblock-put .opblock-summary-method {
          background: #f59e0b !important;
          color: #020617 !important;
        }

        .valarchix-swagger .swagger-ui .opblock.opblock-delete {
          border-color: rgba(244, 63, 94, 0.35) !important;
        }
        .valarchix-swagger .swagger-ui .opblock.opblock-delete .opblock-summary {
          background: rgba(244, 63, 94, 0.08) !important;
        }
        .valarchix-swagger .swagger-ui .opblock.opblock-delete .opblock-summary-method {
          background: #f43f5e !important;
          color: #ffffff !important;
        }

        /* Light Mode Method Refinements */
        .light .valarchix-swagger .swagger-ui .opblock.opblock-get .opblock-summary {
          background: #ecfdf5 !important;
        }
        .light .valarchix-swagger .swagger-ui .opblock.opblock-get .opblock-summary-method {
          background: #059669 !important;
          color: #ffffff !important;
        }
        .light .valarchix-swagger .swagger-ui .opblock.opblock-post .opblock-summary {
          background: #f0f9ff !important;
        }
        .light .valarchix-swagger .swagger-ui .opblock.opblock-post .opblock-summary-method {
          background: #0284c7 !important;
          color: #ffffff !important;
        }
        .light .valarchix-swagger .swagger-ui .opblock.opblock-patch .opblock-summary,
        .light .valarchix-swagger .swagger-ui .opblock.opblock-put .opblock-summary {
          background: #fffbeb !important;
        }
        .light .valarchix-swagger .swagger-ui .opblock.opblock-patch .opblock-summary-method,
        .light .valarchix-swagger .swagger-ui .opblock.opblock-put .opblock-summary-method {
          background: #d97706 !important;
          color: #ffffff !important;
        }
        .light .valarchix-swagger .swagger-ui .opblock.opblock-delete .opblock-summary {
          background: #fff1f2 !important;
        }
        .light .valarchix-swagger .swagger-ui .opblock.opblock-delete .opblock-summary-method {
          background: #e11d48 !important;
          color: #ffffff !important;
        }

        /* Lock Icons */
        .valarchix-swagger .swagger-ui .authorization__btn svg {
          fill: var(--text-muted-color) !important;
        }
        .valarchix-swagger .swagger-ui .authorization__btn.locked svg {
          fill: var(--emerald-color) !important;
        }

        /* Expanded Operation Body */
        .valarchix-swagger .swagger-ui .opblock-body {
          background: var(--card-bg-color) !important;
        }

        .valarchix-swagger .swagger-ui .opblock-section-header {
          background: var(--card-hover-bg-color) !important;
          border-top: 1px solid var(--border-color);
          border-bottom: 1px solid var(--border-color);
          box-shadow: none !important;
        }

        .valarchix-swagger .swagger-ui .opblock-section-header h4,
        .valarchix-swagger .swagger-ui .opblock-section-header label {
          color: var(--heading-color) !important;
          font-size: 0.8125rem;
          font-weight: 700;
        }

        .valarchix-swagger .swagger-ui .opblock-description-wrapper p,
        .valarchix-swagger .swagger-ui .opblock-external-docs-wrapper p,
        .valarchix-swagger .swagger-ui .opblock-title_normal p,
        .valarchix-swagger .swagger-ui .response-col_description,
        .valarchix-swagger .swagger-ui .response-col_description__inner p,
        .valarchix-swagger .swagger-ui .parameter__name,
        .valarchix-swagger .swagger-ui .parameter__type,
        .valarchix-swagger .swagger-ui .parameter__in,
        .valarchix-swagger .swagger-ui .prop-format,
        .valarchix-swagger .swagger-ui .response-col_status,
        .valarchix-swagger .swagger-ui .tab li button.tablinks,
        .valarchix-swagger .swagger-ui table thead tr th,
        .valarchix-swagger .swagger-ui table thead tr td,
        .valarchix-swagger .swagger-ui .model-title,
        .valarchix-swagger .swagger-ui .model {
          color: var(--text-main-color) !important;
        }

        .valarchix-swagger .swagger-ui .parameter__name.required::after {
          color: var(--rose-color) !important;
        }

        .valarchix-swagger .swagger-ui .parameter__type {
          color: var(--emerald-color) !important;
          font-family: var(--font-mono), ui-monospace, monospace;
        }

        .valarchix-swagger .swagger-ui .parameter__in,
        .valarchix-swagger .swagger-ui .renderedMarkdown p,
        .valarchix-swagger .swagger-ui .response-col_links {
          color: var(--text-muted-color) !important;
        }

        .valarchix-swagger .swagger-ui table thead tr th,
        .valarchix-swagger .swagger-ui table thead tr td {
          border-bottom-color: var(--border-color) !important;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .valarchix-swagger .swagger-ui table tbody tr td {
          border-bottom-color: var(--border-color) !important;
          color: var(--text-muted-color) !important;
        }

        /* Inputs & Textareas */
        .valarchix-swagger .swagger-ui input[type="text"],
        .valarchix-swagger .swagger-ui input[type="password"],
        .valarchix-swagger .swagger-ui input[type="search"],
        .valarchix-swagger .swagger-ui input[type="email"],
        .valarchix-swagger .swagger-ui textarea {
          background: var(--bg-color) !important;
          color: var(--heading-color) !important;
          border: 1px solid var(--border-subtle) !important;
          border-radius: 8px;
          font-family: var(--font-mono), ui-monospace, monospace;
          font-size: 0.8125rem;
        }

        .valarchix-swagger .swagger-ui input:focus,
        .valarchix-swagger .swagger-ui textarea:focus {
          border-color: var(--emerald-color) !important;
          outline: none;
        }

        /* Code & Response Pre Blocks (Crisp dark slate in both themes) */
        .valarchix-swagger .swagger-ui .highlight-code > .microlight,
        .valarchix-swagger .swagger-ui pre.microlight,
        .valarchix-swagger .swagger-ui .curl-command pre.microlight {
          background: #070a12 !important;
          color: #f1f5f9 !important;
          border: 1px solid #1f2937 !important;
          border-radius: 10px;
          font-family: var(--font-mono), ui-monospace, monospace;
          font-size: 0.8125rem;
          padding: 14px;
        }

        .valarchix-swagger .swagger-ui .copy-to-clipboard {
          background: #1f2937 !important;
          border: 1px solid #374151 !important;
          border-radius: 6px;
        }

        /* Buttons */
        .valarchix-swagger .swagger-ui .btn {
          border-radius: 8px;
          box-shadow: none !important;
          font-family: var(--font-sans), ui-sans-serif, system-ui, sans-serif;
          font-weight: 700;
          font-size: 0.8125rem;
          transition: opacity 150ms ease, border-color 150ms ease;
        }

        .valarchix-swagger .swagger-ui .btn.authorize {
          border: 1px solid var(--emerald-color) !important;
          background: rgba(16, 185, 129, 0.12) !important;
          color: var(--emerald-color) !important;
          padding: 7px 16px;
        }

        .valarchix-swagger .swagger-ui .btn.authorize svg {
          fill: var(--emerald-color) !important;
        }

        .valarchix-swagger .swagger-ui .btn.execute {
          background: #10b981 !important;
          border-color: #10b981 !important;
          color: #020617 !important;
        }

        .light .valarchix-swagger .swagger-ui .btn.execute {
          background: #059669 !important;
          border-color: #059669 !important;
          color: #ffffff !important;
        }

        .valarchix-swagger .swagger-ui .btn.try-out__btn,
        .valarchix-swagger .swagger-ui .btn.btn-clear,
        .valarchix-swagger .swagger-ui .btn.cancel {
          background: var(--card-hover-bg-color) !important;
          border: 1px solid var(--border-subtle) !important;
          color: var(--heading-color) !important;
        }

        .valarchix-swagger .swagger-ui .btn.cancel {
          border-color: rgba(244, 63, 94, 0.45) !important;
          color: var(--rose-color) !important;
        }

        /* Models / Schemas Section */
        .valarchix-swagger .swagger-ui section.models {
          background: var(--bg-color) !important;
          border: 1px solid var(--border-color) !important;
          border-radius: 12px;
          margin-top: 28px;
        }

        .valarchix-swagger .swagger-ui section.models h4 {
          color: var(--heading-color) !important;
          border-bottom-color: var(--border-color) !important;
          font-size: 1rem;
          font-weight: 700;
        }

        .valarchix-swagger .swagger-ui section.models h4 svg {
          fill: var(--text-muted-color) !important;
        }

        .valarchix-swagger .swagger-ui section.models .model-container {
          background: var(--card-bg-color) !important;
          border: 1px solid var(--border-color) !important;
          border-radius: 10px;
          margin: 10px 14px;
        }

        .valarchix-swagger .swagger-ui .model-box {
          background: transparent !important;
        }

        .valarchix-swagger .swagger-ui .model .property.primitive {
          color: var(--text-muted-color) !important;
        }

        .valarchix-swagger .swagger-ui .prop-type {
          color: var(--cyan-color) !important;
          font-family: var(--font-mono), ui-monospace, monospace;
        }

        /* Authorize Modal */
        .valarchix-swagger .swagger-ui .dialog-ux .backdrop-ux {
          background: rgba(2, 6, 23, 0.72) !important;
        }

        .valarchix-swagger .swagger-ui .dialog-ux .modal-ux {
          background: var(--card-bg-color) !important;
          border: 1px solid var(--border-subtle) !important;
          border-radius: 14px;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.6) !important;
        }

        .valarchix-swagger .swagger-ui .dialog-ux .modal-ux-header {
          border-bottom-color: var(--border-color) !important;
        }

        .valarchix-swagger .swagger-ui .dialog-ux .modal-ux-header h3,
        .valarchix-swagger .swagger-ui .dialog-ux .modal-ux-content h4,
        .valarchix-swagger .swagger-ui .dialog-ux .modal-ux-content p,
        .valarchix-swagger .swagger-ui .dialog-ux .modal-ux-content label {
          color: var(--heading-color) !important;
        }

        .valarchix-swagger .swagger-ui .dialog-ux .modal-ux-header .close-modal svg {
          fill: var(--text-muted-color) !important;
        }

        .valarchix-swagger .swagger-ui .responses-inner h4,
        .valarchix-swagger .swagger-ui .responses-inner h5 {
          color: var(--heading-color) !important;
        }

        .valarchix-swagger .swagger-ui .response-control-media-type__accept-message {
          color: var(--emerald-color) !important;
        }

        .valarchix-swagger .swagger-ui .opblock-body pre.microlight span {
          color: inherit;
        }
      `}</style>
    </div>
  );
}
