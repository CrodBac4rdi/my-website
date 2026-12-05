import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Header from "../components/header";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { ThemeProvider } from "../components/ThemeProvider";
import { I18nProvider } from "../lib/i18n";
import { SITE_URL, SITE_NAME, DEFAULT_TITLE, SITE_DESCRIPTION } from "../lib/seo";

// Cinematic Dark Glass: Space Grotesk (Display), Inter (UI), JetBrains Mono (Code/Tokens)
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const grotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-grotesk",
  display: "swap",
  weight: ["500", "600", "700"],
});
const jbmono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jbmono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "Anime", "Anime Tracker", "Watchlist", "Anime Liste", "Simulcast",
    "Anime Kalender", "Reviews", "TMDB", "Serien tracken", "HORIZON",
  ],
  authors: [{ name: "CrodBac4rdi" }],
  creator: "CrodBac4rdi",
  manifest: "/manifest.webmanifest",
  // Kein alternates.canonical / openGraph.url hier: würde an alle Unterseiten vererbt
  // (Canonical = Startseite). Seiten setzen beides über pageMetadata().
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: SITE_NAME,
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "de_DE",
    title: DEFAULT_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: SITE_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
};

export const viewport: Viewport = {
  themeColor: "#060711",
};

import { BackgroundProvider } from "../components/BackgroundProvider";
import ToastContainer from "../components/Toast";
import PWAManager from "../components/PWAManager";
import Footer from "../components/Footer";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" suppressHydrationWarning>
      <body className={`${inter.variable} ${grotesk.variable} ${jbmono.variable} bg-bg text-fg min-h-screen flex flex-col antialiased selection:bg-primary-600 selection:text-white transition-colors duration-300`}>
        <ThemeProvider>
        <I18nProvider>
        <BackgroundProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[400] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-primary-600 focus:text-white focus:font-semibold"
          >
            Zum Inhalt springen
          </a>
          <Header />

          <main id="main" tabIndex={-1} className="flex-1 w-full p-4 md:p-8 relative z-10 focus:outline-none">
            {children}
          </main>

          <Footer />
          <ToastContainer />
          <PWAManager />
          <Analytics />
          <SpeedInsights />
        </BackgroundProvider>
        </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}