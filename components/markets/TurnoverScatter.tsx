"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { clsx } from "@/components/clsx";
import { niceTicks } from "@/components/markets/PriceChart";
import { returnText } from "@/lib/markets/format";
import type { ClassPoint } from "@/lib/markets/trading/reveal";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const turnoverTick = (t: number) => `${Number(t.toFixed(2))}×`;

/** How close the pointer has to be to a dot to name it, in pixels. */
const REACH = 24;

/**
 * The class on one chart: annual turnover across, total return up, one dot
 * per student, and a dashed line at the return of buying and holding the index
 * fund. On a student's own screen their dot is the blue one, labelled "You",
 * and everyone else is grey. Inline SVG like PriceChart. Pointing at a dot
 * names it only when `showNames` (the host's screen); students and the
 * projector never see who is who. With no `height` it fills its container.
 */
export function TurnoverScatter({
  points,
  indexReturn,
  ariaLabel,
  height,
  size = "md",
  showNames = false,
  className,
}: {
  points: ClassPoint[];
  indexReturn: number | null;
  ariaLabel: string;
  height?: number;
  /** "lg": projector type */
  size?: "md" | "lg";
  showNames?: boolean;
  className?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [over, setOver] = useState<number | null>(null);
  useIsoLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () =>
      setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const big = size === "lg";
  const width = box.w;
  const full = height ?? box.h;
  const AXIS = big ? 104 : 54;
  const TOP = big ? 24 : 12;
  const BOTTOM = big ? 44 : 26;
  const LEFT = big ? 18 : 10;
  const tickText = clsx("num fill-ink-subtle", big ? "text-[22px]" : "text-[11px]");
  const r = big ? 12 : 5.5;
  const rMe = big ? 16 : 8;
  const plotW = Math.max(0, width - AXIS - LEFT);
  const plotH = Math.max(0, full - TOP - BOTTOM);

  const geo = useMemo(() => {
    if (plotW <= 0 || plotH <= 0 || points.length === 0) return null;
    const xMax = Math.max(...points.map((p) => p.turnover), 0) || 1;
    const ys = points.map((p) => p.ret);
    if (indexReturn != null) ys.push(indexReturn);
    ys.push(0);
    let lo = Math.min(...ys);
    let hi = Math.max(...ys);
    if (hi - lo < 0.02) {
      lo -= 0.01;
      hi += 0.01;
    }
    const pad = (hi - lo) * 0.1;
    const yLo = lo - pad;
    const yHi = hi + pad;
    const xHi = xMax * 1.06;
    const x = (v: number) => LEFT + (v / xHi) * plotW;
    const y = (v: number) => TOP + (1 - (v - yLo) / (yHi - yLo)) * plotH;
    return { x, y, xTicks: niceTicks(0, xMax, 4), yTicks: niceTicks(lo, hi, 4) };
  }, [points, indexReturn, plotW, plotH, LEFT, TOP]);

  // the viewer's dot last, so it sits on top
  const ordered = useMemo(() => [...points].sort((a, b) => Number(a.me) - Number(b.me)), [points]);
  const hasMe = points.some((p) => p.me);

  function onMove(e: PointerEvent<HTMLDivElement>) {
    if (!geo || !wrap.current) return;
    const box = wrap.current.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    let best: number | null = null;
    let dist = REACH;
    ordered.forEach((p, i) => {
      const d = Math.hypot(geo.x(p.turnover) - px, geo.y(p.ret) - py);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    setOver(best);
  }

  const named = showNames && over != null ? ordered[over] : null;
  // the line's label goes to whichever side of it has room
  const indexY = geo && indexReturn != null ? geo.y(indexReturn) : 0;
  const labelBelow = indexY < TOP + (big ? 34 : 18);

  return (
    <div className={clsx(height == null && "flex h-full min-h-0 flex-col", className)}>
      <div
        ref={wrap}
        role="img"
        aria-label={ariaLabel}
        onPointerMove={showNames ? onMove : undefined}
        onPointerDown={showNames ? onMove : undefined}
        onPointerLeave={showNames ? () => setOver(null) : undefined}
        className={clsx("relative w-full", height == null && "min-h-0 flex-1 overflow-hidden")}
        style={height == null ? undefined : { height }}
      >
        {geo ? (
          <svg
            width={width}
            height={full}
            aria-hidden="true"
            className={clsx("block overflow-visible", height == null && "absolute inset-0")}
          >
            {geo.yTicks.map((t) => {
              const zero = Math.abs(t) < 1e-9;
              return (
                <g key={`y${t}`}>
                  <line
                    x1={LEFT}
                    x2={LEFT + plotW}
                    y1={geo.y(t)}
                    y2={geo.y(t)}
                    className={zero ? "stroke-line-strong" : "stroke-line"}
                    strokeWidth={1}
                  />
                  <text x={width - 2} y={geo.y(t)} textAnchor="end" dominantBaseline="central" className={tickText}>
                    {returnText(t, 0)}
                  </text>
                </g>
              );
            })}
            {geo.xTicks.map((t) => (
              <text
                key={`x${t}`}
                x={geo.x(t)}
                y={full - (big ? 10 : 7)}
                textAnchor={t === 0 ? "start" : "middle"}
                className={tickText}
              >
                {turnoverTick(t)}
              </text>
            ))}
            {indexReturn != null ? (
              <line
                x1={LEFT}
                x2={LEFT + plotW}
                y1={indexY}
                y2={indexY}
                className="stroke-ink"
                strokeDasharray={big ? "10 7" : "6 4"}
                strokeWidth={big ? 3 : 2}
              />
            ) : null}
            {ordered.map((p, i) => (
              <circle
                key={p.id ?? `p${i}`}
                cx={geo.x(p.turnover)}
                cy={geo.y(p.ret)}
                r={p.me ? rMe : i === over ? r + 2 : r}
                className={clsx("stroke-surface", hasMe && !p.me ? "fill-ink-subtle" : "fill-play")}
                fillOpacity={p.me || i === over ? 1 : 0.7}
                strokeWidth={2}
              />
            ))}
            {/* Labels last, outlined in the surface so a dot behind one cannot hide it. */}
            <g
              className={clsx("fill-ink stroke-surface font-semibold", big ? "text-[22px]" : "text-[12px]")}
              strokeWidth={big ? 6 : 4}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {indexReturn != null ? (
                <text x={LEFT + 2} y={labelBelow ? indexY + (big ? 28 : 16) : indexY - (big ? 12 : 7)}>
                  Index fund
                </text>
              ) : null}
              {ordered
                .filter((p) => p.me)
                .map((p) => {
                  const at = geo.x(p.turnover);
                  const left = at > LEFT + plotW * 0.85;
                  return (
                    <text
                      key="you"
                      x={left ? at - rMe - 5 : at + rMe + 5}
                      y={geo.y(p.ret)}
                      textAnchor={left ? "end" : "start"}
                      dominantBaseline="central"
                    >
                      You
                    </text>
                  );
                })}
            </g>
          </svg>
        ) : null}
        {geo && named?.name ? (
          <div
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border-hair border-line bg-surface px-2.5 py-1.5 text-xs text-ink-muted shadow-[var(--desk-float)]"
            style={{
              left: Math.min(Math.max(geo.x(named.turnover), 80), Math.max(80, width - 80)),
              top: geo.y(named.ret),
              transform: `translate(-50%, ${geo.y(named.ret) < 70 ? "16px" : "calc(-100% - 12px)"})`,
            }}
          >
            <span className="block text-[13px] font-semibold text-ink">{named.name}</span>
            <span className="num">
              {returnText(named.ret, 1)} · traded over {turnoverTick(named.turnover)} a year
            </span>
          </div>
        ) : null}
      </div>
      <div
        className={clsx(
          "flex items-baseline justify-between gap-4 text-ink-muted",
          big ? "mt-1 text-[22px]" : "mt-1 text-xs",
        )}
      >
        <span>Across: times traded over, per year</span>
        <span>Up: total return</span>
      </div>
    </div>
  );
}
