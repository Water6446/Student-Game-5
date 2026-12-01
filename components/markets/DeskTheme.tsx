"use client";

import { useCallback, useEffect, useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import { DESK_THEME_KEY, parseDeskTheme, type DeskTheme as Theme } from "@/lib/markets/desk-theme";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Fired on this tab; other tabs (the projector) hear `storage` instead. */
const CHANGED = "desk-theme-changed";

function read(): Theme {
  try {
    return parseDeskTheme(window.localStorage.getItem(DESK_THEME_KEY));
  } catch {
    return "light";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** The desk's theme and how to change it. Saved on this device, shared by its tabs. */
export function useDeskTheme(): [Theme, (t: Theme) => void] {
  const theme = useSyncExternalStore<Theme>(subscribe, read, () => "light");
  const set = useCallback((t: Theme) => {
    try {
      window.localStorage.setItem(DESK_THEME_KEY, t);
    } catch {
      // private mode: the choice cannot be saved, so it stays light
    }
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return [theme, set];
}

/**
 * Wears the desk's look on <html> for as long as a trading screen is mounted,
 * and takes it off on the way out, so the rest of the site keeps its own. On
 * <html>, not a wrapper, because toasts, dialogs and tips are portalled to
 * <body>. A full page load already has it from deskThemeScript; this covers
 * client-side navigation in and out.
 */
export function DeskTheme({ classes, children }: { classes: string; children: ReactNode }) {
  const [theme] = useDeskTheme();

  useIsoLayoutEffect(() => {
    const root = document.documentElement;
    const names = classes.split(" ").filter(Boolean);
    root.classList.add(...names);
    return () => {
      root.classList.remove(...names);
      root.removeAttribute("data-theme");
    };
  }, [classes]);

  useIsoLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  return <>{children}</>;
}
