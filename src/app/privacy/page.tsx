import type { Metadata } from "next";
import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  Database,
  Globe,
  Cookie,
  UserCheck,
  Mail,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy | ValarchiX",
  description:
    "How ValarchiX handles your Google account info, encrypted financial data, cookies, and privacy rights.",
};

const LAST_UPDATED = "December 27, 2026";
const CONTACT_EMAIL = "pranaveshnandakumar@gmail.com";

export default function PrivacyPage() {
  return (
    <div className="space-y-8 py-4 max-w-4xl mx-auto animate-fadeIn">
      {/* Header */}
      <div className="border-b border-border-navy pb-5 text-center md:text-left">
        <h1 className="text-2xl sm:text-3xl font-black text-heading tracking-tight flex items-center justify-center md:justify-start gap-2.5">
          <ShieldCheck className="text-emerald w-7 h-7" />
          <span>Privacy Policy</span>
        </h1>
        <p className="text-xs sm:text-sm text-muted-grey mt-1.5">
          Last updated: {LAST_UPDATED} &middot; Applies to{" "}
          <span className="text-heading font-semibold">valarchix.vercel.app</span>
        </p>
      </div>

      {/* Summary Banner */}
      <div className="p-5 sm:p-6 card-stat-emerald rounded-2xl space-y-2.5 border">
        <div className="flex items-center gap-2 font-black text-sm">
          <Lock className="w-5 h-5" />
          <span>Our Privacy Commitment</span>
        </div>
        <p className="text-xs sm:text-sm leading-relaxed">
          ValarchiX is built as a privacy-first financial education platform. We
          collect only the minimum information required to authenticate your
          account and sync your saved preferences. We do <strong>not</strong>{" "}
          sell, rent, or trade your personal data, and we do not serve
          third-party ads.
        </p>
      </div>

      {/* Section Grid */}
      <div className="grid md:grid-cols-2 gap-4">
        <section className="p-5 card-tile-neutral rounded-2xl space-y-2.5 border">
          <div className="flex items-center gap-2 text-heading font-extrabold text-sm">
            <UserCheck className="text-emerald w-5 h-5" />
            <h2>1. Information We Collect</h2>
          </div>
          <ul className="text-xs text-muted-grey space-y-1.5 list-disc pl-5 leading-relaxed">
            <li>
              <strong>Google Account Sign-In:</strong> When you sign in with
              Google, we request only basic OAuth scopes (<code>openid</code>,{" "}
              <code>email</code>, and <code>profile</code>) to receive your
              name, email address, and profile picture URL.
            </li>
            <li>
              <strong>Calculator &amp; Profile Data:</strong> Saved goals,
              preferences, and financial inputs you choose to store in your
              account.
            </li>
            <li>
              <strong>Local App State:</strong> Theme selection, passcode lock
              preferences, and cached calculator settings stored in your browser.
            </li>
          </ul>
        </section>

        <section className="p-5 card-tile-neutral rounded-2xl space-y-2.5 border">
          <div className="flex items-center gap-2 text-heading font-extrabold text-sm">
            <Lock className="text-emerald w-5 h-5" />
            <h2>2. Zero-Knowledge Vault Encryption</h2>
          </div>
          <p className="text-xs text-muted-grey leading-relaxed">
            Sensitive financial vault records saved to your account are
            encrypted client-side in your browser using AES-GCM 256-bit
            encryption before being transmitted to cloud storage. Standard
            authentication metadata (such as your email address and session
            identifiers) is stored securely by our authentication provider.
          </p>
        </section>

        <section className="p-5 card-tile-neutral rounded-2xl space-y-2.5 border">
          <div className="flex items-center gap-2 text-heading font-extrabold text-sm">
            <Database className="text-emerald w-5 h-5" />
            <h2>3. How We Use Your Data</h2>
          </div>
          <ul className="text-xs text-muted-grey space-y-1.5 list-disc pl-5 leading-relaxed">
            <li>To authenticate you and maintain your active login session.</li>
            <li>To sync your saved goals and calculator inputs across devices.</li>
            <li>To power interactive tools you explicitly invoke, such as mutual fund lookups and AI Q&amp;A.</li>
            <li>To protect the platform against abuse, CSRF, and unauthorized access.</li>
          </ul>
        </section>

        <section className="p-5 card-tile-neutral rounded-2xl space-y-2.5 border">
          <div className="flex items-center gap-2 text-heading font-extrabold text-sm">
            <Cookie className="text-emerald w-5 h-5" />
            <h2>4. Cookies &amp; Storage</h2>
          </div>
          <p className="text-xs text-muted-grey leading-relaxed">
            We use strictly necessary HTTP-only cookies to handle OAuth security
            checks (<code>state</code>, PKCE verifier, and <code>nonce</code>,
            which expire within 10 minutes) and to maintain your signed-in
            Supabase session. We do not use advertising or cross-site tracking
            cookies.
          </p>
        </section>
      </div>

      {/* Third-Party Services */}
      <section className="p-5 card-tile-neutral rounded-2xl space-y-2.5 border">
        <div className="flex items-center gap-2 text-heading font-extrabold text-sm">
          <Globe className="text-emerald w-5 h-5" />
          <h2>5. Third-Party Services</h2>
        </div>
        <p className="text-xs text-muted-grey leading-relaxed">
          ValarchiX relies on the following services strictly to deliver core
          functionality:
        </p>
        <ul className="text-xs text-muted-grey space-y-1.5 list-disc pl-5 leading-relaxed">
          <li>
            <strong>Google OAuth 2.0:</strong> Authenticates your identity when
            you choose &ldquo;Sign in with Google.&rdquo; Subject to Google&apos;s
            Privacy Policy.
          </li>
          <li>
            <strong>Supabase:</strong> Provides authentication session
            management and encrypted database storage.
          </li>
          <li>
            <strong>Public Market Data Feeds (MFAPI / AMFI):</strong> Supplies
            historical and latest mutual fund NAV data. No personal data is sent
            to these feeds.
          </li>
          <li>
            <strong>AI Assistant Providers (Valarchi Vaathi):</strong> When you
            submit a prompt in Vaathi AI, your message is sent to our configured
            LLM provider solely to generate the response. Do not enter sensitive
            credentials, PAN numbers, or bank account details into chat prompts.
          </li>
        </ul>
      </section>

      {/* Google API Limited Use & Retention */}
      <section className="p-5 card-tile-neutral rounded-2xl space-y-2.5 border">
        <h2 className="text-heading font-extrabold text-sm">
          6. Google User Data, Retention &amp; Deletion
        </h2>
        <p className="text-xs text-muted-grey leading-relaxed">
          ValarchiX&apos;s use and transfer of information received from Google
          APIs adheres to the Google API Services User Data Policy, including
          the Limited Use requirements. We retain your account data only as long
          as your account remains active.
        </p>
        <p className="text-xs text-muted-grey leading-relaxed">
          You may request access to, export of, or complete deletion of your
          account and associated data at any time from your{" "}
          <Link href="/profile" className="text-emerald font-semibold hover:underline">
            Profile
          </Link>{" "}
          page or by emailing us below.
        </p>
      </section>

      {/* Contact */}
      <section className="p-5 card-tile-neutral rounded-2xl space-y-2 border">
        <div className="flex items-center gap-2 text-heading font-extrabold text-sm">
          <Mail className="text-emerald w-5 h-5" />
          <h2>7. Contact &amp; Updates</h2>
        </div>
        <p className="text-xs text-muted-grey leading-relaxed">
          We may update this Privacy Policy from time to time and will revise
          the &ldquo;Last updated&rdquo; date above. For privacy questions or
          data deletion requests, contact:{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="text-emerald font-semibold hover:underline"
          >
            {CONTACT_EMAIL}
          </a>
        </p>
        <p className="text-xs text-muted-grey pt-1">
          Also see our{" "}
          <Link
            href="/disclaimer"
            className="text-emerald font-semibold hover:underline"
          >
            Disclaimer &amp; Legal Disclosures
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
