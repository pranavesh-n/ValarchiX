import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navigation from "@/components/Navigation";
import InstallPwaModal from "@/components/InstallPwaModal";
import AppLockGate from "@/components/AppLockGate";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ValarchiX | Financial Knowledge OS",
  description: "Learn. Analyze. Invest Smarter. Understand businesses, mutual funds, taxes, retirement, and personal finance through data-driven education.",
  manifest: "/manifest.json",
  icons: {
    icon: "/logo.svg",
    apple: "/icon-192x192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ValarchiX",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0f19",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var theme = localStorage.getItem('theme') || 'dark';
                if (theme === 'light') {
                  document.documentElement.classList.remove('dark');
                  document.documentElement.classList.add('light');
                } else {
                  document.documentElement.classList.add('dark');
                  document.documentElement.classList.remove('light');
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-navy-bg text-light-grey" suppressHydrationWarning>
        <AppLockGate>
          <Navigation />
          <div className="flex-1 flex flex-col min-w-0 w-full overflow-x-hidden">
            <main className="flex-1 px-3 sm:px-6 md:px-8 lg:px-10 pt-3 sm:pt-6 pb-24 md:pb-12 max-w-[1680px] w-full mx-auto min-w-0 overflow-x-hidden">
              {children}
            </main>
            
            {/* Universal Footer Disclaimer */}
            <footer className="border-t border-border-navy bg-footer-bg py-6 pb-28 md:pb-8 px-4 sm:px-6 md:px-8 lg:px-10 text-center text-xs text-muted-grey mt-auto">
              <div className="max-w-[1680px] mx-auto space-y-3 flex flex-col items-center">
                <p className="font-semibold text-emerald">
                  💡 &ldquo;We don&apos;t tell what to pick, we tell how to pick&rdquo;
                </p>
                <p className="leading-relaxed max-w-4xl mx-auto">
                  ValarchiX is an educational simulator for building financial knowledge. Calculators, planning models, and metrics are designed to teach analytical thinking. We do not provide SEBI-registered investment, legal, or tax advice. Read our full <a href="/disclaimer" className="text-emerald hover:underline font-semibold">Disclaimer &amp; Legal Disclosures</a> before using the platform.
                </p>
                <div className="pt-2 flex items-center justify-center gap-3">
                  <a
                    href="https://sellwithboost.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="dark:hidden inline-block transition-opacity hover:opacity-85"
                  >
                    <img
                      src="https://sellwithboost.com/badge/listing.svg"
                      alt="Listed on Sell With boost"
                      style={{ height: "40px", width: "auto" }}
                    />
                  </a>
                  <a
                    href="https://sellwithboost.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden dark:inline-block transition-opacity hover:opacity-85"
                  >
                    <img
                      src="https://sellwithboost.com/badge/listing-dark.svg"
                      alt="Listed on Sell With boost"
                      style={{ height: "40px", width: "auto" }}
                    />
                  </a>
                </div>
                <p>© {new Date().getFullYear()} ValarchiX. All rights reserved.</p>
              </div>
            </footer>
          </div>
        </AppLockGate>
      </body>
    </html>
  );
}
