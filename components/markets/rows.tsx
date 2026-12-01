"use client";

import type { ReactNode } from "react";
import { Btn, Change, Tag } from "./ui";
import { centsText, orderSummary, priceText, SIDE_TEXT, sharesText } from "@/lib/markets/format";
import type { MarketFillRow, MarketOrderRow, OrderStatus } from "@/lib/markets/db";
import type { PositionView } from "@/lib/markets/trading/view";

/** One holding as a phone row: what it is and how big, its value, its gain or loss. */
export function PositionRow({ p, onOpen }: { p: PositionView; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="focus-inset flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-paper-2"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[15px] font-semibold text-ink">
          {p.ticker}
          {p.quantity < 0 ? <Tag tone="loss">Short</Tag> : null}
        </span>
        <span className="num block truncate text-[13px] text-ink-muted">
          {sharesText(Math.abs(p.quantity))} shares, avg {priceText(p.averageCost)}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="num text-[15px] font-semibold text-ink">{centsText(p.value)}</span>
        <Change value={p.unrealized} money className="text-[13px] font-medium" />
      </span>
    </button>
  );
}

const STATUS: Record<OrderStatus, { text: string; tone: "neutral" | "info" | "gain" | "loss" }> = {
  open: { text: "Open", tone: "info" },
  filled: { text: "Filled", tone: "gain" },
  canceled: { text: "Cancelled", tone: "neutral" },
  rejected: { text: "Rejected", tone: "loss" },
  expired: { text: "Expired", tone: "neutral" },
};

export function OrderStatusTag({ order }: { order: MarketOrderRow }) {
  const s = STATUS[order.status];
  return (
    <Tag tone={s.tone}>
      {s.text}
      {order.status === "open" && order.triggered ? ", triggered" : ""}
    </Tag>
  );
}

/** Why a fill happened when no order asked for it. */
export function forcedText(reason: MarketFillRow["reason"]): string {
  return reason === "margin_call"
    ? "Margin call: closed to bring the account back above its maintenance requirement."
    : "The company stopped trading: settled at its final value.";
}

export function fillLine(f: MarketFillRow): string {
  const commission = Number(f.commission);
  return (
    `${sharesText(Number(f.quantity))} @ ${priceText(Number(f.price))}` +
    (commission > 0 ? ` + ${centsText(commission)} commission` : "")
  );
}

/** An order's numbers as numbers: PostgREST can send numeric columns as text. */
export function orderNumbers(order: MarketOrderRow) {
  const n = (v: number | null) => (v == null ? null : Number(v));
  return {
    side: order.side,
    order_type: order.order_type,
    quantity: n(order.quantity),
    notional: n(order.notional),
    limit_price: n(order.limit_price),
    stop_price: n(order.stop_price),
  };
}

/**
 * One order as a phone row: what it asked for, where it stands, and why when
 * it did not fill. An open order can be cancelled while trading is open.
 */
export function OrderRow({
  order,
  ticker,
  placed,
  fills = [],
  onCancel,
  canCancel,
  busy,
}: {
  order: MarketOrderRow;
  ticker: string;
  /** "Quarter 3" */
  placed: string;
  /** this order's own fills */
  fills?: MarketFillRow[];
  onCancel?: () => void;
  canCancel?: boolean;
  busy?: boolean;
}) {
  const lasts =
    order.order_type === "market"
      ? "fills as the round plays out"
      : order.tif === "gtc"
        ? "until cancelled"
        : "this round only";
  return (
    <OrderShell
      title={orderSummary(orderNumbers(order), ticker)}
      tag={<OrderStatusTag order={order} />}
      meta={order.status === "open" ? `${placed}, ${lasts}` : placed}
      action={
        order.status === "open" && onCancel ? (
          <Btn
            variant="outline"
            size="sm"
            disabled={!canCancel || busy}
            onClick={onCancel}
            aria-label={`Cancel order: ${ticker}`}
          >
            Cancel
          </Btn>
        ) : null
      }
    >
      {fills.map((f) => (
        <div key={f.id} className="num mt-1 text-[13px] text-ink">
          {fillLine(f)}
        </div>
      ))}
      {order.status === "rejected" && order.reject_reason ? (
        <div className="mt-1 text-[13px] font-medium text-loss">Not filled: {order.reject_reason}</div>
      ) : null}
    </OrderShell>
  );
}

/** A margin-call sale or a delisting payout as a phone row. */
export function ForcedFillRow({ fill, ticker, placed }: { fill: MarketFillRow; ticker: string; placed: string }) {
  return (
    <OrderShell
      title={`${SIDE_TEXT[fill.side]} ${sharesText(Number(fill.quantity))} ${ticker} @ ${priceText(Number(fill.price))}`}
      tag={<Tag tone="warn">{fill.reason === "margin_call" ? "Margin call" : "Delisted"}</Tag>}
      meta={placed}
    >
      <div className="mt-1 text-[13px] text-ink-muted">{forcedText(fill.reason)}</div>
    </OrderShell>
  );
}

function OrderShell({
  title,
  tag,
  meta,
  action,
  children,
}: {
  title: string;
  tag: ReactNode;
  meta: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="num text-sm font-semibold text-ink">{title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
          {tag}
          <span>{meta}</span>
        </div>
        {children}
      </div>
      {action}
    </div>
  );
}
