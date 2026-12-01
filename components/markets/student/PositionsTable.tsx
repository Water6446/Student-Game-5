"use client";

import { clsx } from "@/components/clsx";
import { Change, Empty, Tag, TD, TD_NUM, TH, TH_NUM } from "@/components/markets/ui";
import { periodNoun } from "@/lib/markets/clock";
import { centsText, percentText, priceText, sharesText } from "@/lib/markets/format";
import { accountShare, type PositionView } from "@/lib/markets/trading/view";
import type { TradingModel } from "./model";

// The dock is as wide as the window less its side panes, so the less important
// columns come in as the window grows.
const FROM_XL = "hidden xl:table-cell";
const FROM_WIDE = "hidden min-[1440px]:table-cell";

/**
 * The desk's holdings: one line each with its price, size, cost, value and
 * gain or loss, then cash and the account's total. A line opens its stock.
 */
export function PositionsTable({
  model,
  selected,
  onOpen,
}: {
  model: TradingModel;
  selected: number | null;
  onOpen: (p: PositionView) => void;
}) {
  const { account, positions } = model;
  const noun = periodNoun(model.cfg.period);
  const changes = new Map(model.listings.map((l) => [l.slot, l.quote?.change ?? null]));
  const share = (v: number) => {
    const s = accountShare(v, account.nlv);
    return s == null ? "—" : percentText(s, 1).replace("-", "−");
  };
  const unrealized = positions.reduce((s, p) => s + p.unrealized, 0);

  if (positions.length === 0) {
    return (
      <Empty>
        No positions yet. Your {centsText(account.cash)} is all in cash: pick a stock from the market to start.
      </Empty>
    );
  }

  return (
    <table className="w-full border-collapse">
      <thead>
        <tr>
          <th scope="col" className={TH}>
            Symbol
          </th>
          <th scope="col" className={clsx(TH_NUM, FROM_XL)}>
            Last price
          </th>
          <th scope="col" className={clsx(TH_NUM, FROM_WIDE)}>
            {model.changeBasis === "year" ? "Past year" : `Last ${noun.toLowerCase()}`}
          </th>
          <th scope="col" className={TH_NUM}>
            Shares
          </th>
          <th scope="col" className={clsx(TH_NUM, FROM_XL)}>
            Avg cost
          </th>
          <th scope="col" className={TH_NUM}>
            Value
          </th>
          <th scope="col" className={clsx(TH_NUM, FROM_WIDE)}>
            % of account
          </th>
          <th scope="col" className={TH_NUM}>
            Gain or loss
          </th>
        </tr>
      </thead>
      <tbody>
        {positions.map((p) => (
          <tr
            key={p.slot}
            onClick={() => onOpen(p)}
            className={clsx(
              "cursor-pointer border-b-hair border-line transition-colors",
              p.slot === selected ? "bg-play-soft" : "hover:bg-paper-2",
            )}
          >
            <td className={clsx(TD, "max-w-0 w-[26%]")}>
              {/* the row's keyboard target; its click reaches the row */}
              <button
                type="button"
                aria-current={p.slot === selected ? "true" : undefined}
                className="focus-inset flex w-full min-w-0 items-center gap-2 rounded text-left"
              >
                <span className="font-semibold">{p.ticker}</span>
                {p.quantity < 0 ? <Tag tone="loss">Short</Tag> : null}
                <span className="truncate text-ink-muted">{p.name}</span>
              </button>
            </td>
            <td className={clsx(TD_NUM, FROM_XL)}>{priceText(p.last)}</td>
            <td className={clsx(TD_NUM, FROM_WIDE)}>
              <Change value={changes.get(p.slot)} />
            </td>
            <td className={TD_NUM}>{sharesText(p.quantity)}</td>
            <td className={clsx(TD_NUM, FROM_XL)}>{priceText(p.averageCost)}</td>
            <td className={clsx(TD_NUM, "font-medium")}>{centsText(p.value)}</td>
            <td className={clsx(TD_NUM, FROM_WIDE)}>{share(p.value)}</td>
            <td className={TD_NUM}>
              <Change value={p.unrealized} money className="font-medium" />{" "}
              <Change value={p.unrealizedPct} className="hidden min-[1440px]:inline-flex" />
            </td>
          </tr>
        ))}
        <tr className="border-b-hair border-line">
          <th scope="row" className={clsx(TD, "text-left font-medium text-ink-muted")}>
            {account.cash < 0 ? "Margin loan" : "Cash"}
          </th>
          <td className={clsx(TD, FROM_XL)} />
          <td className={clsx(TD, FROM_WIDE)} />
          <td className={TD} />
          <td className={clsx(TD, FROM_XL)} />
          <td className={clsx(TD_NUM, "font-medium")}>{centsText(account.cash)}</td>
          <td className={clsx(TD_NUM, FROM_WIDE)}>{share(account.cash)}</td>
          <td className={TD} />
        </tr>
        <tr>
          <th scope="row" className={clsx(TD, "text-left font-semibold")}>
            Account total
          </th>
          <td className={clsx(TD, FROM_XL)} />
          <td className={clsx(TD, FROM_WIDE)} />
          <td className={TD} />
          <td className={clsx(TD, FROM_XL)} />
          <td className={clsx(TD_NUM, "font-semibold")}>{centsText(account.nlv)}</td>
          <td className={clsx(TD_NUM, FROM_WIDE)} />
          <td className={TD_NUM}>
            <Change value={unrealized} money className="font-semibold" />
          </td>
        </tr>
      </tbody>
    </table>
  );
}
