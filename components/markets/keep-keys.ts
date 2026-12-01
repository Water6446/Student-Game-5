import type { KeyboardEvent } from "react";

/**
 * For a pane or chart someone has tabbed to, on a screen where Space and Enter
 * also run a shortcut (useHotkeys on the host's screen: Lock & reveal, which
 * cannot be undone). Space there means "scroll this", so it stays there. After
 * a mouse click the focus is incidental and the shortcut still works.
 */
export function keepKeys(e: KeyboardEvent<HTMLElement>) {
  if (
    (e.key === " " || e.key === "Enter") &&
    e.target === e.currentTarget &&
    e.currentTarget.matches(":focus-visible")
  ) {
    e.stopPropagation();
  }
}
