"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Tailwind's `lg`: from here up the student's screen is the desktop workspace. */
export const DESK_QUERY = "(min-width: 1024px)";

/** Whether a media query matches, kept live. False on the server. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
