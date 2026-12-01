"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { clsx } from "@/components/clsx";
import type { PriceLevel } from "@/lib/markets/trading/view";

export interface ChartPoint {
  /** position on the time axis (a game day, or a running index) */
  x: number;
  value: number;
  /** what the scrub readout calls this point: "Year 2 · Mar 14" */
  label: string;
  /** the day's (or merged days') prices, for candles and their readout */
  bar?: { o: number; h: number; l: number; c: number };
}

export interface ChartMarker {
  x: number;
  kind: "buy" | "sell";
  label: string;
}

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Round numbers spanning [lo, hi], about `count` of them. */
export function niceTicks(lo: number, hi: number, count = 3): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Number(t.toFixed(10)));
  return out;
}

const SIZE = {
  md: { char: 6.3, text: "text-[11px]", top: 12, bottom: 24, line: 2, tag: 18, dot: 4 },
  // projector type: about 22px, a heavier line
  lg: { char: 12.4, text: "text-[22px]", top: 20, bottom: 44, line: 5, tag: 34, dot: 8 },
} as const;

/**
 * The desk's price chart: an inline SVG (no chart library), so it draws on the
 * first frame and scrubs smoothly on a phone.
 *
 * - A line, or candles where the points carry a `bar`. Green when the series
 *   ends at or above `baseline` (or its first value), red below; the figure
 *   beside the chart says the same with a sign.
 * - Drag or hover to scrub: a crosshair with the date and the price tagged on
 *   their axes. `onScrub` gets the point (null when it lifts) so the screen's
 *   headline can follow. Focusable: the arrow keys scrub too.
 * - `levels` are prices that matter (average cost, open limits and stops).
 * - `ahead` names the period still to be played ("Q4"). It is drawn as empty
 *   hatched space after the last close, and the levels run on into it, because
 *   that is where a resting order can fill.
 * - With no `height` the chart fills its container, which must have one.
 * - `animate` draws the line left to right (the period replay); the global
 *   reduced-motion reset makes it appear at once.
 */
export function PriceChart({
  points,
  height,
  format,
  tagFormat = format,
  baseline,
  levels,
  ticks,
  ahead,
  kind = "line",
  markers,
  onScrub,
  animate = false,
  ariaLabel,
  className,
  size = "md",
}: {
  points: ChartPoint[];
  height?: number;
  /** y-axis labels */
  format: (v: number) => string;
  /** the last-price and crosshair tags, when they need more places than the axis */
  tagFormat?: (v: number) => string;
  /** a dotted reference line: the previous close, the starting cash */
  baseline?: number | null;
  levels?: PriceLevel[];
  /** time-axis marks; without them the first and last dates are shown */
  ticks?: { x: number; text: string }[];
  ahead?: string | null;
  kind?: "line" | "candles";
  markers?: ChartMarker[];
  onScrub?: (p: ChartPoint | null) => void;
  animate?: boolean;
  ariaLabel: string;
  className?: string;
  size?: "md" | "lg";
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [idx, setIdx] = useState<number | null>(null);
  const gradient = `chart${useId().replace(/:/g, "")}`;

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

  const s = SIZE[size];
  const width = box.w;
  const full = height ?? box.h;
  const plotH = Math.max(0, full - s.top - s.bottom);

  const geo = useMemo(() => {
    if (points.length === 0 || width <= 0 || plotH <= 0) return null;
    const candles = kind === "candles" && points.every((p) => p.bar);

    // ---- the price axis
    const values = candles ? points.flatMap((p) => [p.bar!.h, p.bar!.l]) : points.map((p) => p.value);
    if (baseline != null) values.push(baseline);
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    // a level far from the prices on screen would flatten them, so it stays off
    const reach = (hi - lo || Math.abs(hi) * 0.02 || 1) * 0.5;
    const near = (levels ?? []).filter((l) => l.price >= lo - reach && l.price <= hi + reach);
    for (const l of near) {
      lo = Math.min(lo, l.price);
      hi = Math.max(hi, l.price);
    }
    if (hi === lo) {
      const flat = Math.abs(hi) * 0.02 || 1;
      lo -= flat;
      hi += flat;
    }
    const pad = (hi - lo) * 0.08;
    const yTicks = niceTicks(lo, hi, Math.max(3, Math.min(6, Math.floor(plotH / (size === "lg" ? 110 : 60)))));
    lo -= pad;
    hi += pad;
    const y = (v: number) => s.top + (1 - (v - lo) / (hi - lo)) * plotH;

    const last = points[points.length - 1];
    const longest = Math.max(...[...yTicks.map(format), ...points.map((p) => tagFormat(p.value))].map((t) => t.length));
    const axisW = Math.ceil(longest * s.char + s.char * 2.2);
    const plotW = Math.max(0, width - axisW);

    // ---- the time axis, with the period to come after it
    const aheadW = ahead ? Math.round(Math.min(size === "lg" ? 200 : 110, Math.max(38, plotW * 0.11))) : 0;
    const seriesW = Math.max(0, plotW - aheadW);
    const barW = candles ? Math.min(14, Math.max(1, (seriesW / points.length) * 0.64)) : 0;
    const inset = candles ? barW / 2 + 1 : 0;
    const x0 = points[0].x;
    const x1 = last.x;
    const x = (v: number) =>
      x1 === x0 ? seriesW / 2 : inset + ((v - x0) / (x1 - x0)) * Math.max(0, seriesW - inset * 2);
    // Candles sit one slot apart: merged ones would otherwise leave weekend gaps.
    const xs = points.map((p, i) =>
      candles && points.length > 1 ? inset + (i / (points.length - 1)) * (seriesW - inset * 2) : x(p.x),
    );
    const ys = points.map((p) => y(p.value));
    const line = xs.map((px, i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)} ${ys[i].toFixed(1)}`).join(" ");
    const area = `${line} L${xs[xs.length - 1].toFixed(1)} ${s.top + plotH} L${xs[0].toFixed(1)} ${s.top + plotH} Z`;

    // Two paths a direction (wicks, bodies) instead of an element per candle.
    const body = { up: "", down: "" };
    const wick = { up: "", down: "" };
    if (candles) {
      points.forEach((p, i) => {
        const b = p.bar!;
        const dir = b.c >= b.o ? "up" : "down";
        const top = y(Math.max(b.o, b.c));
        const h = Math.max(1, y(Math.min(b.o, b.c)) - top);
        wick[dir] += `M${xs[i].toFixed(1)} ${y(b.h).toFixed(1)}V${y(b.l).toFixed(1)}`;
        body[dir] += `M${(xs[i] - barW / 2).toFixed(1)} ${top.toFixed(1)}h${barW.toFixed(1)}v${h.toFixed(1)}h${(-barW).toFixed(1)}Z`;
      });
    }

    // ---- time labels that fit, left to right
    // a short label ("Q3") needs less room than a date
    const gap = (Math.max(0, ...(ticks ?? []).map((t) => t.text.length)) + 2) * s.char;
    let prev = -Infinity;
    const xTicks = (ticks ?? [])
      .filter((t) => t.x >= x0 && t.x <= x1)
      .map((t) => {
        // the nearest point's slot, so a label sits under its own candle
        let best = 0;
        for (let i = 1; i < points.length; i++) {
          if (Math.abs(points[i].x - t.x) < Math.abs(points[best].x - t.x)) best = i;
        }
        // the first one can start at the edge rather than be cut off by it
        return { text: t.text, at: Math.max(xs[best], (t.text.length * s.char) / 2 + 3) };
      })
      .filter((t) => {
        const half = (t.text.length * s.char) / 2;
        if (t.at + half > seriesW || t.at - prev < gap) return false;
        prev = t.at;
        return true;
      });

    // ---- level labels, nudged apart where they would overlap
    let floor = -Infinity;
    const labels = [...near]
      .map((l) => ({ ...l, at: y(l.price), labelAt: 0 }))
      .sort((a, b) => a.at - b.at)
      .map((l) => {
        floor = Math.max(l.at, floor + s.tag + 2);
        return { ...l, labelAt: floor };
      });

    return { candles, xs, ys, y, line, area, body, wick, barW, yTicks, xTicks, labels, plotW, seriesW, aheadW, axisW };
  }, [points, baseline, levels, ticks, ahead, kind, width, plotH, size, s, format, tagFormat]);

  const lastPoint = points[points.length - 1];
  const ref = baseline ?? points[0]?.value ?? 0;
  const up = (lastPoint?.value ?? 0) >= ref;

  // The scrub index must stay inside a changing series.
  const shown = idx != null && idx < points.length ? idx : null;
  const scrubCb = useRef(onScrub);
  scrubCb.current = onScrub;
  useEffect(() => {
    scrubCb.current?.(shown == null ? null : points[shown]);
  }, [shown, points]);

  function nearest(clientX: number): number | null {
    if (!geo || !wrap.current) return null;
    const px = clientX - wrap.current.getBoundingClientRect().left;
    let lo = 0;
    let hi = geo.xs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (geo.xs[mid] < px) lo = mid;
      else hi = mid;
    }
    return Math.abs(geo.xs[lo] - px) <= Math.abs(geo.xs[hi] - px) ? lo : hi;
  }

  function onMove(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" || e.buttons > 0 || e.type === "pointerdown") setIdx(nearest(e.clientX));
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (points.length === 0) return;
    const end = points.length - 1;
    const step = Math.max(1, Math.round(points.length / 40));
    const cur = shown ?? end;
    let next: number | null = cur;
    if (e.key === "ArrowLeft") next = Math.max(0, cur - step);
    else if (e.key === "ArrowRight") next = Math.min(end, cur + step);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = end;
    else if (e.key === "Escape" && shown != null) {
      // clears the crosshair first; the next Escape reaches the screen
      e.stopPropagation();
      next = null;
    } else return;
    e.preventDefault();
    setIdx(next);
  }

  const markerAt = (x: number) => {
    if (!geo) return null;
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i].x - x) < Math.abs(points[best].x - x)) best = i;
    }
    return { cx: geo.xs[best], cy: geo.ys[best] };
  };

  const textCls = clsx("num", s.text);
  const bottomText = full - (size === "lg" ? 10 : 7);
  const lastY = geo ? geo.ys[geo.ys.length - 1] : 0;

  /** A filled price tag on the right axis. */
  const axisTag = (value: number, at: number, fill: string, text: string) =>
    geo ? (
      <g>
        <rect
          x={geo.plotW + 2}
          y={at - s.tag / 2}
          width={Math.max(0, geo.axisW - 2)}
          height={s.tag}
          rx={3}
          className={fill}
        />
        <text
          x={geo.plotW + 2 + (geo.axisW - 2) / 2}
          y={at}
          textAnchor="middle"
          dominantBaseline="central"
          className={clsx(textCls, "font-semibold", text)}
        >
          {tagFormat(value)}
        </text>
      </g>
    ) : null;

  return (
    <div
      ref={wrap}
      role="group"
      aria-label={ariaLabel}
      tabIndex={points.length > 1 ? 0 : -1}
      onKeyDown={onKey}
      onPointerDown={onMove}
      onPointerMove={onMove}
      onPointerUp={(e) => e.pointerType !== "mouse" && setIdx(null)}
      onPointerLeave={() => setIdx(null)}
      onPointerCancel={() => setIdx(null)}
      onBlur={() => setIdx(null)}
      className={clsx(
        "focus-inset relative w-full cursor-crosshair select-none overflow-hidden rounded-md touch-pan-y",
        height == null && "h-full min-h-0",
        className,
      )}
      style={height == null ? undefined : { height }}
    >
      {geo && geo.aheadW > 0 ? (
        <div
          aria-hidden="true"
          className="chart-ahead absolute border-l-hair border-dashed border-line-strong"
          style={{ left: geo.seriesW, width: geo.aheadW, top: s.top, height: plotH }}
        />
      ) : null}
      {geo ? (
        <svg width={width} height={full} aria-hidden="true" className="absolute inset-0 block">
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1" className={up ? "text-gain" : "text-loss"}>
              <stop offset="0%" stopColor="currentColor" stopOpacity={0.16} />
              <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
            </linearGradient>
          </defs>

          {geo.yTicks.map((t) => (
            <g key={t}>
              <line x1={0} x2={geo.plotW} y1={geo.y(t)} y2={geo.y(t)} className="stroke-line" strokeWidth={1} />
              {/* a tick under the last-price tag would be unreadable */}
              {Math.abs(geo.y(t) - lastY) > s.tag ? (
                <text
                  x={geo.plotW + geo.axisW - 6}
                  y={geo.y(t)}
                  textAnchor="end"
                  dominantBaseline="central"
                  className={clsx(textCls, "fill-ink-subtle")}
                >
                  {format(t)}
                </text>
              ) : null}
            </g>
          ))}

          {baseline != null ? (
            <line
              x1={0}
              x2={geo.seriesW}
              y1={geo.y(baseline)}
              y2={geo.y(baseline)}
              className="stroke-ink-subtle"
              strokeDasharray={size === "lg" ? "2 10" : "1 5"}
              strokeLinecap="round"
              strokeWidth={size === "lg" ? 3 : 1.5}
            />
          ) : null}

          {geo.candles ? (
            (["up", "down"] as const).map((dir) => (
              <g key={dir} className={dir === "up" ? "fill-gain stroke-gain" : "fill-loss stroke-loss"}>
                <path d={geo.wick[dir]} fill="none" strokeWidth={1} />
                <path d={geo.body[dir]} stroke="none" />
              </g>
            ))
          ) : (
            <>
              <path d={geo.area} fill={`url(#${gradient})`} className={animate ? "animate-fade-in" : undefined} />
              <path
                d={geo.line}
                fill="none"
                className={clsx(up ? "stroke-gain" : "stroke-loss", animate && "animate-draw")}
                strokeWidth={s.line}
                strokeLinejoin="round"
                strokeLinecap="round"
                {...(animate ? { pathLength: 1, strokeDasharray: 1 } : {})}
              />
              <circle
                cx={geo.xs[geo.xs.length - 1]}
                cy={lastY}
                r={s.dot}
                className={clsx("stroke-surface", up ? "fill-gain" : "fill-loss", animate && "animate-fade-in")}
                strokeWidth={2}
              />
            </>
          )}

          {geo.labels.map((l, i) => {
            const stroke = l.kind === "buy" ? "stroke-gain" : l.kind === "sell" ? "stroke-loss" : "stroke-ink-muted";
            const text = `${l.text} ${tagFormat(l.price)}`;
            return (
              <g key={`${l.text}-${l.price}-${i}`}>
                <line
                  x1={0}
                  x2={geo.seriesW}
                  y1={l.at}
                  y2={l.at}
                  className={stroke}
                  strokeOpacity={0.6}
                  strokeDasharray="5 4"
                  strokeWidth={1}
                />
                {/* solid where it can still happen */}
                <line
                  x1={geo.seriesW}
                  x2={geo.plotW}
                  y1={l.at}
                  y2={l.at}
                  className={stroke}
                  strokeWidth={l.kind === "cost" ? 1 : 2}
                  strokeDasharray={l.kind === "cost" ? "5 4" : undefined}
                />
                <rect
                  x={4}
                  y={l.labelAt - s.tag / 2}
                  width={text.length * s.char + 12}
                  height={s.tag}
                  rx={3}
                  className="fill-surface stroke-line"
                  strokeWidth={1}
                />
                <text
                  x={10}
                  y={l.labelAt}
                  dominantBaseline="central"
                  className={clsx(textCls, "fill-ink font-medium")}
                >
                  {text}
                </text>
              </g>
            );
          })}

          {(markers ?? []).map((m, i) => {
            const at = markerAt(m.x);
            if (!at) return null;
            return (
              <g key={`${m.x}-${i}`} transform={`translate(${at.cx} ${at.cy})`}>
                <title>{m.label}</title>
                <circle
                  r={8}
                  className={clsx("stroke-surface", m.kind === "buy" ? "fill-gain" : "fill-loss")}
                  strokeWidth={2}
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="fill-on-fill text-[9px] font-bold"
                >
                  {m.kind === "buy" ? "B" : "S"}
                </text>
              </g>
            );
          })}

          {/* ---- time axis */}
          {ticks ? (
            geo.xTicks.map((t) => (
              <text
                key={`${t.text}-${t.at}`}
                x={t.at}
                y={bottomText}
                textAnchor="middle"
                className={clsx(textCls, "fill-ink-subtle")}
              >
                {t.text}
              </text>
            ))
          ) : (
            <>
              {/* The first date gives way when both would not fit side by side. */}
              {points.length > 1 &&
              (points[0].label.length + lastPoint.label.length) * s.char + 24 <= geo.seriesW ? (
                <text x={0} y={bottomText} className={clsx(textCls, "fill-ink-subtle")}>
                  {points[0].label}
                </text>
              ) : null}
              <text x={geo.seriesW} y={bottomText} textAnchor="end" className={clsx(textCls, "fill-ink-subtle")}>
                {lastPoint.label}
              </text>
            </>
          )}
          {ahead ? (
            <text
              x={geo.seriesW + geo.aheadW / 2}
              y={bottomText}
              textAnchor="middle"
              className={clsx(textCls, "fill-ink font-semibold")}
            >
              {ahead}
            </text>
          ) : null}

          {lastPoint
            ? axisTag(lastPoint.value, lastY, up ? "fill-gain" : "fill-loss", "fill-on-fill")
            : null}

          {shown != null ? (
            <g>
              <line
                x1={geo.xs[shown]}
                x2={geo.xs[shown]}
                y1={s.top}
                y2={s.top + plotH}
                className="stroke-ink-subtle"
                strokeWidth={1}
              />
              <line
                x1={0}
                x2={geo.plotW}
                y1={geo.ys[shown]}
                y2={geo.ys[shown]}
                className="stroke-ink-subtle"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <circle
                cx={geo.xs[shown]}
                cy={geo.ys[shown]}
                r={s.dot + 1}
                className="fill-ink stroke-surface"
                strokeWidth={2}
              />
              {axisTag(points[shown].value, geo.ys[shown], "fill-ink", "fill-paper-inverse")}
              {(() => {
                const w = points[shown].label.length * s.char + 14;
                const cx = Math.min(Math.max(geo.xs[shown], w / 2), Math.max(w / 2, geo.plotW - w / 2));
                return (
                  <g>
                    <rect
                      x={cx - w / 2}
                      y={full - s.tag - 1}
                      width={w}
                      height={s.tag}
                      rx={3}
                      className="fill-ink"
                    />
                    <text
                      x={cx}
                      y={full - s.tag / 2 - 1}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className={clsx(textCls, "fill-paper-inverse font-medium")}
                    >
                      {points[shown].label}
                    </text>
                  </g>
                );
              })()}
            </g>
          ) : null}
        </svg>
      ) : null}
    </div>
  );
}
