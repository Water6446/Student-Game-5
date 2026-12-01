"use client";

import { useMemo, useState } from "react";
import { clsx } from "@/components/clsx";
import { CountUp, InfoTip } from "@/components/ui";
import { Pencil } from "@/components/icons";
import { PriceChart, type ChartPoint } from "@/components/markets/PriceChart";
import { Btn, Change, DeskInput, Notice, Options, PaneHead, Rank, Row, TD, TD_NUM, TH, TH_NUM } from "@/components/markets/ui";
import { sharpeText } from "@/lib/game/format";
import { formatGameDate, periodCode, periodNoun, periodPlural } from "@/lib/markets/clock";
import { axisMoney, centsText, percentText, returnText } from "@/lib/markets/format";
import { consentStatusLine } from "@/lib/research/consent";
import type { ScreenLayout } from "@/lib/markets/trading/context";
import { fallText, loanRateText } from "@/lib/markets/trading/loan";
import {
  accountRanges,
  accountSeries,
  lastRoundChange,
  roundTicks,
  sliceAccountSeries,
  type AccountRange,
} from "@/lib/markets/trading/view";
import type { TradingActions, TradingModel } from "./model";
import { aheadCode } from "./shared";

/**
 * The account: its value, its change since the start and over the last
 * period, and every day so far as a line against the starting cash. Until a
 * period has played out there is no line, so it says how to start instead. On
 * the desk it fills its pane.
 */
export function AccountPanel({
  model,
  actions,
  layout,
}: {
  model: TradingModel;
  actions: TradingActions;
  layout: ScreenLayout;
}) {
  const desk = layout === "desk";
  const { account, cfg, accountRounds } = model;
  const noun = periodNoun(cfg.period);
  const revealed = accountRounds.length;
  const lastRound = accountRounds[accountRounds.length - 1]?.round_number ?? 0;
  const ranges = accountRanges(cfg.period, revealed);
  const [picked, setRange] = useState<AccountRange>("all");
  const [scrub, setScrub] = useState<ChartPoint | null>(null);
  const range = ranges.includes(picked) ? picked : "all";

  const series = useMemo(() => accountSeries(accountRounds, account.startingCash), [accountRounds, account.startingCash]);
  const shown = useMemo(
    () => sliceAccountSeries(series, range, cfg.period, lastRound),
    [series, range, cfg.period, lastRound],
  );
  const points = useMemo<ChartPoint[]>(
    () => shown.map((p) => ({ x: p.i, value: p.value, label: p.round === 0 ? "Start" : `${noun} ${p.round}` })),
    [shown, noun],
  );
  const ticks = useMemo(
    () => roundTicks(shown, desk ? 8 : 4, (r) => periodCode(cfg.period, r)),
    [shown, desk, cfg.period],
  );
  const axis = useMemo(() => {
    const values = points.map((p) => p.value);
    return axisMoney(Math.min(...values), Math.max(...values));
  }, [points]);

  // the change over what the chart shows
  const base = points[0]?.value ?? account.startingCash;
  const value = scrub ? scrub.value : account.nlv;
  const last = lastRoundChange(accountRounds);
  const span = scrub
    ? scrub.label
    : range === "all"
      ? "since the start"
      : range === "year"
        ? "past year"
        : `last ${noun.toLowerCase()}`;

  return (
    <div className={clsx(desk && "flex h-full min-h-0 flex-col")}>
      <div className={clsx("px-4", desk ? "pt-3.5 xl:px-5" : "pt-4")}>
        <div className="flex items-center gap-1.5">
          <h1 className={clsx("text-ink", desk ? "text-lg" : "text-base")}>Account value</h1>
          <InfoTip label="About account value">
            Cash plus your shares at the last close, minus what you owe on shorts and margin. It is your score.
          </InfoTip>
        </div>
        <div className={clsx("mt-1", desk && "flex flex-wrap items-end gap-x-4 gap-y-1")}>
          <div aria-live="polite" className="num text-[32px] font-semibold leading-tight tracking-tight text-ink">
            {scrub ? centsText(value) : <CountUp value={value} format={centsText} />}
          </div>
          {revealed > 0 ? (
            <div className={clsx("text-[13px] leading-5 text-ink-muted", desk ? "pb-0.5" : "mt-1")}>
              <p>
                <Change value={value - base} money caret className="font-semibold" />{" "}
                <Change value={base > 0 ? value / base - 1 : null} className="font-semibold" /> {span}
              </p>
              {!scrub && last && range !== "period" && revealed > 1 ? (
                <p>
                  <Change value={last.change} money className="font-semibold" />{" "}
                  <Change value={last.pct} className="font-semibold" /> last {noun.toLowerCase()}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        {!desk && model.asOf ? (
          <p className="mt-0.5 text-xs text-ink-subtle">As of {formatGameDate(model.asOf)}</p>
        ) : null}
      </div>

      {revealed > 0 ? (
        <>
          <div className={clsx("px-4 pt-2", desk ? "min-h-0 flex-1 xl:px-5" : "h-52 sm:h-72")}>
            <PriceChart
              points={points}
              format={axis}
              tagFormat={centsText}
              baseline={base}
              ticks={ticks}
              ahead={aheadCode(model)}
              onScrub={setScrub}
              ariaLabel={`Account value chart, ${returnText(account.changePct)} since the start. Use the arrow keys to read values.`}
            />
          </div>
          {ranges.length > 1 ? (
            <div
              className={clsx("flex min-h-[44px] items-center px-2", desk && "border-t-hair border-line xl:px-3")}
            >
              <Options
                label="Chart range"
                value={range}
                onChange={setRange}
                options={ranges.map((r) => ({
                  value: r,
                  label: r === "period" ? noun : r === "year" ? "Year" : "All",
                }))}
              />
            </div>
          ) : null}
        </>
      ) : (
        <div className={clsx("px-4 pt-4 xl:px-5", desk && "pane-scroll min-h-0 flex-1 pb-4")}>
          <HowToStart model={model} actions={actions} />
        </div>
      )}
    </div>
  );
}

/** The first screen of a new game: who you are, what you have, and what to do with it. */
function HowToStart({ model, actions }: { model: TradingModel; actions: TradingActions }) {
  const { cfg } = model;
  const noun = periodNoun(cfg.period).toLowerCase();
  const steps = [
    "Pick a stock to see its chart and its history.",
    "Place your orders while the market is open.",
    `When the ${noun} plays out, your orders fill and your account updates.`,
  ];
  return (
    <div className="max-w-lg">
      {model.phase === "lobby" ? <LobbyName model={model} actions={actions} /> : null}
      <p className="text-[15px] font-semibold text-ink">
        You have {centsText(cfg.starting_wealth).replace(/\.00$/, "")} to invest over {cfg.num_rounds}{" "}
        {cfg.num_rounds === 1 ? noun : periodPlural(cfg.period)}.
      </p>
      <ol className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li key={s} className="flex gap-3 text-sm text-ink-muted">
            <span
              aria-hidden="true"
              className="num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-paper-2 text-xs font-semibold text-ink"
            >
              {i + 1}
            </span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** You're in, and your name, which you can change until the game starts. */
function LobbyName({ model, actions }: { model: TradingModel; actions: TradingActions }) {
  const [name, setName] = useState(model.me.name);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const err = await actions.rename(name.trim().slice(0, 40) || "Player");
    setBusy(false);
    if (err) setError(err);
    else setEditing(false);
  }

  return (
    <div className="mb-5 rounded-lg bg-play-soft px-4 py-3">
      {editing ? (
        <div className="flex flex-wrap items-center gap-2">
          <DeskInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") setEditing(false);
            }}
            maxLength={40}
            autoFocus
            aria-label="Your name"
            wrapperClassName="min-w-0 flex-1 basis-48"
          />
          <Btn onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save name"}
          </Btn>
          <Btn variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
            Cancel
          </Btn>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="min-w-0 text-sm text-ink">
            You&apos;re in as <span className="font-semibold">{model.me.name}</span>.
          </p>
          <Btn
            variant="ghost"
            size="sm"
            onClick={() => {
              setName(model.me.name);
              setEditing(true);
            }}
          >
            <Pencil /> Change name
          </Btn>
        </div>
      )}
      {error ? <p className="mt-2 text-[13px] font-medium text-loss">{error}</p> : null}
      <p className="mt-1 text-[13px] text-ink-muted">
        Waiting for the professor to start. You can look around until then.
      </p>
    </div>
  );
}

/** A frozen account, said where it cannot be missed. */
export function FrozenNotice({ model, className }: { model: TradingModel; className?: string }) {
  if (!model.account.frozen) return null;
  return (
    <Notice tone="warn" title="Your account is frozen" className={className}>
      It fell below zero, so you can only sell or cover what you hold.
    </Notice>
  );
}

/** Where the account's money is, and its risk figures. */
export function AccountSummary({ model }: { model: TradingModel }) {
  const { account, cfg } = model;
  // with borrowing on, an order holds only part of its cost: show the cash instead
  const cashNeeded = account.borrowing ? account.cashForOrders : 0;
  return (
    <section className="pb-3">
      <PaneHead title="Account summary" />
      <dl className="px-4">
        <Row label="Stocks and funds">{centsText(account.longValue)}</Row>
        {account.shortValue > 0 ? (
          <Row label="Owed on shorts" info="What it would cost to buy back your short positions at the last close.">
            {centsText(-account.shortValue)}
          </Row>
        ) : null}
        {account.marginLoan > 0 ? (
          <Row
            label="Margin loan"
            info={`Money you borrowed. It costs ${loanRateText(cfg.borrow_spread)}, and selling stock pays it back.`}
          >
            <span className="text-brand-strong">{centsText(-account.marginLoan)}</span>
          </Row>
        ) : (
          <Row
            label="Cash"
            info={account.shortValue > 0 ? "Includes short sale proceeds." : "Earns T-bill interest."}
          >
            {centsText(account.cash)}
          </Row>
        )}
        <Row label="Account value" strong className="border-t-hair border-line">
          {centsText(account.nlv)}
        </Row>
        {account.fallToSale != null ? (
          <Row
            label="Forced sale if stocks fall"
            info="If your stocks fall this much together, the game closes your largest position at that day's close. Interest brings it closer."
          >
            <span className="text-brand-strong">{fallText(account.fallToSale)}</span>
          </Row>
        ) : null}
        {cashNeeded >= 0.005 ? (
          <Row label="Cash needed for open orders">{centsText(cashNeeded)}</Row>
        ) : account.reserved > 0 ? (
          <Row label="Held for open orders">{centsText(account.reserved)}</Row>
        ) : null}
        {account.borrowing ? (
          <>
            <Row label="Cash to spend" info="Your own cash, after open orders and what backs any shorts.">
              {centsText(account.cashToSpend)}
            </Row>
            <Row label="Can borrow up to" info="Nothing is borrowed until you agree to a loan.">
              {centsText(account.canBorrow)}
            </Row>
          </>
        ) : null}
        <Row
          label="Buying power"
          info={
            account.borrowing
              ? "The most you can buy now: your cash to spend plus what you can borrow."
              : "The most you can buy now, in cash."
          }
        >
          {centsText(account.buyingPower)}
        </Row>
        <Row
          label="Sharpe ratio"
          info={`Return above T-bills per unit of risk, scaled to a year. It needs two ${periodPlural(cfg.period)}.`}
          className="border-t-hair border-line"
        >
          {sharpeText(account.sharpe)}
        </Row>
        <Row label="Max drawdown" info="Your account's worst fall from a peak.">
          {account.maxDrawdown > 0 ? `−${percentText(account.maxDrawdown)}` : "0%"}
        </Row>
      </dl>
    </section>
  );
}

/** The student's consent answer, with a way to change it (research mode). */
export function ConsentStatus({ model, onReview }: { model: TradingModel; onReview: () => void }) {
  if (!model.research.mode) return null;
  return (
    <section className="flex items-center justify-between gap-3 px-4 py-2">
      <p className="text-[13px] text-ink-muted">{consentStatusLine(model.research.consent)}</p>
      <Btn variant="ghost" size="sm" onClick={onReview}>
        Change
      </Btn>
    </section>
  );
}

/** Whether there is a ranking to show: none before the first period plays out. */
export function hasStandings(model: TradingModel): boolean {
  return (model.standings?.length ?? 0) > 0 && model.accountRounds.length > 0;
}

/**
 * The class by account value. When the host keeps the class standings hidden,
 * the server sends only this student's row, and their rank is all there is.
 */
export function StandingsTable({ model }: { model: TradingModel }) {
  const rows = model.standings ?? [];
  const me = rows.find((r) => r.is_me);
  const start = model.account.startingCash;
  if (rows.length <= 1) {
    return me ? (
      <p className="px-4 py-4 text-sm text-ink">
        You&apos;re <span className="num font-semibold">#{me.rank}</span> by account value.
      </p>
    ) : null;
  }
  const wide = "hidden sm:table-cell lg:hidden xl:table-cell";
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr>
          <th scope="col" className={clsx(TH, "w-12")}>
            Rank
          </th>
          <th scope="col" className={TH}>
            Name
          </th>
          <th scope="col" className={TH_NUM}>
            Value
          </th>
          <th scope="col" className={TH_NUM}>
            Return
          </th>
          <th scope="col" className={clsx(TH_NUM, wide)}>
            Sharpe
          </th>
          <th scope="col" className={clsx(TH_NUM, wide)}>
            Max drawdown
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.player_id} className={clsx("border-b-hair border-line", r.is_me && "bg-play-soft")}>
            <td className={TD}>
              <Rank rank={r.rank} />
            </td>
            <td className={clsx(TD, "max-w-0 truncate", r.is_me ? "font-semibold text-play" : "font-medium")}>
              {r.display_name}
              {r.is_me ? " (you)" : ""}
            </td>
            <td className={clsx(TD_NUM, "font-medium")}>{centsText(r.nlv)}</td>
            <td className={TD_NUM}>
              <Change value={start > 0 ? r.nlv / start - 1 : null} />
            </td>
            <td className={clsx(TD_NUM, wide)}>{sharpeText(r.sharpe)}</td>
            <td className={clsx(TD_NUM, wide)}>
              {r.max_drawdown > 0 ? `−${percentText(r.max_drawdown, 1)}` : "0%"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
