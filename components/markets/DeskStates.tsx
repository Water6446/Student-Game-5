"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { clsx } from "@/components/clsx";
import { AppBar } from "./AppBar";
import { deskButton, Pane, Skel } from "./ui";

/**
 * A trading screen while its data arrives: the bar and empty panes where the
 * real ones will be, so nothing jumps. The routes' loading.tsx files use the
 * same one as their pages, so the two hand over without a flicker.
 */
export function DeskSkeleton({
  label,
  layout,
}: {
  /** read out once: "Loading your game" */
  label: string;
  layout: "workspace" | "host" | "present";
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={clsx("flex min-h-dvh flex-col", layout === "workspace" && "lg:h-dvh")}
    >
      <span className="sr-only">{label}…</span>
      <AppBar />
      {layout === "workspace" ? (
        <div className="grid min-h-0 flex-1 gap-px bg-line lg:grid-cols-[264px_minmax(0,1fr)_316px] xl:grid-cols-[288px_minmax(0,1fr)_336px] 2xl:grid-cols-[336px_minmax(0,1fr)_368px]">
          <div className="hidden bg-surface p-4 lg:block">
            <Lines rows={9} />
          </div>
          <div className="flex flex-col bg-surface p-4 xl:p-5">
            <Skel className="h-4 w-24" />
            <Skel className="mt-3 h-9 w-48" />
            <Skel className="mt-3 h-4 w-32" />
            <Skel className="mt-6 h-56 w-full lg:h-auto lg:min-h-0 lg:flex-1" />
          </div>
          <div className="hidden bg-surface p-4 lg:block">
            <Lines rows={6} />
          </div>
        </div>
      ) : (
        <div
          className={clsx(
            "grid w-full flex-1 content-start gap-4 p-4 lg:gap-5 lg:p-5",
            layout === "host" ? "lg:grid-cols-[minmax(0,1fr)_360px]" : "lg:grid-cols-2",
          )}
        >
          <Pane className="p-5">
            <Skel className="h-8 w-56" />
            <Skel className="mt-6 h-64 w-full" />
          </Pane>
          <Pane className="p-5">
            <Lines rows={6} />
          </Pane>
        </div>
      )}
    </div>
  );
}

function Lines({ rows }: { rows: number }) {
  return (
    <div className="space-y-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <Skel className="h-4 w-1/2" />
          <Skel className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}

/**
 * A dead end on a trading screen: not found, not joined, could not load. It
 * says what happened and offers the way out.
 */
export function DeskStatus({
  title,
  body,
  primary,
  secondary = [],
}: {
  title: string;
  body?: ReactNode;
  /** a link out, or a button when there is something to retry */
  primary: { label: string; href: string } | { label: string; onClick: () => void };
  secondary?: { label: string; href: string }[];
}) {
  const button = deskButton("primary", "lg", "mt-6 w-full");
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar home={{ href: "/", label: "Home" }} />
      <main className="flex flex-1 items-start justify-center px-4 py-12 sm:py-20">
        <Pane className="w-full max-w-md p-6">
          <h1 className="text-xl text-ink">{title}</h1>
          {body ? <p className="mt-2 text-sm leading-6 text-ink-muted">{body}</p> : null}
          {"href" in primary ? (
            <Link href={primary.href} className={button}>
              {primary.label}
            </Link>
          ) : (
            <button type="button" onClick={primary.onClick} className={button}>
              {primary.label}
            </button>
          )}
          {secondary.length > 0 ? (
            <ul className="mt-2 flex flex-wrap justify-center gap-x-5">
              {secondary.map((a) => (
                <li key={a.href}>
                  <Link
                    href={a.href}
                    className="inline-flex min-h-[44px] items-center rounded text-sm font-semibold text-play hover:underline"
                  >
                    {a.label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </Pane>
      </main>
    </div>
  );
}
