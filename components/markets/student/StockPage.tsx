"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft } from "@/components/icons";
import { OrderRow } from "@/components/markets/rows";
import { Btn, PaneHead } from "@/components/markets/ui";
import { periodNoun } from "@/lib/markets/clock";
import type { OrderSide } from "@/lib/markets/db";
import { SIDE_TEXT } from "@/lib/markets/format";
import { ticketSides } from "@/lib/markets/trading/view";
import { InstrumentDetails } from "./InstrumentDetails";
import type { TradingActions, TradingModel } from "./model";
import { useCancelOrder } from "./OrdersList";
import { PhoneBar } from "./PhoneBar";
import { QuotePanel } from "./QuotePanel";
import { closedReason } from "./shared";

/**
 * The phone's stock page, over the tabs: the quote and chart, your open orders
 * and position in it, and the details. Buy and Sell are pinned to the bottom.
 */
export function StockPage({
  slot,
  model,
  actions,
  onBack,
  onTrade,
}: {
  slot: number;
  model: TradingModel;
  actions: TradingActions;
  onBack: () => void;
  onTrade: (side: OrderSide) => void;
}) {
  const listing = model.listings.find((l) => l.slot === slot) ?? null;
  const qty = model.positions.find((p) => p.slot === slot)?.quantity ?? 0;
  const openOrders = model.orders.filter((o) => o.slot === slot && o.status === "open");
  const { busyId, error, cancel, loanDialog } = useCancelOrder(model, actions);
  const backRef = useRef<HTMLButtonElement>(null);

  // Focus comes in with the page and goes back to the row that opened it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    backRef.current?.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[data-trade-ticket]")) onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);

  if (!listing) return null;
  const closed = closedReason(model, slot);
  const sides = ticketSides(qty, model.cfg.shorting_enabled);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${listing.name} (${listing.ticker})`}
      className="fixed inset-0 z-40 overflow-y-auto bg-surface"
    >
      <PhoneBar
        model={model}
        start={
          <Btn ref={backRef} variant="ghost" size="sm" onClick={onBack} className="-ml-3">
            <ArrowLeft /> Back
          </Btn>
        }
      />
      <div className="mx-auto max-w-2xl pb-36">
        <QuotePanel slot={slot} model={model} actions={actions} layout="phone" />

        {openOrders.length > 0 ? (
          <section className="border-t-hair border-line">
            <PaneHead title="Open orders" count={openOrders.length} />
            {error ? <p className="px-4 pb-2 text-[13px] font-medium text-loss">{error}</p> : null}
            <div className="divide-y-hair divide-line">
              {openOrders.map((o) => (
                <OrderRow
                  key={o.id}
                  order={o}
                  ticker={listing.ticker}
                  placed={`${periodNoun(model.cfg.period)} ${o.placed_round}`}
                  canCancel={model.phase === "open"}
                  busy={busyId === o.id}
                  onCancel={() => cancel(o.id)}
                />
              ))}
            </div>
          </section>
        ) : null}

        <div className="border-t-hair border-line">
          <InstrumentDetails slot={slot} model={model} actions={actions} />
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t-hair border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-2xl px-4 py-3">
          {closed ? <p className="mb-2 text-center text-[13px] text-ink-muted">{closed}</p> : null}
          <div className="flex gap-3">
            {sides.map((side) => (
              <Btn
                key={side}
                variant={side === "buy" || side === "buy_to_cover" ? "buy" : "sell"}
                size="lg"
                className="flex-1"
                disabled={closed != null}
                onClick={() => onTrade(side)}
              >
                {SIDE_TEXT[side]}
              </Btn>
            ))}
          </div>
        </div>
      </div>
      {loanDialog}
    </div>
  );
}
