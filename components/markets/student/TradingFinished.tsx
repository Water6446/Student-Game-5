"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { clsx } from "@/components/clsx";
import { CountUp } from "@/components/ui";
import { Newspaper } from "@/components/icons";
import { AppBar } from "@/components/markets/AppBar";
import { PriceChart } from "@/components/markets/PriceChart";
import { ClassTurnover, RevealError, RevealSkeleton, useReveal } from "@/components/markets/RevealParts";
import { RoundMeter } from "@/components/markets/RoundMeter";
import {
  Btn,
  Change,
  deskButton,
  Empty,
  MarketStatus,
  Pane,
  PaneHead,
  Row,
  Skel,
  TD,
  TD_NUM,
  TH,
  TH_NUM,
} from "@/components/markets/ui";
import { ordinal, sharpeText } from "@/lib/game/format";
import type { TradingPeriod } from "@/lib/game/types";
import { periodCode, periodNoun } from "@/lib/markets/clock";
import type { TradingReveal } from "@/lib/markets/db";
import { axisMoney, centsText, percentText, returnText } from "@/lib/markets/format";
import { isSimulatedMarket } from "@/lib/markets/trading/config";
import { eraText, fillText, revealCalendar, revealTimeline, vsIndexText } from "@/lib/markets/trading/reveal";
import { accountSeries, roundTicks } from "@/lib/markets/trading/view";
import type { TradingActions, TradingModel } from "./model";

/** periods shown before "Show all" */
const FIRST_PERIODS = 6;

/**
 * Game over: the final account value and its chart beside the result against
 * buying and holding the index fund, rank, Sharpe, drawdown and turnover. Then
 * the reveal: which era it was and which real companies the fake names stood
 * for, the student's own trades on the real calendar beside that period's
 * headlines, and the class's turnover against return (anonymous dots, theirs
 * marked). A game on the simulated market has no era or real companies: it
 * shows how each company did, and the trades in game time. Two columns from
 * 1024px up, one below.
 */
export function TradingFinished({ model, actions }: { model: TradingModel; actions: TradingActions }) {
  const { account, cfg } = model;
  const me = model.standings?.find((r) => r.is_me) ?? null;
  const { reveal, retry } = useReveal(actions.loadReveal);
  const mine = reveal?.class.find((c) => c.is_me) ?? null;
  const myReturn = mine ? Number(mine.return) : account.changePct;
  const simulated = isSimulatedMarket(cfg);
  const waiting = reveal === undefined;

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        end={
          <Link href="/" className={deskButton("outline", "sm")}>
            Home
          </Link>
        }
      >
        <RoundMeter cfg={cfg} round={model.round} phase="finished" className="shrink-0" />
        <MarketStatus phase="finished" secs={null} className="ml-2 hidden sm:inline-flex" />
      </AppBar>

      <main className="mx-auto grid w-full max-w-[1480px] gap-4 p-3 sm:p-4 lg:gap-5 lg:p-5">
        <Pane className="grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 p-4 sm:p-5">
            <h1 className="text-[15px] !font-medium text-ink-muted">Final account value</h1>
            <CountUp
              value={account.nlv}
              from={account.startingCash}
              duration={1600}
              format={centsText}
              className="num mt-1 block text-[40px] font-semibold leading-tight tracking-tight text-ink sm:text-5xl sm:leading-tight"
            />
            <p className="mt-1 text-sm text-ink-muted">
              <Change value={account.change} money caret className="font-semibold" />{" "}
              <Change value={account.changePct} className="font-semibold" /> on {centsText(account.startingCash)}
            </p>
            <AccountChart model={model} />
          </div>

          <div className="border-t-hair border-line p-4 sm:p-5 lg:border-l-hair lg:border-t-0">
            <h2 className="text-[15px] text-ink">You vs the index fund</h2>
            {reveal ? (
              <p className="mt-2 text-sm leading-5 text-ink">{vsIndexText(myReturn, reveal.index_return)}</p>
            ) : null}
            <dl className="mt-3 divide-y-hair divide-line border-t-hair border-line [&>div]:min-h-[42px]">
              <Row label="You" strong>
                {waiting ? <Skel className="h-4 w-16" /> : <Change value={myReturn} />}
              </Row>
              <Row label="Buy and hold" strong>
                {waiting ? <Skel className="h-4 w-16" /> : <Change value={reveal?.index_return ?? null} />}
              </Row>
              <Row label="Rank">
                {me ? ordinal(me.rank) : "—"}
                {reveal ? ` of ${reveal.class.length}` : ""}
              </Row>
              <Row label="Sharpe, annualized">{sharpeText(account.sharpe)}</Row>
              <Row label="Drawdown, the worst fall">
                {account.maxDrawdown > 0 ? `−${percentText(account.maxDrawdown)}` : "0%"}
              </Row>
              <Row label="Turnover a year">
                {waiting ? (
                  <Skel className="h-4 w-12" />
                ) : mine ? (
                  `${Number(Number(mine.turnover).toFixed(2))}×`
                ) : (
                  "—"
                )}
              </Row>
            </dl>
          </div>
        </Pane>

        {reveal === null ? <RevealError onRetry={retry} /> : null}

        {reveal !== null ? (
          <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
            {reveal ? (
              <>
                <RealMarket reveal={reveal} simulated={simulated} />
                <div className="grid min-w-0 gap-4 lg:gap-5">
                  <Timeline reveal={reveal} period={cfg.period} simulated={simulated} />
                  <Pane className="pb-5">
                    <PaneHead title="Did trading more pay?" className="sm:px-5" />
                    <div className="px-4 sm:px-5">
                      <p className="mb-3 text-[13px] text-ink-muted">
                        Every dot is a classmate.{mine ? " Yours is the blue one." : ""}
                      </p>
                      <ClassTurnover reveal={reveal} height={320} />
                    </div>
                  </Pane>
                </div>
              </>
            ) : (
              <>
                <Pane className="p-5">
                  <RevealSkeleton rows={8} />
                </Pane>
                <Pane className="p-5">
                  <RevealSkeleton rows={8} />
                </Pane>
              </>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}

/** The account's value every day of the game, against the starting cash. */
function AccountChart({ model }: { model: TradingModel }) {
  const { account, accountRounds, cfg } = model;
  const noun = periodNoun(cfg.period);
  const series = useMemo(
    () => accountSeries(accountRounds, account.startingCash),
    [accountRounds, account.startingCash],
  );
  const points = useMemo(
    () => series.map((p) => ({ x: p.i, value: p.value, label: p.round === 0 ? "Start" : `${noun} ${p.round}` })),
    [series, noun],
  );
  const ticks = useMemo(() => roundTicks(series, 5, (r) => periodCode(cfg.period, r)), [series, cfg.period]);
  const axis = useMemo(() => {
    const values = points.map((p) => p.value);
    return axisMoney(Math.min(...values), Math.max(...values));
  }, [points]);
  if (accountRounds.length === 0) return null;
  return (
    <div className="mt-3 h-56 lg:h-64">
      <PriceChart
        points={points}
        format={axis}
        tagFormat={centsText}
        baseline={account.startingCash}
        ticks={ticks}
        ariaLabel={`Account value over the game, ${returnText(account.changePct)}. Use the arrow keys to read values.`}
      />
    </div>
  );
}

/**
 * The era and the real companies behind the fake names, with each one's price
 * change over the game; on the simulated market, just how each company did.
 */
function RealMarket({ reveal, simulated }: { reveal: TradingReveal; simulated: boolean }) {
  return (
    <Pane className="overflow-hidden">
      <div className="px-4 pb-4 pt-4 sm:px-5">
        <h2 className={clsx("text-ink", simulated ? "text-sm" : "num text-3xl tracking-tight")}>
          {simulated ? "How each company did" : `It was ${eraText(reveal)}`}
        </h2>
        <p className="mt-1 text-[13px] text-ink-muted">
          {simulated
            ? "A simulated market: generated prices, no real companies."
            : "Every price was real. Only the names were changed."}
        </p>
      </div>
      <table className="w-full table-fixed border-collapse border-t-hair border-line">
        <thead>
          <tr>
            <th scope="col" className={clsx(TH, "w-[5.5rem] sm:first:pl-5")}>
              {simulated ? "Ticker" : "You saw"}
            </th>
            <th scope="col" className={TH}>
              {simulated ? "Company" : "Real company"}
            </th>
            <th scope="col" className={clsx(TH_NUM, "w-[7.5rem] sm:last:pr-5")}>
              Price change
            </th>
          </tr>
        </thead>
        <tbody className="divide-y-hair divide-line">
          {reveal.instruments.map((i) => (
            <tr key={i.slot}>
              <td className={clsx(TD, "text-ink-muted sm:first:pl-5")}>{i.ticker}</td>
              <td className={clsx(TD, "!whitespace-normal")}>
                <span className="font-semibold">{simulated ? i.name : i.real_name}</span>{" "}
                <span className="block text-xs text-ink-muted sm:inline sm:text-[13px]">
                  {simulated ? i.sector : i.real_ticker}
                  {!simulated && i.current_name && i.current_name !== i.real_name ? `, today ${i.current_name}` : ""}
                </span>
              </td>
              <td className={clsx(TD_NUM, "sm:last:pr-5")}>
                <Change value={i.price_change} className="font-medium" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Pane>
  );
}

/** The student's own trades period by period on the real calendar (or in game time), beside that period's headlines. */
function Timeline({
  reveal,
  period,
  simulated,
}: {
  reveal: TradingReveal;
  period: TradingPeriod;
  simulated: boolean;
}) {
  const [all, setAll] = useState(false);
  const cal = revealCalendar(reveal, simulated);
  const periods = revealTimeline(reveal, period, false, cal);
  const shown = all ? periods : periods.slice(0, FIRST_PERIODS);
  const names = new Map(reveal.instruments.map((i) => [i.slot, i]));
  const traded = reveal.my_fills.length > 0;
  return (
    <Pane className="overflow-hidden">
      <PaneHead
        title={simulated ? "Your trades, period by period" : "Your trades on the real calendar"}
        className="sm:px-5"
      />
      {!traded ? (
        <p className="px-4 pb-3 text-[13px] text-ink-muted sm:px-5">You made no trades. Here is what happened.</p>
      ) : null}
      {periods.length === 0 ? (
        <Empty>Nothing to show.</Empty>
      ) : (
        <ol className="divide-y-hair divide-line border-t-hair border-line">
          {shown.map((p) => (
            <li
              key={p.round}
              className="grid gap-x-5 gap-y-2 px-4 py-3.5 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:px-5"
            >
              <div className="flex items-baseline justify-between gap-3 text-[13px] sm:block">
                <span className="num font-semibold text-ink">{p.span}</span>
                {p.indexReturn != null ? (
                  <span className="text-xs text-ink-muted sm:mt-0.5 sm:block">
                    Index <Change value={p.indexReturn} className="font-medium" />
                  </span>
                ) : null}
              </div>
              <div className="min-w-0 space-y-1.5 text-[13px] leading-5">
                {p.headlines.map((h) => (
                  <p key={h.month + h.text} className="flex gap-2 text-ink-muted">
                    <Newspaper aria-hidden="true" className="mt-[3px] shrink-0" />
                    <span>
                      <span className="num">{cal.month(h.month)}:</span> {h.text}
                    </span>
                  </p>
                ))}
                {p.fills.length ? (
                  <ul className="space-y-1">
                    {p.fills.map((f, k) => (
                      <li key={k} className="flex gap-3 text-ink">
                        <span className="num w-[6.5rem] shrink-0 text-ink-muted">{cal.date(f.date)}</span>
                        <span className={clsx("num min-w-0", f.reason !== "order" && "font-semibold text-loss")}>
                          {fillText(f, names.get(f.slot), simulated)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
      {periods.length > FIRST_PERIODS ? (
        <div className="border-t-hair border-line p-2">
          <Btn variant="ghost" size="sm" className="w-full" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? "Show fewer" : `Show all ${periods.length} periods`}
          </Btn>
        </div>
      ) : null}
    </Pane>
  );
}
