"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "@/components/clsx";
import { AppBar } from "@/components/markets/AppBar";
import { RoundMeter } from "@/components/markets/RoundMeter";
import { Sparkline } from "@/components/markets/Sparkline";
import { Change, Empty, MarketStatus, PaneHead, Tabs } from "@/components/markets/ui";
import { useCountdown } from "@/components/markets/use-countdown";
import { periodNoun } from "@/lib/markets/clock";
import { centsText } from "@/lib/markets/format";
import { accountSeries, downsample } from "@/lib/markets/trading/view";
import {
  AccountPanel,
  AccountSummary,
  ConsentStatus,
  FrozenNotice,
  hasStandings,
  StandingsTable,
} from "./AccountPanel";
import { InstrumentDetails, MarketNews } from "./InstrumentDetails";
import { MarketList } from "./MarketList";
import type { TradingActions, TradingModel } from "./model";
import { OrdersTable } from "./OrdersList";
import { PositionsTable } from "./PositionsTable";
import { QuotePanel } from "./QuotePanel";
import { phaseLine } from "./shared";
import { TicketDock } from "./TradeTicket";

type DockTab = "positions" | "orders" | "standings";

/**
 * The desktop layout (1024px and up): one screen that fills the window, with
 * panes that scroll on their own. The account and the market are on the left,
 * the chart is in the middle over the positions, orders and standings, and the
 * order ticket and the details are on the right. Picking a stock anywhere
 * changes the chart, the ticket and the details together; nothing is picked
 * until the student picks it, so the layout never suggests a stock.
 */
export function Workspace({
  model,
  actions,
  stock,
  onOpenStock,
  onCloseStock,
  onReviewConsent,
}: {
  model: TradingModel;
  actions: TradingActions;
  stock: number | null;
  onOpenStock: (slot: number, from: string) => void;
  onCloseStock: () => void;
  onReviewConsent: () => void;
}) {
  const log = actions.log;
  useEffect(() => {
    log("screen_view", { screen: "workspace", layout: "desk" });
  }, [log]);

  // Another stock starts its details from the top.
  const side = useRef<HTMLElement>(null);
  useEffect(() => {
    side.current?.scrollTo({ top: 0 });
  }, [stock]);

  return (
    <div
      className="flex min-h-[600px] flex-col"
      style={{ height: "calc(100dvh - var(--desk-top, 0px))" }}
    >
      <WorkspaceBar model={model} />
      <div className="grid min-h-0 flex-1 grid-cols-[264px_minmax(0,1fr)_316px] gap-px bg-line xl:grid-cols-[288px_minmax(0,1fr)_336px] 2xl:grid-cols-[336px_minmax(0,1fr)_368px]">
        <aside aria-label="Account and market" className="flex min-h-0 flex-col bg-surface">
          <AccountTile
            model={model}
            active={stock == null}
            onOpen={() => {
              log("screen_view", { screen: "account", layout: "desk" });
              if (stock != null) onCloseStock();
            }}
          />
          <MarketList
            model={model}
            actions={actions}
            layout="desk"
            selected={stock}
            onOpenStock={onOpenStock}
          />
        </aside>

        {/* minmax(0,1fr): a table too wide for its pane scrolls there, not under the side pane */}
        <main className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1.8fr)_minmax(190px,1fr)] gap-px">
          <div className="min-h-0 overflow-hidden bg-surface">
            {stock != null ? (
              <QuotePanel slot={stock} model={model} actions={actions} layout="desk" />
            ) : (
              <AccountPanel model={model} actions={actions} layout="desk" />
            )}
          </div>
          <Dock model={model} actions={actions} stock={stock} onOpenStock={onOpenStock} />
        </main>

        <aside
          ref={side}
          aria-label={stock != null ? "Order ticket and details" : "Account summary"}
          className="pane-scroll min-h-0 bg-surface"
        >
          <FrozenNotice model={model} className="m-4" />
          {stock != null ? (
            <>
              <TicketDock slot={stock} model={model} actions={actions} />
              <div className="border-t-hair border-line">
                <InstrumentDetails key={stock} slot={stock} model={model} actions={actions} />
              </div>
            </>
          ) : (
            <div className="divide-y-hair divide-line">
              <section className="pb-4">
                <PaneHead title="Trade" />
                <p className="px-4 text-[13px] leading-5 text-ink-muted">
                  Pick a stock from the market to see its chart and trade it.
                </p>
              </section>
              <AccountSummary model={model} />
              <MarketNews model={model} onOpen={() => log("news_view", { slot: null, from: "account" })} />
              <ConsentStatus model={model} onReview={onReviewConsent} />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function WorkspaceBar({ model }: { model: TradingModel }) {
  const secs = useCountdown(model.phase === "open" ? model.closesAt : null);
  const line = phaseLine(model);
  const { account } = model;
  return (
    <AppBar
      end={
        <>
          <dl className="text-right">
            <dt className="text-xs leading-4 text-ink-muted">{account.borrowing ? "Cash to spend" : "Buying power"}</dt>
            <dd className="num text-[13px] font-semibold leading-4 text-ink">
              {centsText(account.borrowing ? account.cashToSpend : account.buyingPower)}
            </dd>
          </dl>
          <span className="ml-3 max-w-[10rem] truncate border-l-hair border-line pl-4 pr-1 text-[13px] font-medium text-ink">
            {model.me.name}
          </span>
        </>
      }
    >
      <span aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />
      <RoundMeter cfg={model.cfg} round={model.round} phase={model.phase} className="shrink-0" />
      <MarketStatus phase={model.phase} secs={secs} className="ml-2" />
      {line ? <p className="hidden min-w-0 truncate text-[13px] text-ink-muted xl:block">{line}</p> : null}
    </AppBar>
  );
}

/** The account at a glance, and the way back to its chart. */
function AccountTile({ model, active, onOpen }: { model: TradingModel; active: boolean; onOpen: () => void }) {
  const { account, accountRounds } = model;
  const spark = useMemo(
    () =>
      downsample(
        accountSeries(accountRounds, account.startingCash).map((p) => p.value),
        60,
      ),
    [accountRounds, account.startingCash],
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? "true" : undefined}
      className={clsx(
        "focus-inset flex shrink-0 items-center gap-3 border-b-hair border-line px-4 py-3 text-left transition-colors",
        active ? "bg-play-soft shadow-[inset_3px_0_0_rgb(var(--play))]" : "hover:bg-paper-2",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-ink-muted">Your account</span>
        <span className="num block truncate text-lg font-semibold leading-6 text-ink">{centsText(account.nlv)}</span>
        {accountRounds.length > 0 ? (
          <span className="block text-xs">
            <Change value={account.change} money className="font-medium" />{" "}
            <Change value={account.changePct} className="font-medium" />
          </span>
        ) : null}
      </span>
      {accountRounds.length > 0 ? <Sparkline values={spark} label="Since the start" /> : null}
    </button>
  );
}

const DOCK_PANEL = "dock-panel";

/** Positions, orders and standings in tabs under the chart. */
function Dock({
  model,
  actions,
  stock,
  onOpenStock,
}: {
  model: TradingModel;
  actions: TradingActions;
  stock: number | null;
  onOpenStock: (slot: number, from: string) => void;
}) {
  const [tab, setTab] = useState<DockTab>("positions");
  const openOrders = model.orders.filter((o) => o.status === "open").length;
  const noun = periodNoun(model.cfg.period).toLowerCase();

  function pick(next: DockTab) {
    if (next === tab) return;
    setTab(next);
    actions.log("screen_view", { screen: next, layout: "desk" });
    if (next === "orders") actions.log("orders_view", { open: openOrders });
    if (next === "standings" && hasStandings(model)) {
      actions.log("leaderboard_view", { rank: model.standings?.find((r) => r.is_me)?.rank ?? null });
    }
  }

  return (
    <section aria-label="Positions, orders and standings" className="flex min-h-0 flex-col bg-surface">
      <Tabs<DockTab>
        label="Positions, orders and standings"
        panelId={DOCK_PANEL}
        className="shrink-0 border-b-hair border-line px-4 xl:px-5"
        value={tab}
        onChange={pick}
        tabs={[
          { value: "positions", label: "Positions", count: model.positions.length },
          { value: "orders", label: "Orders", count: openOrders },
          { value: "standings", label: "Standings" },
        ]}
      />
      <div
        id={DOCK_PANEL}
        role="tabpanel"
        aria-labelledby={`${DOCK_PANEL}-${tab}`}
        tabIndex={0}
        className="pane-scroll focus-inset min-h-0 flex-1"
      >
        {tab === "positions" ? (
          <PositionsTable
            model={model}
            selected={stock}
            onOpen={(p) => {
              actions.log("position_view", { slot: p.slot, qty: p.quantity, unrealized: Math.round(p.unrealized) });
              onOpenStock(p.slot, "position");
            }}
          />
        ) : tab === "orders" ? (
          <OrdersTable
            model={model}
            actions={actions}
            selected={stock}
            onOpen={(slot) => onOpenStock(slot, "orders")}
          />
        ) : hasStandings(model) ? (
          <StandingsTable model={model} />
        ) : (
          <Empty>Standings start after the first {noun} plays out.</Empty>
        )}
      </div>
    </section>
  );
}
