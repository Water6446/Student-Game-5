import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import "./fonts/fonts.css";
import "./globals.css";
import "./desk.css";
import { COLOR } from "@/lib/design/colors";
import { siteUrl } from "@/lib/game/db";
import { Providers } from "@/components/Providers";
import { SkipLink } from "@/components/SkipLink";
import { SiteHeaderGate } from "@/components/marketing/SiteHeaderGate";
import { AUTH_HINT_SCRIPT } from "@/lib/auth/auth-hint";

// The font files are stored in app/fonts, so a build never needs Google Fonts.
// Each call loads a family's Latin letters. Its `fallback` names two families
// from fonts/fonts.css, which explains them: the other alphabets, then a system
// font resized to match. Next would put its own resized font before the other
// alphabets, so adjustFontFallback is off.

// Display: big bold grotesk for headlines, big numbers, button labels and names.
// "Academy Arcade" — punchy game-show confidence over a finance classroom.
const display = localFont({
  src: "./fonts/archivo-latin.woff2",
  weight: "600 900",
  variable: "--font-display",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["'Archivo Extra'", "'Archivo Fallback'"],
});

// Friendly geometric sans for UI/body — professional but a little playful.
const sans = localFont({
  src: "./fonts/hanken-grotesk-latin.woff2",
  weight: "400 700",
  variable: "--font-sans",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["'Hanken Grotesk Extra'", "'Hanken Grotesk Fallback'"],
});

// "Professor's voice" — Fraunces italic, demoted to editorial accents only
// (instructional captions, subtitles, helper copy).
const editorial = localFont({
  src: "./fonts/fraunces-italic-latin.woff2",
  weight: "400 600",
  style: "italic",
  variable: "--font-editorial",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["'Fraunces Extra'", "'Fraunces Fallback'"],
});

// Tabular monospace for money, leaderboards and timers (no layout shift).
// No 600: semibold figures use 700.
const mono = localFont({
  src: [
    { path: "./fonts/jetbrains-mono-latin.woff2", weight: "400 500" },
    { path: "./fonts/jetbrains-mono-latin.woff2", weight: "700 800" },
  ],
  variable: "--font-mono",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["'JetBrains Mono Extra'", "'JetBrains Mono Fallback'"],
});

/** The Supabase API origin, or null when the env var is unset or malformed. */
const SUPABASE_ORIGIN = (() => {
  try {
    return new URL((process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim()).origin;
  } catch {
    return null;
  }
})();

const DESCRIPTION =
  "A classroom simulation of investment risk, for finance and economics courses. " +
  "Students divide their wealth between a safe and a risky asset from their phones, " +
  "the market resolves on the projector, and the class compares what each strategy produced.";

// The share card is app/opengraph-image.tsx; Next wires it into og:image and
// needs metadataBase to make that URL absolute.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  // Pages set a short title ("Account", "Round 3/25 · ABCD") and get the site
  // name appended, so a host's control and projector tabs can be told apart.
  title: { default: "The Risk Game", template: "%s · The Risk Game" },
  description: DESCRIPTION,
  openGraph: {
    title: "The Risk Game",
    description: DESCRIPTION,
    url: siteUrl(),
    siteName: "The Risk Game",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: COLOR.paper,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} ${editorial.variable} ${mono.variable}`}
      // The script below adds data-auth before React hydrates; that one
      // attribute is expected to differ from the server's markup.
      suppressHydrationWarning
    >
      <head>
        {/* Signed in? Read from the cookie's NAME before first paint, so the
            header draws the right buttons from frame one (lib/auth/auth-hint.ts).
            A fixed string: nothing from the request is interpolated into it. */}
        <script dangerouslySetInnerHTML={{ __html: AUTH_HINT_SCRIPT }} />
        {/* Every game screen's first move is a request to Supabase. Opening the
            connection now overlaps its DNS + TLS setup with the JS download.
            crossOrigin matches supabase-js's credential-less CORS fetches, so
            they can reuse this connection. */}
        {SUPABASE_ORIGIN ? (
          <link rel="preconnect" href={SUPABASE_ORIGIN} crossOrigin="anonymous" />
        ) : null}
      </head>
      <body className="min-h-dvh font-sans">
        <SkipLink />
        <Providers>
          {/* Once, here, so it survives navigation instead of being rebuilt by
              every page. The game screens opt out (lib/site-chrome.ts). */}
          <SiteHeaderGate />
          {children}
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
