import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import Header from "../components/header";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { ThemeProvider } from "../components/ThemeProvider";
import { I18nProvider } from "../lib/i18n";
import { SITE_URL, SITE_NAME, DEFAULT_TITLE, SITE_DESCRIPTION } from "../lib/seo";

// Obi: Dela Gothic One (Titel, wie Obi-Werbezeilen) + Zen Kaku Gothic New (Text/UI), SIL OFL.
// Bewusst nur der lateinische Zeichenblock (je ~10 KB): next/font/google lieferte bei diesen
// japanischen Schriften rund 120 Blöcke pro Schnitt aus, jede japanische Zeile auf der Seite
// zog Dutzende davon nach (gemessen 240 Requests / 2,8 MB). Japanisch nutzt die System-Gothic.
const dela = localFont({
  src: "./fonts/dela-gothic-one-400-latin.woff2",
  weight: "400",
  variable: "--font-dela",
  display: "swap",
});
const zenKaku = localFont({
  src: [
    { path: "./fonts/zen-kaku-gothic-new-400-latin.woff2", weight: "400" },
    { path: "./fonts/zen-kaku-gothic-new-500-latin.woff2", weight: "500" },
    { path: "./fonts/zen-kaku-gothic-new-700-latin.woff2", weight: "700" },
  ],
  variable: "--font-zenkaku",
  display: "swap",
});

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
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#10111d" },
    { media: "(prefers-color-scheme: light)", color: "#efe9dc" },
  ],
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
      <body className={`${dela.variable} ${zenKaku.variable} bg-bg text-fg min-h-screen flex flex-col antialiased`}>
        <ThemeProvider>
        <I18nProvider>
        <BackgroundProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[400] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-obi focus:text-on-obi focus:font-bold"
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