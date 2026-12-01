"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clsx } from "@/components/clsx";
import { TurnoverScatter } from "@/components/markets/TurnoverScatter";
import { Btn, Notice, Skel } from "@/components/markets/ui";
import type { TradingReveal } from "@/lib/markets/db";
import { classPoints, turnoverTakeaway } from "@/lib/markets/trading/reveal";

/**
 * The end-of-game reveal, loaded once: undefined while loading, null when it
 * failed (`retry` tries again). Shared by the student, host and projector
 * finished screens.
 */
export function useReveal(load: () => Promise<TradingReveal | null>) {
  const [reveal, setReveal] = useState<TradingReveal | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    let active = true;
    setReveal(undefined);
    loader.current().then(
      (r) => active && setReveal(r),
      () => active && setReveal(null),
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { reveal, retry };
}

/** The reveal's failure state: one line and a retry. */
export function RevealError({ onRetry, what = "The reveal" }: { onRetry: () => void; what?: string }) {
  return (
    <Notice tone="error">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span>{what} could not be loaded.</span>
        <Btn variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Btn>
      </div>
    </Notice>
  );
}

export function RevealSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skel key={i} className="h-5 w-full" />
      ))}
    </div>
  );
}

/**
 * The class's turnover against return, with the Barber & Odean verdict under
 * it. Students see anonymous dots with their own marked; the host's control
 * screen names a dot on hover; the projector uses `size="lg"`. With no
 * `height` the chart takes the room its container has left.
 */
export function ClassTurnover({
  reveal,
  showNames = false,
  size = "md",
  height,
}: {
  reveal: TradingReveal;
  showNames?: boolean;
  size?: "md" | "lg";
  height?: number;
}) {
  const points = classPoints(reveal.class);
  const takeaway = turnoverTakeaway(points, reveal.index_return);
  const big = size === "lg";
  return (
    <div className={clsx(height == null && "flex h-full min-h-0 flex-col")}>
      <TurnoverScatter
        points={points}
        indexReturn={reveal.index_return}
        size={size}
        height={height}
        showNames={showNames}
        ariaLabel={`Each student's turnover a year against their total return, ${points.length} students. ${takeaway.verdict}`}
        className={height == null ? "min-h-0 flex-1" : undefined}
      />
      <p className={clsx("font-semibold text-ink", big ? "mt-4 text-4xl leading-tight tracking-tight" : "mt-3 text-base")}>
        {takeaway.verdict}
      </p>
      {takeaway.detail ? (
        <p className={clsx("num text-ink-muted", big ? "mt-2 text-2xl" : "mt-1 text-[13px]")}>{takeaway.detail}</p>
      ) : null}
    </div>
  );
}
