"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "@/components/clsx";
import { Candlestick, ChartLine } from "@/components/icons";
import { PriceChart, type ChartMarker, type ChartPoint } from "@/components/markets/PriceChart";
import { Btn, Change, Notice, Options, Skel, Tag } from "@/components/markets/ui";
import { formatGameDate, periodNoun, timeTicks, type GameLabel } from "@/lib/markets/clock";
import type { DailyBar } from "@/lib/markets/db";
import { axisMoney, priceText, returnText, SIDE_TEXT, sharesText } from "@/lib/markets/format";
import type { ScreenLayout } from "@/lib/markets/trading/context";
import {
  candleBars,
  downsample,
  hasCandles,
  PRICE_RANGE_TEXT,
  priceLevels,
  priceRanges,
  slicePriceRange,
  type PriceRange,
} from "@/lib/markets/trading/view";
import type { TradingActions, TradingModel } from "./model";
import { aheadCode } from "./shared";

const MAX_POINTS = 360;
/** More candles than this are too thin to read, so longer ranges merge days. */
const MAX_CANDLES: Record<ScreenLayout, number> = { desk: 120, phone: 48 };

const SPAN_TEXT: Record<Exclude<PriceRange, "all">, string> = {
  "1m": "past month",
  "3m": "past 3 months",
  "1y": "past year",
  "5y": "past 5 years",
};

type ChartKind = "line" | "candles";

const labelOf = (b: DailyBar): GameLabel => [b[0], b[1], b[2], b[3]];

/** An instrument's price history, reloaded when a period is revealed. */
function usePriceHistory(slot: number, revealed: number, load: TradingActions["loadHistory"]) {
  const [loaded, setLoaded] = useState<{ slot: number; bars: DailyBar[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError(null);
    load(slot).then(
      (bars) => active && setLoaded({ slot, bars }),
      (e: Error) => active && setError(e.message),
    );
    return () => {
      active = false;
    };
  }, [load, slot, revealed, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // never one instrument's prices under another's name
  return { bars: loaded?.slot === slot ? loaded.bars : null, error, retry };
}

/**
 * One instrument's quote and chart: its price, its change over the range on
 * screen and over the last period, then the history as a line or candles with
 * this student's trades, average cost and open orders marked on it. Pointing
 * at the chart moves the headline to that day. On the desk it fills its pane.
 */
export function QuotePanel({
  slot,
  model,
  actions,
  layout,
}: {
  slot: number;
  model: TradingModel;
  actions: TradingActions;
  layout: ScreenLayout;
}) {
  const desk = layout === "desk";
  const listing = model.listings.find((l) => l.slot === slot) ?? null;
  const quote = listing?.quote ?? null;
  const position = model.positions.find((p) => p.slot === slot) ?? null;
  const noun = periodNoun(model.cfg.period).toLowerCase();
  const { bars, error, retry } = usePriceHistory(slot, model.periods.length, actions.loadHistory);

  const [range, setRange] = useState<PriceRange>("1y");
  const [pickedKind, setKind] = useState<ChartKind>("line");
  const [scrub, setScrub] = useState<ChartPoint | null>(null);

  const ranges = useMemo(() => priceRanges(bars ?? []), [bars]);
  const activeRange: PriceRange = ranges.includes(range) ? range : (ranges[ranges.length - 1] ?? "all");
  const candles = useMemo(() => hasCandles(bars ?? []), [bars]);
  const kind: ChartKind = candles ? pickedKind : "line";

  const shown = useMemo(() => slicePriceRange(bars ?? [], activeRange), [bars, activeRange]);
  const points = useMemo<ChartPoint[]>(() => {
    const rows = kind === "candles" ? candleBars(shown, MAX_CANDLES[layout]) : downsample(shown, MAX_POINTS);
    return rows.map((b) => ({
      x: b[0],
      value: b[7],
      label: formatGameDate(labelOf(b)),
      bar: { o: b[4], h: b[5], l: b[6], c: b[7] },
    }));
  }, [shown, kind, layout]);
  const ticks = useMemo(() => timeTicks(shown.map(labelOf), desk ? 8 : 4), [shown, desk]);
  const axis = useMemo(() => {
    const values = points.map((p) => p.value);
    return axisMoney(Math.min(...values), Math.max(...values));
  }, [points]);
  const markers = useMemo<ChartMarker[]>(() => {
    if (shown.length === 0) return [];
    const from = shown[0][0];
    return model.fills
      .filter((f) => f.slot === slot && f.game_day >= from)
      .map((f) => ({
        x: f.game_day,
        kind: f.side === "buy" || f.side === "buy_to_cover" ? "buy" : "sell",
        label: `${SIDE_TEXT[f.side]} ${sharesText(Number(f.quantity))} @ ${priceText(Number(f.price))}`,
      }));
  }, [model.fills, slot, shown]);
  const levels = useMemo(() => priceLevels(position, model.orders, slot), [position, model.orders, slot]);

  const scrubbing = useRef(false);
  useEffect(() => {
    if (scrub && !scrubbing.current) {
      scrubbing.current = true;
      actions.log("chart_scrub", { slot, range: activeRange });
    }
    if (!scrub) scrubbing.current = false;
  }, [scrub, actions, slot, activeRange]);

  if (!listing) return null;

  // the change over what the chart shows, from the close its line starts at
  const base = shown[0]?.[7] ?? null;
  const end = shown[shown.length - 1]?.[7] ?? null;
  const at = scrub ? scrub.value : end;
  const move = base && at != null ? { money: at - base, pct: at / base - 1 } : null;
  const span = scrub
    ? scrub.label
    : activeRange === "all"
      ? `since ${shown[0] ? formatGameDate(labelOf(shown[0])) : "the start"}`
      : SPAN_TEXT[activeRange];
  // "over the past year" would only repeat the 1Y chart's own change
  const showBasis = quote?.change != null && !(model.changeBasis === "year" && activeRange === "1y");
  const bar = candles && (desk || kind === "candles") ? (scrub?.bar ?? points[points.length - 1]?.bar) : null;
  const merged = kind === "candles" ? Math.ceil(shown.length / MAX_CANDLES[layout]) : 1;

  return (
    <div className={clsx(desk && "flex h-full min-h-0 flex-col")}>
      <div className={clsx("px-4", desk ? "pt-3.5 xl:px-5" : "pt-4")}>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h1 className={clsx("min-w-0 text-ink", desk ? "truncate text-lg" : "text-2xl leading-tight")}>
            {listing.name}
          </h1>
          <span className="text-sm font-medium text-ink-muted">{listing.ticker}</span>
          <Tag>{listing.kind === "index_fund" ? "Index fund" : listing.sector}</Tag>
        </div>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className={clsx(desk && "flex flex-wrap items-end gap-x-4 gap-y-1")}>
            <div
              aria-live="polite"
              className="num text-[32px] font-semibold leading-tight tracking-tight text-ink"
            >
              {priceText(scrub ? scrub.value : (quote?.last ?? null))}
            </div>
            <div className={clsx("text-[13px] leading-5 text-ink-muted", desk ? "pb-0.5" : "mt-1")}>
              <p>
                <Change value={move?.money} money caret className="font-semibold" />{" "}
                <Change value={move?.pct} className="font-semibold" /> {span}
              </p>
              {showBasis && !scrub ? (
                <p>
                  <Change value={quote?.change} className="font-semibold" />{" "}
                  {model.changeBasis === "year" ? "past year" : `last ${noun}`}
                </p>
              ) : null}
            </div>
          </div>
          {bar ? (
            <dl className="num flex flex-wrap gap-x-3 gap-y-1 pb-0.5 text-xs text-ink">
              {(
                [
                  ["Open", bar.o],
                  ["High", bar.h],
                  ["Low", bar.l],
                  ["Close", bar.c],
                ] as const
              ).map(([name, v]) => (
                <div key={name} className="flex gap-1">
                  <dt className="text-ink-subtle">{name}</dt>
                  <dd className="font-medium">{priceText(v)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>

      <div className={clsx("px-4 pt-2", desk ? "min-h-0 flex-1 xl:px-5" : "h-60 sm:h-80")}>
        {error ? (
          <Notice tone="error" title="The price history did not load.">
            <p className="mb-2">{error}</p>
            <Btn variant="outline" size="sm" onClick={retry}>
              Try again
            </Btn>
          </Notice>
        ) : bars == null ? (
          <Skel className="h-full w-full" />
        ) : (
          <PriceChart
            points={points}
            kind={kind}
            format={axis}
            tagFormat={priceText}
            baseline={base}
            levels={levels}
            ticks={ticks}
            ahead={quote?.delisted ? null : aheadCode(model)}
            markers={markers}
            onScrub={setScrub}
            ariaLabel={`${listing.ticker} price, ${PRICE_RANGE_TEXT[activeRange]}: ${returnText(
              base && end != null ? end / base - 1 : null,
            )}. Use the arrow keys to read prices.`}
          />
        )}
      </div>

      <div
        className={clsx(
          "flex min-h-[44px] items-center justify-between gap-3 px-2",
          desk && "border-t-hair border-line xl:px-3",
        )}
      >
        {ranges.length > 1 ? (
          <Options
            label="Chart range"
            className={clsx(!desk && "flex-1 justify-between sm:justify-start")}
            value={activeRange}
            onChange={(r) => {
              setRange(r);
              actions.log("chart_range", { slot, range: r });
            }}
            options={ranges.map((r) => ({ value: r, label: PRICE_RANGE_TEXT[r] }))}
          />
        ) : (
          <span />
        )}
        {candles ? (
          <div className="flex items-center gap-2">
            {merged > 1 ? (
              <span className="hidden text-xs text-ink-subtle xl:inline">1 candle = {merged} trading days</span>
            ) : null}
            <Options<ChartKind>
              label="Chart type"
              value={kind}
              onChange={(k) => {
                setKind(k);
                actions.log("chart_type", { slot, type: k });
              }}
              options={[
                { value: "line", label: <ChartLine className="text-base" />, ariaLabel: "Line chart" },
                { value: "candles", label: <Candlestick className="text-base" />, ariaLabel: "Candle chart" },
              ]}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
