"use client";

import { useEffect, useMemo, useState } from "react";
import { clsx } from "@/components/clsx";
import { InfoTip } from "@/components/ui";
import {
  fillLine,
  ForcedFillRow,
  forcedText,
  orderNumbers,
  OrderRow,
  OrderStatusTag,
} from "@/components/markets/rows";
import { Btn, Empty, Notice, Pane, PaneHead, Tag, TD, TD_NUM, TH, TH_NUM } from "@/components/markets/ui";
import { periodCode, periodNoun } from "@/lib/markets/clock";
import { centsText, orderSummary, priceText, SIDE_TEXT, sharesText, TYPE_TEXT } from "@/lib/markets/format";
import type { MarketFillRow, MarketOrderRow } from "@/lib/markets/db";
import { cancelLoan } from "@/lib/markets/trading/loan";
import { marginParams } from "@/lib/markets/trading/orders";
import { lastPrices, orderEntries } from "@/lib/markets/trading/view";
import { LoanDialog } from "./LoanDialog";
import type { TradingActions, TradingModel } from "./model";

/**
 * Cancelling, one order at a time, with the reason when the server refuses.
 * Cancelling a sale that was paying for another order borrows the money
 * instead, so that asks first: render `loanDialog` beside the orders.
 */
export function useCancelOrder(model: TradingModel, actions: TradingActions) {
  const { cfg, account, orders, listings } = model;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askingId, setAskingId] = useState<string | null>(null);

  const loanFrom = (id: string) =>
    cancelLoan(account.balances, orders, id, lastPrices(listings), marginParams(cfg));
  const asking =
    askingId != null && model.phase === "open"
      ? orders.find((o) => o.id === askingId && o.status === "open") ?? null
      : null;
  const loan = asking ? loanFrom(asking.id) : null;
  useEffect(() => {
    if (askingId != null && !loan) setAskingId(null);
  }, [askingId, loan]);

  async function send(id: string) {
    setBusyId(id);
    setError(null);
    const err = await actions.cancelOrder(id);
    if (err) setError(err);
    actions.log("order_cancel", { order_id: id, ok: !err });
    setBusyId(null);
  }
  function cancel(id: string) {
    if (loanFrom(id)) setAskingId(id);
    else void send(id);
  }

  const loanDialog =
    asking && loan ? (
      <LoanDialog
        step="cancel"
        plan={loan}
        cfg={cfg}
        summary={orderSummary(
          orderNumbers(asking),
          listings.find((l) => l.slot === asking.slot)?.ticker ?? `#${asking.slot}`,
        )}
        detail={{ slot: asking.slot, from: "cancel", order_id: asking.id }}
        log={actions.log}
        onAgree={() => {
          setAskingId(null);
          void send(asking.id);
        }}
        onBack={() => setAskingId(null)}
      />
    ) : null;

  return { busyId, error, cancel, loanDialog };
}

const HOW_ORDERS_FILL = (noun: string) =>
  `Orders fill as the ${noun.toLowerCase()} plays out. Open buy and short orders hold buying power until they fill or you cancel them.`;

/** The phone's orders: the open ones, then each round's, newest first. */
export function OrdersList({ model, actions }: { model: TradingModel; actions: TradingActions }) {
  const noun = periodNoun(model.cfg.period);
  const tickers = new Map(model.listings.map((l) => [l.slot, l.ticker]));
  const { open, done } = useMemo(() => orderEntries(model.orders, model.fills), [model.orders, model.fills]);
  const rounds = [...new Set(done.map((e) => e.round))];
  const { busyId, error, cancel, loanDialog } = useCancelOrder(model, actions);
  const canCancel = model.phase === "open";
  const tickerOf = (slot: number) => tickers.get(slot) ?? `#${slot}`;

  return (
    <>
      <h1 className="px-4 pt-4 text-2xl text-ink sm:px-0">Orders</h1>
      {error ? (
        <Notice tone="error" title="That order was not cancelled.">
          {error}
        </Notice>
      ) : null}

      <Pane className="max-sm:rounded-none max-sm:border-x-0">
        <PaneHead title="Open" count={open.length || null} info={HOW_ORDERS_FILL(noun)} />
        {open.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-ink-muted">No open orders.</p>
        ) : (
          <div className="divide-y-hair divide-line border-t-hair border-line">
            {open.map((o) => (
              <OrderRow
                key={o.id}
                order={o}
                ticker={tickerOf(o.slot)}
                placed={`${noun} ${o.placed_round}`}
                canCancel={canCancel}
                busy={busyId === o.id}
                onCancel={() => cancel(o.id)}
              />
            ))}
          </div>
        )}
        {open.length > 0 && !canCancel ? (
          <p className="px-4 pb-3 text-xs text-ink-subtle">You can cancel orders while the market is open.</p>
        ) : null}
      </Pane>

      {rounds.map((r) => (
        <Pane key={r} className="max-sm:rounded-none max-sm:border-x-0">
          <PaneHead title={`${noun} ${r}`} />
          <div className="divide-y-hair divide-line border-t-hair border-line">
            {done
              .filter((e) => e.round === r)
              .map((e) =>
                e.kind === "order" ? (
                  <OrderRow
                    key={e.order.id}
                    order={e.order}
                    ticker={tickerOf(e.order.slot)}
                    placed={`${noun} ${e.round}`}
                    fills={e.fills}
                  />
                ) : (
                  <ForcedFillRow
                    key={e.fill.id}
                    fill={e.fill}
                    ticker={tickerOf(e.fill.slot)}
                    placed={`${noun} ${e.round}`}
                  />
                ),
              )}
          </div>
        </Pane>
      ))}

      {open.length === 0 && done.length === 0 ? (
        <p className="px-4 text-center text-sm text-ink-muted">Orders you place show up here, with their fills.</p>
      ) : null}
      {loanDialog}
    </>
  );
}

const FROM_XL = "hidden xl:table-cell";
const FROM_WIDE = "hidden min-[1440px]:table-cell";

/** The desk's order blotter: open orders first, then every finished one. */
export function OrdersTable({
  model,
  actions,
  selected,
  onOpen,
}: {
  model: TradingModel;
  actions: TradingActions;
  selected: number | null;
  onOpen: (slot: number) => void;
}) {
  const noun = periodNoun(model.cfg.period);
  const tickers = new Map(model.listings.map((l) => [l.slot, l.ticker]));
  const { open, done } = useMemo(() => orderEntries(model.orders, model.fills), [model.orders, model.fills]);
  const { busyId, error, cancel, loanDialog } = useCancelOrder(model, actions);
  const canCancel = model.phase === "open";

  if (open.length === 0 && done.length === 0) {
    return <Empty>No orders yet. Orders you place show up here, with their fills.</Empty>;
  }

  const symbol = (slot: number) => (
    <button
      type="button"
      onClick={() => onOpen(slot)}
      aria-current={slot === selected ? "true" : undefined}
      className="focus-inset rounded font-semibold text-ink hover:text-play hover:underline"
    >
      {tickers.get(slot) ?? `#${slot}`}
    </button>
  );

  const orderRow = (o: MarketOrderRow, fills: MarketFillRow[]) => {
    const n = orderNumbers(o);
    const size = n.quantity != null ? sharesText(n.quantity) : centsText(n.notional ?? 0);
    const prices = [
      n.stop_price != null ? `Stop ${priceText(n.stop_price)}` : null,
      n.limit_price != null ? `Limit ${priceText(n.limit_price)}` : null,
    ].filter(Boolean);
    return (
      <tr key={o.id} className={clsx("border-b-hair border-line", o.slot === selected && "bg-play-soft")}>
        <td className={TD}>{symbol(o.slot)}</td>
        <td className={TD}>
          {SIDE_TEXT[o.side]} <span className="num font-medium">{size}</span>
        </td>
        <td className={clsx(TD, FROM_XL)}>{TYPE_TEXT[o.order_type]}</td>
        <td className={clsx(TD, "num", FROM_XL)}>{prices.length ? prices.join(", ") : "Market price"}</td>
        <td className={clsx(TD, FROM_WIDE)}>{o.tif === "gtc" ? "Until cancelled" : `This ${noun.toLowerCase()}`}</td>
        <td className={TD_NUM}>{periodCode(model.cfg.period, o.placed_round)}</td>
        <td className={clsx(TD, "!whitespace-normal")}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <OrderStatusTag order={o} />
            {fills.map((f) => (
              <span key={f.id} className="num">
                {fillLine(f)}
              </span>
            ))}
            {o.status === "rejected" && o.reject_reason ? (
              <span className="text-loss">{o.reject_reason}</span>
            ) : null}
          </span>
        </td>
        <td className={clsx(TD, "text-right")}>
          {o.status === "open" ? (
            <Btn
              variant="outline"
              size="sm"
              className="lg:!min-h-[26px]"
              disabled={!canCancel || busyId === o.id}
              onClick={() => cancel(o.id)}
              aria-label={`Cancel order: ${tickers.get(o.slot) ?? o.slot}`}
              title={canCancel ? undefined : "You can cancel orders while the market is open"}
            >
              Cancel
            </Btn>
          ) : null}
        </td>
      </tr>
    );
  };

  return (
    <>
      {error ? (
        <div className="px-4 py-2">
          <Notice tone="error" title="That order was not cancelled.">
            {error}
          </Notice>
        </div>
      ) : null}
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th scope="col" className={TH}>
              Symbol
            </th>
            <th scope="col" className={TH}>
              Order
            </th>
            <th scope="col" className={clsx(TH, FROM_XL)}>
              Type
            </th>
            <th scope="col" className={clsx(TH, FROM_XL)}>
              Price
            </th>
            <th scope="col" className={clsx(TH, FROM_WIDE)}>
              Good for
            </th>
            <th scope="col" className={TH_NUM}>
              {noun}
            </th>
            <th scope="col" className={TH}>
              <span className="inline-flex items-center gap-1.5">
                Status
                <InfoTip label="About orders">{HOW_ORDERS_FILL(noun)}</InfoTip>
              </span>
            </th>
            <th scope="col" className={TH}>
              <span className="sr-only">Cancel</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {open.map((o) => orderRow(o, []))}
          {done.map((e) =>
            e.kind === "order" ? (
              orderRow(e.order, e.fills)
            ) : (
              <tr key={e.fill.id} className={clsx("border-b-hair border-line", e.fill.slot === selected && "bg-play-soft")}>
                <td className={TD}>{symbol(e.fill.slot)}</td>
                <td className={TD}>
                  {SIDE_TEXT[e.fill.side]} <span className="num font-medium">{sharesText(Number(e.fill.quantity))}</span>
                </td>
                <td className={clsx(TD, FROM_XL)}>Forced</td>
                <td className={clsx(TD, "num", FROM_XL)}>{priceText(Number(e.fill.price))}</td>
                <td className={clsx(TD, FROM_WIDE)} />
                <td className={TD_NUM}>{periodCode(model.cfg.period, e.round)}</td>
                <td className={clsx(TD, "!whitespace-normal")}>
                  <Tag tone="warn">{e.fill.reason === "margin_call" ? "Margin call" : "Delisted"}</Tag>{" "}
                  {forcedText(e.fill.reason)}
                </td>
                <td className={TD} />
              </tr>
            ),
          )}
        </tbody>
      </table>
      {loanDialog}
    </>
  );
}
