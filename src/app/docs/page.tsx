import type { Metadata } from "next";
import SwaggerDocs from "@/components/SwaggerDocs";

export const metadata: Metadata = {
  title: "API Docs | ValarchiX",
  description:
    "Interactive Swagger UI & OpenAPI 3.0.3 reference for ValarchiX public APIs.",
  openGraph: {
    title: "ValarchiX API Documentation",
    description:
      "Swagger UI reference for ValarchiX live macro rates, AMFI mutual funds, portfolio parsing, Vaathi AI chat, external intelligence APIs, and profile APIs.",
    url: "https://valarchix.vercel.app/docs",
    siteName: "ValarchiX",
    type: "website",
  },
  alternates: {
    canonical: "https://valarchix.vercel.app/docs",
  },
};

export default function DocsPage() {
  return <SwaggerDocs />;
}
