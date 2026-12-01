"use client";

import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { keepKeys } from "@/components/markets/keep-keys";
import { niceTicks } from "@/components/markets/PriceChart";
import { Btn, Change, Empty, PaneHead } from "@/components/markets/ui";
import { useSyncedPreference } from "@/components/use-synced-preference";
import type { TradingPeriod } from "@/lib/game/types";
import { periodCode, periodNoun } from "@/lib/markets/clock";
import { axisMoney, centsText } from "@/lib/markets/format";
import { medianLine, type ClassLine } from "@/lib/markets/trading/host";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const TOP = 12;
const BOTTOM = 26;
const CHAR = 6.3;

/**
 * The whole class's account values, round by round. A line per student would
 * need a colour per student, so everyone is a quiet grey line and one is
 * picked out: whoever is pointed at here or in the standings, or the leader.
 * The index fund (buy and hold) is the dashed line. The readout above gives
 * the figures at the round under the pointer; the arrow keys move it too
 * (left and right by round, up and down by place).
 *
 * It fills its container, which must have a height.
 */
export const ClassChart = memo(function ClassChart({
  lines,
  index,
  period,
  startingCash,
  active,
  onActive,
}: {
  lines: ClassLine[];
  /** the index fund's value after each round, without the starting cash */
  index: number[];
  period: TradingPeriod;
  startingCash: number;
  /** the student picked out, if any: shared with the standings table */
  active: string | null;
  onActive: (id: string | null) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [step, setStep] = useState<number | null>(null);
  const [byKeys, setByKeys] = useState(false);
  const [log, setLog] = useSyncedPreference("wealthChartLogScale", false);
  const noun = periodNoun(period);
  const steps = lines[0]?.values.length ?? 0;

  useIsoLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () =>
      setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [steps > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const benchmark = useMemo(() => (index.length > 0 ? [startingCash, ...index] : []), [index, startingCash]);
  const median = useMemo(() => medianLine(lines), [lines]);

  const geo = useMemo(() => {
    const plotH = box.h - TOP - BOTTOM;
    if (steps < 2 || box.w <= 0 || plotH <= 0) return null;
    // a log axis cannot show zero or below, so those sit on its floor
    const at = (v: number) => (log ? Math.log(Math.max(v, 1)) : v);
    const all = [...lines.flatMap((l) => l.values), ...benchmark].map((v) => (log ? Math.max(v, 1) : v));
    let lo = Math.min(...all);
    let hi = Math.max(...all);
    if (hi - lo < startingCash * 0.01) {
      lo -= startingCash * 0.005;
      hi += startingCash * 0.005;
    }
    const pad = (at(hi) - at(lo)) * 0.06;
    const bottom = at(lo) - pad;
    const top = at(hi) + pad;
    const y = (v: number) => TOP + (1 - (at(v) - bottom) / (top - bottom)) * plotH;
    const format = axisMoney(lo, hi);
    const ticks = niceTicks(lo, hi, Math.max(3, Math.min(6, Math.floor(plotH / 56))));
    const axisW = Math.ceil(Math.max(...ticks.map((t) => format(t).length)) * CHAR + 16);
    const plotW = Math.max(0, box.w - axisW);
    const inset = 6;
    const x = (k: number) => inset + (k / (steps - 1)) * Math.max(0, plotW - inset * 2);
    const draw = (values: number[]) =>
      values
        .slice(0, steps)
        .map((v, k) => `${k === 0 ? "M" : "L"}${x(k).toFixed(1)} ${y(v).toFixed(1)}`)
        .join("");
    const every = Math.max(1, Math.ceil((steps - 1) / Math.max(1, Math.floor(plotW / 64))));
    return {
      plotH,
      plotW,
      axisW,
      x,
      y,
      ticks,
      format,
      every,
      draw,
      // one path for the whole class: a hundred students cost one element
      crowd: lines.map((l) => draw(l.values)).join(""),
      index: benchmark.length > 1 ? draw(benchmark) : "",
    };
  }, [box, lines, benchmark, steps, log, startingCash]);

  const k = step != null && step < steps ? step : steps - 1;
  const leader = useMemo(() => {
    let best: ClassLine | null = null;
    for (const l of lines) if (!best || l.values[steps - 1] > best.values[steps - 1]) best = l;
    return best;
  }, [lines, steps]);
  const picked = lines.find((l) => l.id === active) ?? null;
  const shown = picked ?? leader;

  if (steps < 2) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <PaneHead title="Class account values" />
        <Empty className="flex-1">The chart starts after the first {noun.toLowerCase()} plays out.</Empty>
      </div>
    );
  }

  function onMove(e: PointerEvent<HTMLDivElement>) {
    if (!geo || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best = 0;
    for (let i = 1; i < steps; i++) if (Math.abs(geo.x(i) - px) < Math.abs(geo.x(best) - px)) best = i;
    let near: ClassLine | null = null;
    for (const l of lines) {
      if (!near || Math.abs(geo.y(l.values[best]) - py) < Math.abs(geo.y(near.values[best]) - py)) near = l;
    }
    setByKeys(false);
    setStep(best);
    onActive(near?.id ?? null);
  }

  function clear() {
    setStep(null);
    onActive(null);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape" && (step != null || active != null)) {
      e.stopPropagation();
      clear();
      return;
    }
    if (e.key === "ArrowLeft") setStep(Math.max(0, k - 1));
    else if (e.key === "ArrowRight") setStep(Math.min(steps - 1, k + 1));
    else if (e.key === "Home") setStep(0);
    else if (e.key === "End") setStep(steps - 1);
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const order = [...lines].sort((a, b) => b.values[k] - a.values[k]);
      const at = order.findIndex((l) => l.id === shown?.id);
      const to = Math.min(order.length - 1, Math.max(0, at + (e.key === "ArrowUp" ? -1 : 1)));
      onActive(order[to].id);
    } else {
      keepKeys(e);
      return;
    }
    e.preventDefault();
    setByKeys(true);
  }

  const stepName = k === 0 ? "Start" : `${noun} ${k}`;
  const figure = (v: number | undefined) =>
    v == null ? null : (
      <>
        <span className="num font-semibold text-ink">{centsText(v)}</span>{" "}
        <Change value={startingCash > 0 ? v / startingCash - 1 : null} className="font-medium" />
      </>
    );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHead
        title="Class account values"
        className="max-lg:py-2"
        info="Each grey line is a student. The blue one is whoever you point at here or in the standings, or the leader."
        action={
          <Btn
            variant={log ? "quiet" : "ghost"}
            size="sm"
            aria-pressed={log}
            className={log ? "!bg-play-soft !text-play" : undefined}
            onClick={() => setLog(!log)}
          >
            Log scale
          </Btn>
        }
      />
      <dl
        aria-live={byKeys ? "polite" : "off"}
        className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 pb-1 text-[13px]"
      >
        <div className="text-ink-muted">
          <dt className="sr-only">Round</dt>
          <dd className="num">{stepName}</dd>
        </div>
        {shown ? (
          <Key
            swatch={<span className="h-0.5 w-4 rounded-full bg-play" />}
            label={picked ? shown.name : `${shown.name} (leading)`}
          >
            {figure(shown.values[k])}
          </Key>
        ) : null}
        {benchmark.length > 1 ? (
          <Key
            swatch={<span className="w-4 border-t-2 border-dashed border-ink" />}
            label="Index fund"
          >
            {figure(benchmark[k])}
          </Key>
        ) : null}
        {/* a figure only: it has no line of its own */}
        <Key label="Class median">{figure(median[k])}</Key>
      </dl>
      <div className="min-h-0 flex-1 px-4 pb-2">
        <div
          ref={wrap}
          role="group"
          aria-label={`Account values after each ${noun.toLowerCase()}, ${lines.length} students. Use the arrow keys to read them.`}
          tabIndex={0}
          onKeyDown={onKey}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={clear}
          onPointerCancel={clear}
          onBlur={clear}
          className="focus-inset relative h-full min-h-0 w-full cursor-crosshair touch-pan-y select-none overflow-hidden rounded-md"
        >
          {geo ? (
            <svg width={box.w} height={box.h} aria-hidden="true" className="absolute inset-0 block">
              {geo.ticks.map((t) => (
                <g key={t}>
                  <line x1={0} x2={geo.plotW} y1={geo.y(t)} y2={geo.y(t)} className="stroke-line" strokeWidth={1} />
                  <text
                    x={box.w - 2}
                    y={geo.y(t)}
                    textAnchor="end"
                    dominantBaseline="central"
                    className="num fill-ink-subtle text-[11px]"
                  >
                    {geo.format(t)}
                  </text>
                </g>
              ))}
              {Array.from({ length: steps }, (_, i) => i)
                .filter((i) => i > 0 && i % geo.every === 0)
                .map((i) => {
                  const text = periodCode(period, i);
                  const half = (text.length * CHAR) / 2;
                  return (
                    <text
                      key={i}
                      x={Math.min(geo.x(i), geo.plotW - half)}
                      y={box.h - 8}
                      textAnchor="middle"
                      className="num fill-ink-subtle text-[11px]"
                    >
                      {text}
                    </text>
                  );
                })}

              <path
                d={geo.crowd}
                fill="none"
                className="stroke-line-strong"
                strokeOpacity={lines.length > 40 ? 0.35 : 0.6}
                strokeWidth={1.25}
                strokeLinejoin="round"
              />
              {geo.index ? (
                <path
                  d={geo.index}
                  fill="none"
                  className="stroke-ink"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  strokeLinejoin="round"
                />
              ) : null}
              {step != null ? (
                <line
                  x1={geo.x(k)}
                  x2={geo.x(k)}
                  y1={TOP}
                  y2={TOP + geo.plotH}
                  className="stroke-ink-subtle"
                  strokeWidth={1}
                />
              ) : null}
              {shown ? (
                <>
                  <path
                    d={geo.draw(shown.values)}
                    fill="none"
                    className="stroke-play"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  <circle
                    cx={geo.x(k)}
                    cy={geo.y(shown.values[k])}
                    r={4.5}
                    className="fill-play stroke-surface"
                    strokeWidth={2}
                  />
                </>
              ) : null}
            </svg>
          ) : null}
        </div>
      </div>
    </div>
  );
});

function Key({ swatch, label, children }: { swatch?: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <dt className="flex min-w-0 items-center gap-1.5 text-ink-muted">
        {swatch ? (
          <span aria-hidden="true" className="inline-flex shrink-0 items-center">
            {swatch}
          </span>
        ) : null}
        <span className="max-w-[14rem] truncate">{label}</span>
      </dt>
      <dd className="whitespace-nowrap">{children}</dd>
    </div>
  );
}
