// The trading desk's look (app/desk.css) is switched on by attributes on
// <html>. This module holds the names and the inline script that sets them
// before first paint; components/markets/DeskTheme.tsx keeps them right
// afterwards. Pure strings, so the server layout can import it.

export type DeskTheme = "light" | "dark";

/** localStorage key for the student's or host's own choice. */
export const DESK_THEME_KEY = "desk-theme";

/**
 * Light unless this device chose dark. The device's own setting is ignored on
 * purpose: everyone in a class (and in a study) starts from the same screen,
 * and a projector in a lit room starts readable.
 */
export function parseDeskTheme(stored: string | null | undefined): DeskTheme {
  return stored === "dark" ? "dark" : "light";
}

/**
 * Puts the desk's classes and theme on <html> while the HTML is still being
 * parsed, so a trading screen never flashes the rest of the site's colours.
 * `classes` comes from next/font at build time, never from a request.
 */
export function deskThemeScript(classes: readonly string[]): string {
  return (
    "(function(){var h=document.documentElement;" +
    `h.classList.add.apply(h.classList,${JSON.stringify(classes)});` +
    `var t="light";try{if(localStorage.getItem(${JSON.stringify(DESK_THEME_KEY)})==="dark")t="dark"}catch(e){}` +
    'h.setAttribute("data-theme",t)})()'
  );
}
