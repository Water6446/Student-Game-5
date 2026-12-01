"use client";

import { clsx } from "@/components/clsx";

/**
 * A thin line over a dotted line at where it began, green when it ended higher
 * and red when lower. `plain` keeps it grey, for a line that covers something
 * other than the figure beside it. Its name says which way it went, for screen
 * readers (`label` says over what).
 */
export function Sparkline({
  values,
  label,
  plain = false,
  className,
}: {
  values: number[];
  label: string;
  plain?: boolean;
  className?: string;
}) {
  if (values.length < 2) return <span className={clsx("block h-7 w-16 shrink-0", className)} aria-hidden="true" />;
  const w = 64;
  const h = 28;
  const pad = 2;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const y = (v: number) => pad + (h - 2 * pad) * (1 - (v - lo) / span);
  const line = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${label}: ${up ? "ended higher" : "ended lower"}`}
      className={clsx("block h-7 w-16 shrink-0", plain ? "text-ink-subtle" : up ? "text-gain" : "text-loss", className)}
    >
      <line
        x1={0}
        x2={w}
        y1={y(values[0])}
        y2={y(values[0])}
        className="stroke-ink-subtle"
        strokeOpacity={0.6}
        strokeWidth={1}
        strokeDasharray="1 3"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
