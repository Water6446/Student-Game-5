"use client";

import { clsx } from "@/components/clsx";
import { periodPlural, periodSpan, periodNoun, roundLabel } from "@/lib/markets/clock";
import type { TradingConfig } from "@/lib/markets/trading/config";
import type { TradingPhase } from "@/lib/markets/trading/phase";

/** Past this many rounds a mark each is too thin, so the track becomes one bar. */
const MAX_MARKS = 40;

/**
 * Where the game is: "Quarter 3 of 8", the months that covers, and a mark for
 * every round (played, under way, still to come).
 */
export function RoundMeter({
  cfg,
  round,
  phase,
  size = "md",
  className,
}: {
  cfg: TradingConfig;
  round: number;
  phase: TradingPhase;
  /** "lg": projector type */
  size?: "md" | "lg";
  className?: string;
}) {
  const lg = size === "lg";
  const total = cfg.num_rounds;
  const played = phase === "revealed" || phase === "finished" ? round : Math.max(0, round - 1);
  const span = phase === "lobby" ? null : periodSpan(cfg.period, round);
  const title =
    phase === "lobby"
      ? `${total} ${total === 1 ? periodNoun(cfg.period).toLowerCase() : periodPlural(cfg.period)}`
      : roundLabel(cfg.period, round, total);
  return (
    <div className={clsx("min-w-0", className)}>
      <div className={clsx("flex items-baseline whitespace-nowrap", lg ? "gap-x-4 max-lg:flex-wrap" : "gap-2")}>
        <span className={clsx("num font-semibold text-ink", lg ? "text-3xl" : "text-[13px] leading-4")}>{title}</span>
        {span ? (
          <span className={clsx("num text-ink-muted", lg ? "text-2xl" : "hidden text-xs leading-4 md:inline")}>
            {span}
          </span>
        ) : null}
      </div>
      <div aria-hidden="true" className={clsx("flex", lg ? "mt-3 h-2 gap-1" : "mt-1.5 h-1 gap-0.5")}>
        {total <= MAX_MARKS ? (
          Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={clsx(
                "h-full min-w-0 flex-1 rounded-full transition-colors duration-500",
                i < played ? "bg-ink" : i === round - 1 ? "bg-play" : "bg-line",
              )}
            />
          ))
        ) : (
          <span className="h-full flex-1 overflow-hidden rounded-full bg-line">
            <span
              className="block h-full rounded-full bg-ink transition-[width] duration-500"
              style={{ width: `${(played / total) * 100}%` }}
            />
          </span>
        )}
      </div>
    </div>
  );
}
