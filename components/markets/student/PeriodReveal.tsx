"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { clsx } from "@/components/clsx";
import { Confetti } from "@/components/Confetti";
import { CountUp } from "@/components/ui";
import { PriceChart, type ChartPoint } from "@/components/markets/PriceChart";
import { forcedText } from "@/components/markets/rows";
import { trapTab } from "@/components/markets/trap-focus";
import { Btn, Change, Figure, PaneHead, Row } from "@/components/markets/ui";
import { ordinal } from "@/lib/game/format";
import { formatGameDate, formatGameMonth, periodNoun } from "@/lib/markets/clock";
import {
  axisMoney,
  centsText,
  LEDGER_TEXT,
  priceText,
  returnText,
  SIDE_TEXT,
  sharesText,
} from "@/lib/markets/format";
import { periodCashflows } from "@/lib/markets/trading/view";
import type { TradingActions, TradingModel } from "./model";

/**
 * The period played out: full screen on a phone, a wide statement over the
 * workspace on the desk. The account value rolls from where the period started
 * to where it ended while its daily line draws itself, beside the market's
 * return. Then every fill, the orders that did not fill, the cash that came
 * and went, and the headlines. One button goes back to the market.
 */
export function PeriodReveal({
  model,
  actions,
  celebrate,
  onDone,
}: {
  model: TradingModel;
  actions: TradingActions;
  celebrate: boolean;
  onDone: () => void;
}) {
  const round = model.round;
  const noun = periodNoun(model.cfg.period);
  const ar = model.accountRounds.find((r) => r.round_number === round);
  const period = model.periods.find((p) => p.round_number === round) ?? null;
  const fills = model.fills.filter((f) => f.round_number === round);
  const flows = periodCashflows(model.ledger, round);
  // this period's orders that did not fill (older ones are in the orders list)
  const endedNow = model.orders.filter(
    (o) => o.placed_round === round && (o.status === "rejected" || o.status === "expired"),
  );
  const tickers = new Map(model.listings.map((l) => [l.slot, l.ticker]));
  const me = model.standings?.find((r) => r.is_me) ?? null;
  const classSize = model.standings?.length ?? 0;

  const start = ar ? Number(ar.nlv_start) : model.account.nlv;
  const end = ar ? Number(ar.nlv_end) : model.account.nlv;
  const delta = end - start;
  const ret = start > 0 ? end / start - 1 : null;
  const points = useMemo<ChartPoint[]>(() => {
    const days = ar?.daily_nlv ?? [];
    const lastDay = model.asOf ? formatGameDate(model.asOf) : null;
    return [start, ...days.map(Number)].map((v, i) => ({
      x: i,
      value: v,
      label: i === 0 ? `${noun} start` : i === days.length && lastDay ? lastDay : `Trading day ${i}`,
    }));
  }, [ar, start, model.asOf, noun]);
  const axis = useMemo(() => {
    const values = points.map((p) => p.value);
    return axisMoney(Math.min(...values), Math.max(...values));
  }, [points]);

  const panel = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    actions.log("reveal_view", { round, nlv_end: end, fills: fills.length });
    btn.current?.focus({ preventScroll: true });
    // Nothing behind it scrolls.
    const el = document.documentElement;
    const prev = el.style.overflow;
    el.style.overflow = "hidden";
    return () => {
      el.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the celebrate_fills knob: confetti for a winning period with fills (logged, since it is a treatment)
  const confetti = celebrate && fills.length > 0 && delta > 0.005;
  useEffect(() => {
    if (confetti) actions.log("celebration_shown", { round, fills: fills.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center lg:p-6">
      <div aria-hidden="true" className="absolute inset-0 animate-fade-in bg-black/50" />
      {confetti ? <Confetti /> : null}
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reveal-title"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) onDone();
          else trapTab(e, panel.current);
        }}
        className="relative flex h-full w-full flex-col bg-surface lg:h-auto lg:max-h-full lg:max-w-5xl lg:animate-fade-in lg:rounded-2xl lg:shadow-[var(--desk-float)]"
      >
        <div className="flex min-h-[56px] shrink-0 flex-wrap items-center justify-between gap-x-4 border-b-hair border-line px-4 lg:px-6">
          <h1 id="reveal-title" className="text-lg text-ink">
            {noun} {round} results
          </h1>
          {me ? (
            <p className="num text-sm font-semibold text-ink">
              You&apos;re {ordinal(me.rank)}
              {classSize > 1 ? ` of ${classSize}` : ""}
            </p>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:overflow-hidden">
          <section aria-label="Your account" className="px-4 py-4 lg:px-6 lg:py-5">
            <div className="text-[13px] text-ink-muted">Account value</div>
            <CountUp
              value={end}
              from={start}
              duration={1800}
              format={centsText}
              className="num mt-0.5 block text-4xl font-semibold tracking-tight text-ink"
            />
            <p className="mt-1 text-sm text-ink-muted">
              <Change value={delta} money caret className="font-semibold" />{" "}
              <Change value={ret} className="font-semibold" /> this {noun.toLowerCase()}
            </p>
            {points.length > 1 ? (
              <div className="mt-3 h-52 lg:h-72">
                <PriceChart
                  points={points}
                  baseline={start}
                  format={axis}
                  tagFormat={centsText}
                  animate
                  ariaLabel={`Your account through ${noun.toLowerCase()} ${round}: ${returnText(ret)}`}
                />
              </div>
            ) : null}
            <dl className="mt-3 grid grid-cols-2 gap-4 border-t-hair border-line pt-3">
              <Figure label="You">
                <Change value={ret} />
              </Figure>
              <Figure label="The market" info="The index fund's return, before costs.">
                <Change value={period?.index_return ?? null} />
              </Figure>
            </dl>
          </section>

          <div className="pane-scroll divide-y-hair divide-line border-line max-lg:border-t-hair lg:min-h-0 lg:border-l-hair">
            <Block title="Your trades">
              {fills.length === 0 ? (
                <p className="text-[13px] text-ink-muted">Nothing filled this {noun.toLowerCase()}.</p>
              ) : (
                <ul className="space-y-2">
                  {fills.map((f) => (
                    <li key={f.id} className="text-[13px]">
                      <span className="flex items-baseline justify-between gap-3 text-ink">
                        <span className="font-medium">
                          {SIDE_TEXT[f.side]} <span className="num">{sharesText(Number(f.quantity))}</span>{" "}
                          {tickers.get(f.slot)}
                        </span>
                        <span className="num shrink-0">{priceText(Number(f.price))}</span>
                      </span>
                      {f.reason !== "order" ? (
                        <span className="mt-0.5 block text-xs text-ink-muted">{forcedText(f.reason)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {endedNow.length > 0 ? (
                <ul className={clsx("space-y-1 text-[13px] text-ink-muted", "mt-3")}>
                  {endedNow.map((o) => (
                    <li key={o.id}>
                      <span className="font-medium text-ink">{tickers.get(o.slot)}</span>{" "}
                      {o.status === "expired"
                        ? "order expired without filling"
                        : `order not filled: ${o.reject_reason ?? "refused"}`}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Block>

            {flows.length > 0 ? (
              <Block title="Cash in and out">
                <dl className="-my-1">
                  {flows.map((f) => (
                    <Row key={f.kind} label={LEDGER_TEXT[f.kind]}>
                      <Change value={f.amount} money />
                    </Row>
                  ))}
                </dl>
              </Block>
            ) : null}

            {period && period.headlines.length > 0 ? (
              <Block title="In the news">
                <ul className="space-y-3">
                  {period.headlines.map((h, i) => (
                    <li key={i} className="text-[13px] leading-5 text-ink">
                      <span className="num block text-xs text-ink-subtle">{formatGameMonth(h.y, h.m)}</span>
                      {h.text}
                    </li>
                  ))}
                </ul>
              </Block>
            ) : null}
          </div>
        </div>

        <div className="shrink-0 border-t-hair border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:flex lg:justify-end lg:px-6">
          <Btn ref={btn} size="lg" className="w-full lg:w-auto lg:px-8" onClick={onDone}>
            Back to the market
          </Btn>
        </div>
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pb-4">
      <PaneHead title={title} className="lg:px-5" />
      <div className="px-4 lg:px-5">{children}</div>
    </section>
  );
}
