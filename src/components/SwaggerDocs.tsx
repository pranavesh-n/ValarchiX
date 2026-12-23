"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Loader2 } from "lucide-react";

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
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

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
        url: "/openapi.json",
        domNode: containerRef.current,
        deepLinking: true,
        docExpansion: "list",
        filter: true,
        tryItOutEnabled: true,
        displayRequestDuration: true,
        defaultModelsExpandDepth: 1,
        persistAuthorization: false,
        requestInterceptor: (req) => {
          // Include same-origin Supabase cookies when testing authenticated endpoints locally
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
    <div className="space-y-4">
      {/* Compact Header matching Panam Dekho & Sikkanam */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-navy bg-navy-card px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-navy bg-navy-bg px-2.5 py-1.5 text-xs font-semibold text-heading hover:border-emerald/50 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            App
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-base font-bold tracking-tight text-heading sm:text-lg">
              ValarchiX API Reference
            </h1>
            <span className="hidden rounded-full border border-emerald/30 bg-emerald/10 px-2 py-0.5 font-mono text-xs font-semibold text-emerald sm:inline-block">
              v2.6.1
            </span>
            <span className="hidden rounded-full border border-border-navy bg-navy-bg px-2 py-0.5 font-mono text-xs text-muted-grey md:inline-block">
              OpenAPI 3.0.3
            </span>
          </div>
        </div>

        <a
          href="/openapi.json"
          download="valarchix-openapi.json"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald px-3 py-1.5 text-xs font-bold text-slate-950 hover:opacity-90 transition-opacity"
        >
          <Download className="h-3.5 w-3.5" />
          OpenAPI JSON
        </a>
      </header>

      {/* Swagger UI Container */}
      <section className="rounded-xl border border-border-navy bg-white text-slate-900 overflow-hidden shadow-sm">
        {status === "loading" && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            Loading Swagger UI...
          </div>
        )}
        {status === "error" && (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-rose-600">
              Could not load Swagger UI assets from CDN.
            </p>
            <p className="text-xs text-slate-600">
              Download the specification directly:{" "}
              <a href="/openapi.json" className="underline font-semibold text-emerald-700">
                /openapi.json
              </a>
            </p>
          </div>
        )}
        <div
          ref={containerRef}
          className={`valarchix-swagger p-2 sm:p-4 ${status === "loading" ? "hidden" : ""}`}
        />
      </section>

      <style jsx global>{`
        .valarchix-swagger .swagger-ui {
          font-family: var(--font-sans), ui-sans-serif, system-ui, sans-serif;
        }
        .valarchix-swagger .swagger-ui .topbar {
          display: none;
        }
        .valarchix-swagger .swagger-ui .info {
          margin: 12px 0 24px;
        }
        .valarchix-swagger .swagger-ui .info .title {
          font-weight: 800;
          letter-spacing: -0.02em;
          color: #0f172a;
        }
        .valarchix-swagger .swagger-ui .scheme-container {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          box-shadow: none;
          padding: 14px 16px;
        }
        .valarchix-swagger .swagger-ui .opblock {
          border-radius: 10px;
          box-shadow: none;
        }
        .valarchix-swagger .swagger-ui .opblock .opblock-summary-path {
          font-family: var(--font-mono), ui-monospace, monospace;
          font-size: 14px;
        }
        .valarchix-swagger .swagger-ui .filter .operation-filter-input {
          border-radius: 8px;
          border-color: #cbd5e1;
        }
        .valarchix-swagger .swagger-ui .btn {
          border-radius: 8px;
          box-shadow: none;
        }
        .valarchix-swagger .swagger-ui .model-box {
          border-radius: 8px;
        }
      `}</style>
    </div>
  );
}
