"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { clsx } from "@/components/clsx";
import { ThemeToggle } from "./ui";

/** The app's mark: a price line on an accent tile. */
export function DeskMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-play text-on-fill",
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-[70%] w-[70%]"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 16.5 8.5 10l4.5 4L21 5.5" />
      </svg>
    </span>
  );
}

/**
 * The bar across the top of every trading screen: the mark, then whatever the
 * screen puts beside it. `home` makes the mark a link out of the game, which
 * a student's screen never offers mid-round.
 */
export function AppBar({
  home,
  start,
  children,
  end,
  className,
}: {
  home?: { href: string; label: string };
  /** replaces the mark (a phone's Back button) */
  start?: ReactNode;
  children?: ReactNode;
  end?: ReactNode;
  className?: string;
}) {
  const brand = (
    <>
      <DeskMark />
      <span className="hidden whitespace-nowrap text-[15px] font-semibold tracking-tight text-ink sm:inline">
        Paper Trading
      </span>
    </>
  );
  return (
    <header
      className={clsx(
        "sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b-hair border-line bg-surface px-4",
        className,
      )}
    >
      {start ??
        (home ? (
          <Link
            href={home.href}
            aria-label={home.label}
            className="-ml-1 flex min-h-[44px] items-center gap-2.5 rounded-lg px-1"
          >
            {brand}
          </Link>
        ) : (
          <span className="flex items-center gap-2.5">{brand}</span>
        ))}
      <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
      <div className="flex shrink-0 items-center gap-1.5">
        {end}
        <ThemeToggle className="-mr-2" />
      </div>
    </header>
  );
}
