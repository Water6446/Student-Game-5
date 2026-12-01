"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { clsx } from "@/components/clsx";
import type { TradingPhase } from "@/lib/markets/trading/phase";
import type { FrictionProfile } from "@/lib/game/types";
import { FRICTION_PROFILES } from "@/lib/research/friction";

export type PreviewView = "student" | "host" | "present" | "setup";

export const PREVIEW_VIEWS: PreviewView[] = [
  "setup",
  "student",
  "host",
  "present",
];
export const PREVIEW_PHASES: TradingPhase[] = [
  "lobby",
  "open",
  "closed",
  "revealed",
  "finished",
];

export interface PreviewStudentOptions {
  friction: FrictionProfile;
  research: boolean;
}

export const previewHref = (
  view: PreviewView,
  phase: TradingPhase,
  round: number,
  opts?: PreviewStudentOptions,
) =>
  `/markets/trade/preview?view=${view}&phase=${phase}&round=${round}` +
  (opts && view === "student"
    ? `${opts.friction !== "standard" ? `&friction=${opts.friction}` : ""}${opts.research ? "&research=1" : ""}`
    : "");

/**
 * DEV ONLY: the strip above the preview that switches screen and phase. It
 * publishes its height as --desk-top, which the full-height screens subtract.
 */
export function PreviewBar({
  view,
  phase,
  round,
  student,
}: {
  view: PreviewView;
  phase: TradingPhase;
  round: number;
  /** the student view's friction and research switches */
  student?: PreviewStudentOptions;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() =>
      root.style.setProperty("--desk-top", `${el.offsetHeight}px`),
    );
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--desk-top");
    };
  }, []);

  // the market and the timer carry over from link to link
  const params = useSearchParams();
  const keep = ["market", "timer"]
    .map((k) => (params.get(k) ? `&${k}=${params.get(k)}` : ""))
    .join("");

  const pill = (on: boolean) =>
    clsx(
      "rounded px-1.5 py-0.5 text-[11px] font-semibold",
      on ? "bg-ink text-paper-inverse" : "text-ink hover:bg-ink/10",
    );
  return (
    <div
      ref={bar}
      className="relative z-30 flex flex-wrap justify-center gap-x-4 gap-y-1 border-b-hair border-line bg-brand-soft px-2 py-1"
    >
      <div className="flex gap-1">
        {PREVIEW_VIEWS.map((v) => (
          <Link
            key={v}
            href={previewHref(v, phase, round) + keep}
            className={pill(v === view)}
          >
            {v}
          </Link>
        ))}
      </div>
      <div className="flex gap-1">
        {PREVIEW_PHASES.map((p) => (
          <Link
            key={p}
            href={previewHref(view, p, round, student) + keep}
            className={pill(p === phase)}
          >
            {p}
          </Link>
        ))}
      </div>
      {student ? (
        <div className="flex gap-1">
          {FRICTION_PROFILES.map((f) => (
            <Link
              key={f}
              href={
                previewHref(view, phase, round, {
                  ...student,
                  friction: f,
                }) + keep
              }
              className={pill(f === student.friction)}
            >
              {f}
            </Link>
          ))}
          <Link
            href={
              previewHref(view, phase, round, {
                ...student,
                research: !student.research,
              }) + keep
            }
            className={pill(student.research)}
          >
            research
          </Link>
        </div>
      ) : null}
    </div>
  );
}
