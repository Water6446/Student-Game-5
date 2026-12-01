import type { Viewport } from "next";
import { Figtree } from "next/font/google";
import { DeskTheme } from "@/components/markets/DeskTheme";
import { deskThemeScript } from "@/lib/markets/desk-theme";

// The trading desk's one typeface (DESIGN.md §12). Loaded here, so only the
// trading screens download it.
const desk = Figtree({ subsets: ["latin"], variable: "--font-desk", display: "swap" });

const CLASSES = `desk ${desk.variable}`;

export const viewport: Viewport = { themeColor: "#FFFFFF" };

/**
 * Every paper trading screen (setup, student, host, projector, preview) wears
 * the trading desk's look instead of Academy Arcade. The /markets hub is a
 * site page and does not.
 */
export default function TradeLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: deskThemeScript(CLASSES.split(" ")) }} />
      <DeskTheme classes={CLASSES}>{children}</DeskTheme>
    </>
  );
}
