"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clsx } from "@/components/clsx";
import { Hourglass, Search } from "@/components/icons";
import { useToast } from "@/components/Toast";
import { Sparkline } from "@/components/markets/Sparkline";
import { Btn, Change, DeskInput, Options, Skel, Switcher } from "@/components/markets/ui";
import { useCountdown } from "@/components/markets/use-countdown";
import { formatGameDate, periodNoun } from "@/lib/markets/clock";
import { centsText, orderSummary, priceText } from "@/lib/markets/format";
import { loanCovered, orderLoan } from "@/lib/markets/trading/loan";
import { checkOrder, marginParams } from "@/lib/markets/trading/orders";
import { decisionContext, quickBuyAmounts, type ScreenLayout } from "@/lib/markets/trading/context";
import {
  moversOf,
  searchListings,
  sortListings,
  trendOf,
  type Listing,
  type MarketSort,
} from "@/lib/markets/trading/view";
import { cooldownEndsAt } from "@/lib/research/friction";
import { LoanDialog } from "./LoanDialog";
import type { TradingActions, TradingModel } from "./model";
import { capitalize, newOrderRef } from "./shared";

const SORTS: readonly { value: MarketSort; label: string }[] = [
  { value: "name", label: "A–Z" },
  { value: "gainers", label: "Gainers" },
  { value: "losers", label: "Losers" },
];

const wholeDollars = (n: number) => "$" + n.toLocaleString("en-US");

/**
 * Every company and the index fund at the last close: a year's line, the price
 * and the change, with a search box and a sort. On a phone it is the Market
 * tab; on the desk it is the pane beside the chart, its controls pinned and
 * the rows scrolling, and "/" jumps to the search box. The biggest movers and
 * what the class is buying show only where their knobs are on. With the
 * one_tap_buy knob every row gets a Buy button that places a market order for
 * the chosen amount straight away, with no ticket (the low friction profile).
 * Only an order that needs a loan stops first, for the loan popup.
 */
export function MarketList({
  model,
  actions,
  layout,
  selected = null,
  onOpenStock,
}: {
  model: TradingModel;
  actions: TradingActions;
  layout: ScreenLayout;
  /** the instrument open beside the list (desk) */
  selected?: number | null;
  onOpenStock: (slot: number, from: "market" | "search") => void;
}) {
  const desk = layout === "desk";
  const [sort, setSort] = useState<MarketSort>("name");
  const [query, setQuery] = useState("");
  const quick = useQuickBuy(model, actions, layout);
  const over =
    model.changeBasis === "year" ? "Past year" : `Last ${periodNoun(model.cfg.period).toLowerCase()}`;
  const searching = query.trim() !== "";

  const index = model.listings.find((l) => l.kind === "index_fund") ?? null;
  const equities = useMemo(
    () => sortListings(model.listings.filter((l) => l.kind === "equity"), sort),
    [model.listings, sort],
  );
  const found = useMemo(
    () => searchListings(index ? [index, ...equities] : equities, query),
    [index, equities, query],
  );
  const movers = useMemo(() => moversOf(model.listings), [model.listings]);
  const bySlot = new Map(model.listings.map((l) => [l.slot, l]));
  const from = searching ? "search" : "market";

  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!desk) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desk]);

  const row = (l: Listing) => (
    <li key={l.slot}>
      <ListingRow
        l={l}
        trend={l.quote ? trendOf(l.quote, model.changeBasis, model.cfg.period) : null}
        over={over}
        desk={desk}
        selected={l.slot === selected}
        quick={quick.on ? quick : null}
        onOpen={() => onOpenStock(l.slot, from)}
      />
    </li>
  );

  return (
    <div className={clsx(desk ? "flex min-h-0 flex-1 flex-col" : "pt-4")}>
      <div className={clsx("px-4", desk ? "pb-2 pt-3" : "pb-3")}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          {desk ? (
            <h2 className="text-sm text-ink">Market</h2>
          ) : (
            <h1 className="text-2xl text-ink">Market</h1>
          )}
          <span className="num text-xs text-ink-subtle">
            {model.asOf ? `Close, ${formatGameDate(model.asOf)}` : "Closing prices"}
          </span>
        </div>
        <DeskInput
          ref={input}
          type="search"
          icon={<Search aria-hidden="true" />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && searching && found.length > 0) onOpenStock(found[0].slot, "search");
            if (e.key === "Escape") {
              if (query) setQuery("");
              else e.currentTarget.blur();
            }
          }}
          placeholder="Find a stock"
          aria-label="Find a stock by ticker, name or sector"
          aria-keyshortcuts={desk ? "/" : undefined}
          suffix={desk && !searching ? "/" : undefined}
          autoComplete="off"
          spellCheck={false}
          wrapperClassName="mt-2"
          className="[&::-webkit-search-cancel-button]:appearance-none"
        />
        {quick.on ? <QuickBuyBar quick={quick} /> : null}
        <div className="-mx-1 mt-1.5 flex items-center justify-between gap-2">
          <Options label="Sort companies" value={sort} onChange={setSort} options={SORTS} />
          <span className="pr-1 text-right text-xs text-ink-subtle">
            {over}
          </span>
        </div>
      </div>

      <div className={clsx("border-t-hair border-line", desk && "pane-scroll min-h-0 flex-1")}>
        {!model.ready ? (
          <div role="status" aria-label="Loading the market" className="space-y-2 p-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skel key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : searching ? (
          found.length > 0 ? (
            <ul className="divide-y-hair divide-line">{found.map(row)}</ul>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-ink-muted">No stock matches “{query.trim()}”.</p>
          )
        ) : (
          <>
            {index ? <ul className="border-b-hair border-line">{row(index)}</ul> : null}

            {model.knobs.show_movers && (movers.up.length > 0 || movers.down.length > 0) ? (
              <section className="border-b-hair border-line px-4 py-3">
                <h3 className="text-xs text-ink-muted">Biggest moves</h3>
                <div className="-mx-2 mt-1 grid grid-cols-2 gap-x-1">
                  <MoverColumn title="Up" rows={movers.up} onOpen={(slot) => onOpenStock(slot, "market")} />
                  <MoverColumn title="Down" rows={movers.down} onOpen={(slot) => onOpenStock(slot, "market")} />
                </div>
              </section>
            ) : null}

            {model.knobs.show_class_popular && model.phase === "open" && model.activity?.most_bought.length ? (
              <section className="border-b-hair border-line px-4 py-3">
                <h3 className="text-xs text-ink-muted">Your class is buying</h3>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {model.activity.most_bought.map((m) => {
                    const l = bySlot.get(m.slot);
                    return l ? (
                      <li key={m.slot}>
                        <Btn variant="quiet" size="sm" onClick={() => onOpenStock(m.slot, "market")}>
                          {l.ticker}
                          <span className="num font-medium text-ink-muted">
                            {m.players}
                            <span className="sr-only"> students</span>
                          </span>
                        </Btn>
                      </li>
                    ) : null;
                  })}
                </ul>
              </section>
            ) : null}

            <ul className="divide-y-hair divide-line">{equities.map(row)}</ul>
          </>
        )}
      </div>
      {quick.loanDialog}
    </div>
  );
}

function ListingRow({
  l,
  trend,
  over,
  desk,
  selected,
  quick,
  onOpen,
}: {
  l: Listing;
  trend: ReturnType<typeof trendOf> | null;
  /** what the change (and a matching line) covers */
  over: string;
  desk: boolean;
  selected: boolean;
  quick: QuickBuy | null;
  onOpen: () => void;
}) {
  const gone = l.quote?.delisted ?? false;
  const buyable = quick != null && !gone;
  return (
    // the Buy button sits beside the row's button, never inside it
    <div
      className={clsx(
        "flex items-center transition-colors",
        selected ? "bg-play-soft shadow-[inset_3px_0_0_rgb(var(--play))]" : "hover:bg-paper-2",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-current={selected ? "true" : undefined}
        className={clsx(
          "focus-inset flex w-full min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left",
          buyable ? "pr-2" : "pr-4",
          desk ? "min-h-[48px]" : "min-h-[60px]",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className={clsx("block font-semibold leading-5 text-ink", desk ? "text-[13px]" : "text-[15px]")}>
            {l.ticker}
          </span>
          <span className={clsx("block truncate text-ink-muted", desk ? "text-xs" : "text-[13px]")}>
            {gone ? "No longer trades" : l.name}
          </span>
        </span>
        {gone ? null : (
          <Sparkline
            values={trend?.values ?? []}
            plain={!trend?.matches}
            label={trend?.matches ? over : "Past year"}
            className={clsx(desk ? "!h-6 !w-14" : "w-16 sm:w-28", buyable && desk && "hidden 2xl:block")}
          />
        )}
        <span className={clsx("flex shrink-0 flex-col items-end", desk ? "min-w-[4.25rem]" : "min-w-[5rem]")}>
          <span className={clsx("num font-semibold leading-5 text-ink", desk ? "text-[13px]" : "text-[15px]")}>
            {priceText(l.quote?.last)}
          </span>
          {gone ? null : (
            <Change value={l.quote?.change} className={clsx("font-medium", desk ? "text-xs" : "text-[13px]")} />
          )}
        </span>
      </button>
      {buyable ? (
        <span className="shrink-0 pr-3">
          <QuickBuyButton quick={quick} l={l} />
        </span>
      ) : null}
    </div>
  );
}

function MoverColumn({ title, rows, onOpen }: { title: string; rows: Listing[]; onOpen: (slot: number) => void }) {
  return (
    <div className="min-w-0">
      <h4 className="sr-only">{title}</h4>
      {rows.length === 0 ? (
        <p className="px-2 py-1 text-xs text-ink-subtle">None {title.toLowerCase()}</p>
      ) : (
        <ul>
          {rows.map((l) => (
            <li key={l.slot}>
              <button
                type="button"
                onClick={() => onOpen(l.slot)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-md px-2 text-left text-[13px] transition-colors hover:bg-paper-2 lg:min-h-[28px] lg:text-xs"
              >
                <span className="font-semibold text-ink">{l.ticker}</span>
                <Change value={l.quote?.change} className="font-medium" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- one-tap Buy ------------------------------------------------------------------

interface QuickBuy {
  on: boolean;
  amounts: number[];
  amount: number;
  setAmount: (n: number) => void;
  busy: number | null;
  coolSecs: number;
  buy: (l: Listing) => void;
  loanDialog: ReactNode;
}

/**
 * A market buy for a preset dollar amount, checked by the same place_order
 * mirror as the ticket and carrying the same decision context (from:
 * "quick_buy"). The cooldown still applies (the server enforces it), and so
 * does the loan popup.
 */
function useQuickBuy(model: TradingModel, actions: TradingActions, layout: ScreenLayout): QuickBuy {
  const { cfg, knobs, account } = model;
  const toast = useToast();
  const amounts = useMemo(() => quickBuyAmounts(cfg.starting_wealth), [cfg.starting_wealth]);
  const [amount, setAmount] = useState(() => amounts[Math.min(1, amounts.length - 1)]);
  const [busy, setBusy] = useState<number | null>(null);
  const coolSecs = useCountdown(cooldownEndsAt(model.lastOrderAt, knobs.cooldown_seconds)) ?? 0;
  const on = knobs.one_tap_buy && model.phase === "open" && model.ready && !account.frozen;

  /** What the server would say about this buy, and the loan it would need. */
  function look(l: Listing, notional: number) {
    const last = l.quote?.last ?? 0;
    const params = marginParams(cfg);
    const draft = { side: "buy", type: "market", notional } as const;
    const check = checkOrder(draft, {
      last,
      position: model.positions.find((p) => p.slot === l.slot)?.quantity ?? 0,
      pendingClose: 0,
      marks: {
        lmv: account.longValue,
        smv: account.shortValue,
        equity: account.cash + account.longValue - account.shortValue,
      },
      openReserves: account.reserved,
      params,
      shortingEnabled: cfg.shorting_enabled,
      frozen: account.frozen,
    });
    return { check, loan: check.ok ? orderLoan(account.projected, draft, last, params) : null };
  }

  // the buy waiting on the loan popup, which keeps up with the account
  const [asking, setAsking] = useState<{ slot: number; amount: number } | null>(null);
  const askedFor = asking ? model.listings.find((l) => l.slot === asking.slot) ?? null : null;
  const loan = on && asking && askedFor ? look(askedFor, asking.amount).loan : null;
  useEffect(() => {
    if (asking && !loan) setAsking(null);
  }, [asking, loan]);

  function buy(l: Listing) {
    void send(l, amount, null);
  }

  async function send(l: Listing, amount: number, agreed: { borrow: number; ms: number } | null) {
    if (busy != null) return;
    if (coolSecs > 0) {
      actions.log("cooldown_blocked", { slot: l.slot, seconds: coolSecs, where: "quick_buy" });
      toast(`Next order in ${coolSecs} s`, { tone: "info" });
      return;
    }
    const last = l.quote?.last ?? 0;
    const position = model.positions.find((p) => p.slot === l.slot);
    const { check, loan: needed } = look(l, amount);
    if (!check.ok) {
      actions.log("order_failed", { slot: l.slot, reason: check.reason.slice(0, 200), from: "quick_buy" });
      toast(capitalize(check.reason), { tone: "error" });
      return;
    }
    if (!loanCovered(needed, agreed?.borrow ?? null)) {
      setAsking({ slot: l.slot, amount });
      return;
    }
    setBusy(l.slot);
    actions.log("quick_buy", { slot: l.slot, amount });
    const me = model.standings?.find((r) => r.is_me);
    const err = await actions.placeOrder(
      {
        slot: l.slot,
        side: "buy",
        order_type: "market",
        quantity: null,
        notional: amount,
        limit_price: null,
        stop_price: null,
        tif: "round",
        client_ref: newOrderRef(),
      },
      decisionContext({
        from: "quick_buy",
        layout,
        ticketMs: null,
        reviewMs: null,
        chips: [],
        mode: "dollars",
        round: model.round,
        secondsLeft: null,
        nlv: account.nlv,
        cash: account.cash,
        cashToSpend: account.cashToSpend,
        buyingPower: account.buyingPower,
        position: position?.quantity ?? 0,
        unrealized: position?.unrealized ?? 0,
        holdings: model.positions.length,
        last,
        change: l.quote?.change ?? null,
        changeBasis: model.changeBasis,
        rank: me?.rank ?? null,
        classSize: model.standings?.length ?? null,
        frozen: account.frozen,
        risk: needed ? "margin" : null,
        riskMs: agreed?.ms ?? null,
        borrow: needed?.borrowed ?? null,
      }),
    );
    setBusy(null);
    if (err) {
      actions.log("order_failed", { slot: l.slot, reason: err.slice(0, 200), from: "quick_buy" });
      toast(capitalize(err), { tone: "error" });
      return;
    }
    actions.log("order_placed", { slot: l.slot, side: "buy", type: "market", from: "quick_buy" });
    toast(`Order placed: Buy ${centsText(amount)} of ${l.ticker}`, { tone: "success" });
  }

  const loanDialog =
    asking && askedFor && loan ? (
      <LoanDialog
        step="place"
        plan={loan}
        cfg={cfg}
        summary={orderSummary(
          {
            side: "buy",
            order_type: "market",
            quantity: null,
            notional: asking.amount,
            limit_price: null,
            stop_price: null,
          },
          askedFor.ticker,
        )}
        afterOpenOrders={account.projected.cash !== account.balances.cash}
        blocked={coolSecs > 0 ? `Next order in ${coolSecs} s` : null}
        detail={{ slot: asking.slot, from: "quick_buy" }}
        log={actions.log}
        onAgree={(agreed) => {
          setAsking(null);
          void send(askedFor, asking.amount, agreed);
        }}
        onBack={() => setAsking(null)}
      />
    ) : null;

  return { on, amounts, amount, setAmount, busy, coolSecs, buy, loanDialog };
}

function QuickBuyBar({ quick }: { quick: QuickBuy }) {
  return (
    <div className="mt-2">
      <div className="mb-1 flex items-center justify-between gap-3 text-xs text-ink-muted">
        <span>One-tap Buy amount</span>
        {quick.coolSecs > 0 ? (
          <span className="num inline-flex items-center gap-1 font-medium text-ink">
            <Hourglass aria-hidden="true" /> {quick.coolSecs} s
          </span>
        ) : null}
      </div>
      <Switcher
        label="One-tap Buy amount"
        value={String(quick.amount)}
        onChange={(v) => quick.setAmount(Number(v))}
        options={quick.amounts.map((a) => ({ value: String(a), label: wholeDollars(a) }))}
      />
    </div>
  );
}

function QuickBuyButton({ quick, l }: { quick: QuickBuy; l: Listing }) {
  return (
    <Btn
      variant="buy"
      size="sm"
      className="min-w-[3.5rem]"
      onClick={() => quick.buy(l)}
      disabled={quick.busy != null}
      aria-label={`Buy ${centsText(quick.amount)} of ${l.ticker}`}
    >
      {quick.busy === l.slot ? "…" : "Buy"}
    </Btn>
  );
}
