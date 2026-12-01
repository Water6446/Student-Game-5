"use client";

import { ChevronDown } from "@/components/icons";
import { Change, PaneHead, Row } from "@/components/markets/ui";
import { formatGameDate, formatGameMonth } from "@/lib/markets/clock";
import { centsText, percentText, priceText, sharesText } from "@/lib/markets/format";
import { accountShare, rangePosition } from "@/lib/markets/trading/view";
import type { TradingActions, TradingModel } from "./model";

/** What sits under the ticket (or the phone's chart): the holding, the numbers, what the company does, the news. */
export function InstrumentDetails({
  slot,
  model,
  actions,
}: {
  slot: number;
  model: TradingModel;
  actions: TradingActions;
}) {
  const listing = model.listings.find((l) => l.slot === slot);
  const position = model.positions.find((p) => p.slot === slot);
  if (!listing) return null;
  const quote = listing.quote;
  const qty = position?.quantity ?? 0;
  const share = position ? accountShare(position.value, model.account.nlv) : null;

  return (
    <div className="divide-y-hair divide-line">
      {position ? (
        <section className="pb-3">
          <PaneHead title={qty < 0 ? "Your short position" : "Your position"} />
          <dl className="px-4">
            <Row label={qty < 0 ? "Shares short" : "Shares"}>{sharesText(Math.abs(qty))}</Row>
            <Row label="Average cost">{priceText(position.averageCost)}</Row>
            <Row label="Market value">{centsText(position.value)}</Row>
            {share != null ? <Row label="Share of account">{percentText(share, 1)}</Row> : null}
            <Row label="Unrealized gain or loss" info="What you would gain or lose by closing it at the last close.">
              <Change value={position.unrealized} money /> <Change value={position.unrealizedPct} />
            </Row>
            {Math.abs(position.realized) >= 0.005 ? (
              <Row label="Realized so far">
                <Change value={position.realized} money />
              </Row>
            ) : null}
          </dl>
        </section>
      ) : null}

      <section className="pb-3">
        <PaneHead title="Key statistics" />
        {quote?.low_52w != null && quote.high_52w != null && quote.last != null ? (
          <div className="px-4 pb-2">
            <div className="text-[13px] text-ink-muted">52-week range</div>
            <div className="relative my-2.5 h-1 rounded-full bg-line">
              <span
                aria-hidden="true"
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink"
                style={{ left: `${rangePosition(quote.last, quote.low_52w, quote.high_52w) * 100}%` }}
              />
            </div>
            <div className="num flex justify-between text-[13px] font-medium text-ink">
              <span>
                <span className="sr-only">Low </span>
                {priceText(quote.low_52w)}
              </span>
              <span>
                <span className="sr-only">High </span>
                {priceText(quote.high_52w)}
              </span>
            </div>
          </div>
        ) : null}
        <dl className="px-4">
          <Row label="Dividend yield" info="The past year's dividends divided by the price.">
            {quote?.dividend_yield ? percentText(quote.dividend_yield) : "None"}
          </Row>
          <Row label="Prices as of">{model.asOf ? formatGameDate(model.asOf) : "—"}</Row>
        </dl>
      </section>

      <section className="pb-4">
        <PaneHead title="About" />
        <p className="px-4 text-[13px] leading-5 text-ink-muted">{listing.about}</p>
      </section>

      <MarketNews model={model} onOpen={() => actions.log("news_view", { slot, from: "stock" })} />
    </div>
  );
}

/** Recent headlines, closed until the student asks for them (the log counts each look). */
export function MarketNews({ model, onOpen }: { model: TradingModel; onOpen: () => void }) {
  const headlines = [...model.periods].reverse().flatMap((p) => p.headlines).slice(0, 4);
  if (headlines.length === 0) return null;
  return (
    <details
      className="group"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) onOpen();
      }}
    >
      <summary className="focus-inset flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-ink hover:bg-paper-2 [&::-webkit-details-marker]:hidden">
        Market news
        <ChevronDown
          aria-hidden="true"
          className="text-ink-muted transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <ul className="space-y-3 px-4 pb-4 pt-1">
        {headlines.map((h, i) => (
          <li key={i} className="text-[13px] leading-5 text-ink">
            <span className="num block text-xs text-ink-subtle">{formatGameMonth(h.y, h.m)}</span>
            {h.text}
          </li>
        ))}
      </ul>
    </details>
  );
}
