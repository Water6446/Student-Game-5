"use client";

import { useEffect, useState, type ReactNode } from "react";
import { clsx } from "@/components/clsx";
import { ChartLine, ChevronDown, ChevronRight, ListChecks, Wallet } from "@/components/icons";
import { PositionRow } from "@/components/markets/rows";
import { Btn, Empty, Pane, PaneHead } from "@/components/markets/ui";
import {
  AccountPanel,
  AccountSummary,
  ConsentStatus,
  FrozenNotice,
  hasStandings,
  StandingsTable,
} from "./AccountPanel";
import { MarketList } from "./MarketList";
import type { TradingActions, TradingModel } from "./model";
import { OrdersList } from "./OrdersList";
import { PhoneBar } from "./PhoneBar";
import { phaseLine } from "./shared";
import { StockPage } from "./StockPage";
import { TicketSheet, type TicketRequest } from "./TradeTicket";

export type PhoneTab = "home" | "market" | "orders";

/** A full-bleed band on a phone, a card on a tablet. */
const BAND = "max-sm:rounded-none max-sm:border-x-0";

/**
 * The phone and tablet layout (below 1024px): three tabs (the account, the
 * market, orders), a stock page that opens over them, and the trade ticket as
 * a bottom sheet.
 */
export function PhoneApp({
  model,
  actions,
  tab,
  onTab,
  stock,
  onOpenStock,
  onCloseStock,
  onReviewConsent,
}: {
  model: TradingModel;
  actions: TradingActions;
  tab: PhoneTab;
  onTab: (t: PhoneTab) => void;
  stock: number | null;
  onOpenStock: (slot: number, from: string) => void;
  onCloseStock: () => void;
  onReviewConsent: () => void;
}) {
  const { phase, round } = model;
  const log = actions.log;
  const [ticket, setTicket] = useState<TicketRequest | null>(null);
  const openOrders = model.orders.filter((o) => o.status === "open").length;

  useEffect(() => {
    log("screen_view", { screen: tab, layout: "phone" });
    if (tab === "orders") log("orders_view", { open: openOrders });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, tab]);

  // Leaving the stock page, or the round closing, closes the ticket over it.
  useEffect(() => setTicket(null), [stock]);
  useEffect(() => {
    if (phase !== "open") setTicket(null);
  }, [phase]);

  // Toasts sit above the pinned tab bar and Buy/Sell bar, not on them.
  useEffect(() => {
    const el = document.documentElement;
    el.style.setProperty("--toast-offset", "5rem");
    return () => {
      el.style.removeProperty("--toast-offset");
    };
  }, []);

  // Nothing behind an overlay scrolls.
  const overlay = stock != null || ticket != null;
  useEffect(() => {
    if (!overlay) return;
    const el = document.documentElement;
    const prev = el.style.overflow;
    el.style.overflow = "hidden";
    return () => {
      el.style.overflow = prev;
    };
  }, [overlay]);

  return (
    <div className="min-h-dvh pb-24">
      {/* invisible, not unmounted, under the stock page: it keeps its scroll
          position and leaves the tab order */}
      <div className={clsx(stock != null && "invisible")}>
        <PhoneBar model={model} />
        <main className="mx-auto max-w-2xl space-y-2 pb-6 sm:space-y-4 sm:px-4 sm:pt-4">
          {tab === "home" ? (
            <Home
              model={model}
              actions={actions}
              openOrders={openOrders}
              onOpenStock={(slot) => onOpenStock(slot, "position")}
              onTab={onTab}
              onReviewConsent={onReviewConsent}
            />
          ) : tab === "market" ? (
            <Pane className={BAND}>
              <MarketList model={model} actions={actions} layout="phone" onOpenStock={onOpenStock} />
            </Pane>
          ) : (
            <OrdersList model={model} actions={actions} />
          )}
        </main>
        <nav
          aria-label="Trading"
          className="fixed inset-x-0 bottom-0 z-30 border-t-hair border-line bg-surface pb-[env(safe-area-inset-bottom)]"
        >
          <div className="mx-auto grid max-w-2xl grid-cols-3">
            <TabButton icon={<Wallet />} label="Account" active={tab === "home"} onClick={() => onTab("home")} />
            <TabButton icon={<ChartLine />} label="Market" active={tab === "market"} onClick={() => onTab("market")} />
            <TabButton
              icon={<ListChecks />}
              label="Orders"
              badge={openOrders > 0 ? openOrders : null}
              active={tab === "orders"}
              onClick={() => onTab("orders")}
            />
          </div>
        </nav>
      </div>

      {stock != null ? (
        <StockPage
          key={stock}
          slot={stock}
          model={model}
          actions={actions}
          onBack={onCloseStock}
          onTrade={(side) => setTicket({ slot: stock, side, from: "stock" })}
        />
      ) : null}

      {ticket ? (
        <TicketSheet
          key={`${ticket.slot}:${round}`}
          request={ticket}
          model={model}
          actions={actions}
          onClose={() => setTicket(null)}
        />
      ) : null}
    </div>
  );
}

function TabButton({
  icon,
  label,
  active,
  badge,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  badge?: number | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={clsx(
        "focus-inset flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors",
        active ? "text-play" : "text-ink-muted hover:text-ink",
      )}
    >
      <span className="relative text-xl">
        {icon}
        {badge != null ? (
          <span className="num absolute -right-3 -top-1 min-w-[1.125rem] rounded-full bg-play px-1 text-[11px] leading-[1.125rem] text-on-fill">
            {badge}
            <span className="sr-only"> open</span>
          </span>
        ) : null}
      </span>
      {label}
    </button>
  );
}

/** The account tab: value and chart, positions, where the money is, the ranking. */
function Home({
  model,
  actions,
  openOrders,
  onOpenStock,
  onTab,
  onReviewConsent,
}: {
  model: TradingModel;
  actions: TradingActions;
  openOrders: number;
  onOpenStock: (slot: number) => void;
  onTab: (tab: PhoneTab) => void;
  onReviewConsent: () => void;
}) {
  const line = phaseLine(model);
  const me = model.standings?.find((r) => r.is_me);
  const others = (model.standings?.length ?? 0) > 1;
  return (
    <>
      <Pane className={clsx(BAND, "max-sm:border-t-0")}>
        {line ? <p className="px-4 pt-3 text-[13px] text-ink-muted">{line}</p> : null}
        <FrozenNotice model={model} className="mx-4 mt-3" />
        <AccountPanel model={model} actions={actions} layout="phone" />
        <div className="pb-2" />
      </Pane>

      <Pane className={BAND}>
        <PaneHead
          title="Positions"
          count={model.positions.length || null}
          info="Value at the last close. Gains and losses are unrealized until you sell or cover."
        />
        {model.positions.length === 0 ? (
          <Empty
            className="pt-2"
            action={
              <Btn variant="outline" onClick={() => onTab("market")}>
                Browse the market
              </Btn>
            }
          >
            No positions yet. Everything is in cash.
          </Empty>
        ) : (
          <div className="divide-y-hair divide-line border-t-hair border-line">
            {model.positions.map((p) => (
              <PositionRow
                key={p.slot}
                p={p}
                onOpen={() => {
                  actions.log("position_view", { slot: p.slot, qty: p.quantity, unrealized: Math.round(p.unrealized) });
                  onOpenStock(p.slot);
                }}
              />
            ))}
          </div>
        )}
        {openOrders > 0 ? (
          <button
            type="button"
            onClick={() => onTab("orders")}
            className="focus-inset flex min-h-[48px] w-full items-center justify-between border-t-hair border-line px-4 text-sm font-semibold text-play hover:bg-paper-2"
          >
            {openOrders} open order{openOrders === 1 ? "" : "s"}
            <ChevronRight aria-hidden="true" />
          </button>
        ) : null}
      </Pane>

      <Pane className={BAND}>
        <AccountSummary model={model} />
      </Pane>

      {hasStandings(model) ? (
        <Pane className={BAND}>
          <PaneHead title="Standings" />
          {others && me ? (
            <details
              className="group"
              onToggle={(e) => {
                if ((e.currentTarget as HTMLDetailsElement).open) {
                  actions.log("leaderboard_view", { rank: me.rank });
                }
              }}
            >
              <summary className="focus-inset flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 border-t-hair border-line px-4 text-sm text-ink hover:bg-paper-2 [&::-webkit-details-marker]:hidden">
                <span>
                  You&apos;re <span className="num font-semibold">#{me.rank}</span> of {model.standings?.length} by
                  account value
                </span>
                <span className="flex items-center gap-1 font-semibold text-play">
                  <span className="group-open:hidden">See all</span>
                  <span className="hidden group-open:inline">Hide</span>
                  <ChevronDown
                    aria-hidden="true"
                    className="transition-transform duration-200 group-open:rotate-180"
                  />
                </span>
              </summary>
              <div className="pane-scroll max-h-96 border-t-hair border-line">
                <StandingsTable model={model} />
              </div>
            </details>
          ) : (
            <StandingsTable model={model} />
          )}
        </Pane>
      ) : null}

      {model.research.mode ? (
        <Pane className={BAND}>
          <ConsentStatus model={model} onReview={onReviewConsent} />
        </Pane>
      ) : null}
    </>
  );
}
