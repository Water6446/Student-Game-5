"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { clsx } from "@/components/clsx";
import { AlertTriangle, Clock, Hourglass, X } from "@/components/icons";
import { useToast } from "@/components/Toast";
import { Btn, DeskInput, DeskSelect, IconBtn, Notice, Row, Switcher } from "@/components/markets/ui";
import { trapTab } from "@/components/markets/trap-focus";
import { useCountdown } from "@/components/markets/use-countdown";
import { centsText, orderSummary, priceText, SIDE_TEXT, sharesText, TYPE_TEXT } from "@/lib/markets/format";
import { formatCountdown, periodNoun } from "@/lib/markets/clock";
import type { OrderSide, OrderType } from "@/lib/markets/db";
import { afterOrder, estimatedPrice, loanCovered, loanOf, orderLoan, ownCash } from "@/lib/markets/trading/loan";
import {
  buyingPower,
  checkOrder,
  freeEquity,
  marginParams,
  referencePrice,
  round6,
  SHORT_RISK,
  type OrderDraft,
} from "@/lib/markets/trading/orders";
import { decisionContext, type ScreenLayout } from "@/lib/markets/trading/context";
import { confirmationMatches, cooldownEndsAt, needsReview } from "@/lib/research/friction";
import { pendingClose, ticketSides } from "@/lib/markets/trading/view";
import { LoanDialog } from "./LoanDialog";
import type { TradingActions, TradingModel } from "./model";
import { capitalize, closedReason, newOrderRef } from "./shared";

export interface TicketRequest {
  slot: number;
  side: OrderSide;
  /** where the ticket was opened from, for the research log */
  from: "stock" | "position" | "market";
}

const TYPES: OrderType[] = ["market", "limit", "stop", "stop_limit"];
const CHIPS = [0.25, 0.5, 1] as const;

const opening = (side: OrderSide) => side === "buy" || side === "sell_short";
const buyish = (side: OrderSide) => side === "buy" || side === "buy_to_cover";

function parse(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/**
 * The order form, the same on every screen: side, order type, amount in
 * dollars or shares, limit/stop prices and how long the order lasts, with a
 * live estimate and the exact reason the server would refuse it
 * (lib/markets/trading/orders.ts mirrors place_order). The friction knobs
 * decide the amount chips, the review screen, the typed confirmation, the
 * warning before a short sale, and the wait between orders (a rule place_order
 * enforces; the ticket only counts it down). Every step is logged, and the
 * placed order carries the decision context (what the student could see when
 * they placed it).
 *
 * Borrowing is never an accident, whatever the friction: the chips on a buy
 * only spend the student's own cash, and an order that needs a loan stops at
 * the loan popup. place() checks again that the loan is the one agreed to.
 *
 * `opens` says when the ticket counts as OPENED in the research log:
 *   mount  a sheet: the tap that brought it up
 *   use    the desk's, which is always on screen: the student's first click or
 *          keystroke in it. Looking at a stock must not log a ticket.
 * From then until it goes away without an order, it is an abandoned ticket.
 */
function TicketForm({
  request,
  layout,
  opens,
  model,
  actions,
  disabledReason = null,
  onPlaced,
  onReset,
  onSide,
}: {
  request: TicketRequest;
  layout: ScreenLayout;
  opens: "mount" | "use";
  model: TradingModel;
  actions: TradingActions;
  /** shown in place of a working form */
  disabledReason?: string | null;
  onPlaced: () => void;
  /** offers Clear once the ticket is in use */
  onReset?: () => void;
  onSide?: (side: OrderSide) => void;
}) {
  const { cfg, knobs, account } = model;
  const toast = useToast();
  const uid = useId();
  const listing = model.listings.find((l) => l.slot === request.slot);
  const last = listing?.quote?.last ?? 0;
  const position = model.positions.find((p) => p.slot === request.slot);
  const qty = position?.quantity ?? 0;
  const sides = ticketSides(qty, cfg.shorting_enabled);

  const [pickedSide, setSide] = useState<OrderSide>(request.side);
  // A position can open or close under a docked ticket and change its sides.
  const side = sides.includes(pickedSide) ? pickedSide : sides[0];
  const [type, setType] = useState<OrderType>("market");
  const [mode, setMode] = useState<"dollars" | "shares">(opening(side) ? "dollars" : "shares");
  const [amountText, setAmountText] = useState("");
  const [limitText, setLimitText] = useState("");
  const [stopText, setStopText] = useState("");
  const [gtc, setGtc] = useState(false);
  const [stage, setStage] = useState<"edit" | "risk" | "review">("edit");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const secs = useCountdown(model.phase === "open" ? model.closesAt : null);
  const coolSecs = useCountdown(cooldownEndsAt(model.lastOrderAt, knobs.cooldown_seconds)) ?? 0;
  const cooling = coolSecs > 0;

  const onSideRef = useRef(onSide);
  onSideRef.current = onSide;
  useEffect(() => onSideRef.current?.(side), [side]);

  // ---- research log: when the ticket opened, what changed, how it ended ----------
  const [inUse, setInUse] = useState(false);
  const openedAt = useRef<number | null>(null);
  const reviewAt = useRef<number | null>(null);
  const confirmAt = useRef<number | null>(null);
  const shortAt = useRef<number | null>(null);
  const shortDone = useRef<{ ms: number } | null>(null);
  const [loanOpen, setLoanOpen] = useState(false);
  /** the loan agreed to for the order as it stands; editing it forgets this */
  const loanDone = useRef<{ borrow: number; ms: number } | null>(null);
  const coolLogged = useRef(false);
  const chips = useRef<string[]>([]);
  const placed = useRef(false);
  const live = useRef({ stage: "edit", side, amountText, log: actions.log });
  live.current = { stage: loanOpen ? "loan" : stage, side, amountText, log: actions.log };
  const clientRef = useRef(newOrderRef());

  const { slot, from } = request;
  const begin = useCallback(() => {
    if (openedAt.current != null) return;
    openedAt.current = Date.now();
    live.current.log("ticket_open", { slot, side: live.current.side, from, layout });
    setInUse(true);
  }, [slot, from, layout]);
  useEffect(() => {
    if (opens === "mount") begin();
    return () => {
      const started = openedAt.current;
      openedAt.current = null;
      if (started == null || placed.current) return;
      live.current.log("ticket_abandon", {
        slot,
        stage: live.current.stage,
        ms: Date.now() - started,
        had_amount: live.current.amountText.trim() !== "",
      });
    };
  }, [opens, begin, slot]);
  const beginOnUse = opens === "use" && !disabledReason ? begin : undefined;

  const change = (field: string, value: unknown) => actions.log("ticket_change", { field, value });
  useEffect(() => {
    // Not while this ticket's own order is going in (that order started the
    // wait), and not until the student has tried to use it.
    if (inUse && cooling && !coolLogged.current && !busy && !placed.current) {
      coolLogged.current = true;
      actions.log("cooldown_blocked", { slot: request.slot, seconds: coolSecs, where: "ticket" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cooling, inUse]);

  // ---- the draft and what the server would say about it -------------------------
  const amount = parse(amountText);
  const limit = type === "limit" || type === "stop_limit" ? parse(limitText) : null;
  const stop = type === "stop" || type === "stop_limit" ? parse(stopText) : null;
  const dollars = type === "market" && mode === "dollars";
  const params = marginParams(cfg);
  const marks = {
    lmv: account.longValue,
    smv: account.shortValue,
    equity: account.cash + account.longValue - account.shortValue,
  };
  const closingSide = side === "sell" || side === "buy_to_cover";
  const pending = closingSide && last > 0 ? pendingClose(model.orders, request.slot, side, last) : 0;
  const held = side === "sell" ? Math.max(qty, 0) : side === "buy_to_cover" ? Math.max(-qty, 0) : 0;
  const available = Math.max(0, round6(held - pending));

  const draft: OrderDraft = {
    side,
    type,
    quantity: dollars ? null : amount,
    notional: dollars ? amount : null,
    limit,
    stop,
  };
  const check =
    amount == null || last <= 0
      ? null
      : checkOrder(draft, {
          last,
          position: qty,
          pendingClose: pending,
          marks,
          openReserves: account.reserved,
          params,
          shortingEnabled: cfg.shorting_enabled,
          frozen: account.frozen,
        });

  const estPrice = estimatedPrice({ side, type, limit, stop }, last, cfg.spread);
  const estShares = check?.ok ? check.quantity : null;
  const bpAfter =
    check?.ok && opening(side) ? buyingPower(marks, params, account.reserved + check.reserve) : null;
  // the account once the open orders and then this one fill
  const after = check?.ok ? afterOrder(account.projected, draft, last, params) : null;
  const estTotal = after ? (after.cash - account.projected.cash) * (buyish(side) ? -1 : 1) : null;
  const loan = check?.ok && buyish(side) ? orderLoan(account.projected, draft, last, params) : null;
  useEffect(() => {
    if (loanOpen && !loan) setLoanOpen(false);
  }, [loanOpen, loan]);

  // what one "100%" chip means for the current draft: on a buy, never a loan
  const chipBase = useMemo(() => {
    if (closingSide) return available;
    if (dollars) {
      // a short sells below the last close, so the same dollars take more shares
      const most = side === "buy" ? account.cashToSpend : account.buyingPower * (1 - params.spread / 2);
      return Math.floor(most * 100) / 100;
    }
    const ref = referencePrice(side, type, last, limit, stop);
    if (!(ref > 0)) return 0;
    const free = freeEquity(marks, params, account.reserved) - params.commission;
    const allowed = free / (ref * (params.im + params.spread / 2));
    const own = side === "buy" && account.borrowing ? ownCash(account.projected, params) / estPrice : Infinity;
    const shares = Math.min(allowed, own);
    return Math.max(0, Math.floor(shares * 1e4) / 1e4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closingSide, available, dollars, account, side, type, last, limit, stop]);

  function pickChip(f: number) {
    const v = f === 1 ? chipBase : dollars ? Math.floor(chipBase * f * 100) / 100 : Math.floor(chipBase * f * 1e4) / 1e4;
    setAmountText(v > 0 ? String(v) : "");
    chips.current.push(`${Math.round(f * 100)}%`);
    change("chip", Math.round(f * 100));
  }

  const ticker = listing?.ticker ?? "";
  const summary = orderSummary(
    {
      side,
      order_type: type,
      quantity: dollars ? null : amount,
      notional: dollars ? amount : null,
      limit_price: limit,
      stop_price: stop,
    },
    ticker,
  );
  const tradingOpen = model.phase === "open" && !disabledReason;
  const canSubmit = tradingOpen && check?.ok === true && !busy && !cooling;
  const review = needsReview(knobs);
  const warnShort = knobs.risk_disclosure && side === "sell_short";
  const confirmed = !knobs.typed_confirmation || confirmationMatches(confirmText, amount);
  const noun = periodNoun(cfg.period).toLowerCase();

  // A new stage replaces the button that led to it, so focus moves to the stage.
  const stageBox = useRef<HTMLDivElement>(null);
  const lastStage = useRef(stage);
  useEffect(() => {
    if (lastStage.current === stage) return;
    lastStage.current = stage;
    stageBox.current?.focus({ preventScroll: true });
  }, [stage]);

  // edit -> (short warning or loan popup) -> (review, with the typed
  // confirmation) -> placed
  function advance() {
    if (!canSubmit) return;
    if (warnShort && shortDone.current == null) {
      shortAt.current = Date.now();
      setStage("risk");
      actions.log("risk_shown", { slot: request.slot, kind: "short" });
      return;
    }
    if (loan) {
      loanDone.current = null;
      setLoanOpen(true);
      return;
    }
    toReviewOrPlace();
  }
  function backToEdit() {
    loanDone.current = null;
    setStage("edit");
  }
  function toReviewOrPlace() {
    if (!review) {
      void place();
      return;
    }
    reviewAt.current = Date.now();
    setStage("review");
    actions.log("ticket_review", { slot: request.slot, side, type });
    if (knobs.typed_confirmation) {
      confirmAt.current = Date.now();
      setConfirmText("");
      actions.log("confirm_shown", { slot: request.slot });
    }
  }

  async function place() {
    if (!check?.ok || cooling || (stage === "review" && !confirmed)) return;
    // the account can change while the order is under review
    if (!loanCovered(loan, loanDone.current?.borrow ?? null)) {
      setLoanOpen(true);
      return;
    }
    const accepted = loan ? loanDone.current : side === "sell_short" ? shortDone.current : null;
    setBusy(true);
    setError(null);
    const confirmMs = knobs.typed_confirmation && confirmAt.current ? Date.now() - confirmAt.current : null;
    if (confirmMs != null) actions.log("confirm_accepted", { slot: request.slot, ms: confirmMs });
    actions.log("ticket_submit", { slot: request.slot, side, type, stage });
    const me = model.standings?.find((r) => r.is_me);
    const context = decisionContext({
      from: request.from,
      layout,
      ticketMs: openedAt.current != null ? Date.now() - openedAt.current : null,
      reviewMs: reviewAt.current ? Date.now() - reviewAt.current : null,
      chips: chips.current,
      mode: dollars ? "dollars" : "shares",
      round: model.round,
      secondsLeft: secs,
      nlv: account.nlv,
      cash: account.cash,
      cashToSpend: account.cashToSpend,
      buyingPower: account.buyingPower,
      position: qty,
      unrealized: position?.unrealized ?? 0,
      holdings: model.positions.length,
      last,
      change: listing?.quote?.change ?? null,
      changeBasis: model.changeBasis,
      rank: me?.rank ?? null,
      classSize: model.standings?.length ?? null,
      frozen: account.frozen,
      confirmMs,
      risk: accepted ? (loan ? "margin" : "short") : null,
      riskMs: accepted?.ms ?? null,
      borrow: loan?.borrowed ?? null,
    });
    const err = await actions.placeOrder(
      {
        slot: request.slot,
        side,
        order_type: type,
        quantity: dollars ? null : amount,
        notional: dollars ? amount : null,
        limit_price: limit,
        stop_price: stop,
        tif: type === "market" ? "round" : gtc ? "gtc" : "round",
        client_ref: clientRef.current,
      },
      context,
    );
    if (err) {
      setBusy(false);
      actions.log("order_failed", { slot: request.slot, reason: err.slice(0, 200) });
      setError(err);
      backToEdit();
      // a corrected order is a new order
      clientRef.current = newOrderRef();
      return;
    }
    placed.current = true;
    actions.log("order_placed", { slot: request.slot, side, type });
    toast(`Order placed: ${summary}`);
    setBusy(false);
    onPlaced();
  }

  if (!listing) return null;

  const estimate: [string, string][] = [
    [type === "market" ? "Estimated price" : "Price", priceText(estPrice)],
    ...(dollars && estShares != null ? ([["Estimated shares", sharesText(estShares)]] as [string, string][]) : []),
    ...(cfg.commission > 0 ? ([["Commission", centsText(cfg.commission)]] as [string, string][]) : []),
  ];
  const totalLabel = buyish(side) ? "Estimated cost" : "Estimated proceeds";
  // where the money comes from, and what is left
  const leftAfter: [string, string][] = [];
  if (loan) {
    leftAfter.push(["From your cash", centsText(loan.fromCash)], ["Loan", centsText(loan.borrowed)]);
  } else if (after && bpAfter != null && side === "buy" && account.borrowing) {
    leftAfter.push(["Cash left after", centsText(Math.min(ownCash(after, params), bpAfter))]);
  } else if (bpAfter != null) {
    leftAfter.push(["Buying power after", centsText(bpAfter)]);
  }
  if (closingSide && estShares != null) {
    leftAfter.push(["Shares left after", sharesText(Math.max(0, available - estShares))]);
  }
  if (after && side === "sell" && loanOf(account.projected.cash) > 0) {
    leftAfter.push(["Loan left after", centsText(loanOf(after.cash))]);
  }
  const moneyRows = leftAfter.map(([k, v]) => (
    <Row key={k} label={k}>
      <span className={k === "Loan" ? "font-semibold text-brand-strong" : undefined}>{v}</span>
    </Row>
  ));
  const cta = buyish(side) ? "buy" : "sell";
  const lasts = type !== "market" && gtc ? "Until it fills or you cancel it" : `This ${noun} only`;

  return (
    <div
      ref={stageBox}
      tabIndex={-1}
      className="outline-none"
      // clicks and typing only: scrolling past it by touch, or tabbing
      // through it, is not using it
      onInputCapture={beginOnUse}
      onClickCapture={beginOnUse}
    >
      {stage === "edit" ? (
        <fieldset disabled={disabledReason != null} className="min-w-0 space-y-3 px-4 pb-4 pt-3">
          <legend className="sr-only">Order for {listing.name}</legend>
          {sides.length > 1 ? (
            <Switcher
              label="Order side"
              value={side}
              onChange={(s) => {
                setSide(s);
                setMode(opening(s) && type === "market" ? "dollars" : "shares");
                setAmountText("");
                change("side", s);
              }}
              options={sides.map((s) => ({ value: s, label: SIDE_TEXT[s], tone: buyish(s) ? "gain" : "loss" }))}
            />
          ) : null}

          <TicketLine label="Order type" htmlFor={`${uid}-type`}>
            <DeskSelect
              id={`${uid}-type`}
              value={type}
              disabled={disabledReason != null}
              onChange={(e) => {
                const t = e.target.value as OrderType;
                setType(t);
                if (t !== "market" && mode === "dollars") {
                  setMode("shares");
                  setAmountText("");
                }
                change("type", t);
              }}
            >
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_TEXT[t]}
                </option>
              ))}
            </DeskSelect>
          </TicketLine>

          {type === "market" ? (
            <TicketLine label={buyish(side) ? "Buy in" : "Sell in"}>
              <Switcher
                label="Enter the amount in"
                value={mode}
                onChange={(m) => {
                  setMode(m);
                  setAmountText("");
                  change("mode", m);
                }}
                options={[
                  { value: "dollars", label: "Dollars" },
                  { value: "shares", label: "Shares" },
                ]}
              />
            </TicketLine>
          ) : null}

          <TicketLine label={dollars ? "Amount" : "Shares"} htmlFor={`${uid}-amount`}>
            <DeskInput
              id={`${uid}-amount`}
              type="number"
              figures
              prefix={dollars ? "$" : undefined}
              inputMode="decimal"
              min={0}
              step="any"
              autoComplete="off"
              value={amountText}
              placeholder="0"
              onChange={(e) => setAmountText(e.target.value)}
              aria-describedby={`${uid}-estimate`}
            />
          </TicketLine>

          {knobs.amount_chips && chipBase > 0 ? (
            <div role="group" aria-label="Amount shortcuts" className="grid grid-cols-3 gap-1.5">
              {CHIPS.map((f) => (
                <Btn key={f} variant="quiet" size="sm" onClick={() => pickChip(f)}>
                  {f === 1 ? (closingSide ? "All" : "Max") : `${f * 100}%`}
                </Btn>
              ))}
            </div>
          ) : null}

          {type === "stop" || type === "stop_limit" ? (
            <TicketLine
              label="Stop price"
              htmlFor={`${uid}-stop`}
              hint={buyish(side) ? "Triggers if it rises to this" : "Triggers if it falls to this"}
              hintId={`${uid}-stop-hint`}
            >
              <DeskInput
                id={`${uid}-stop`}
                aria-describedby={`${uid}-stop-hint`}
                type="number"
                figures
                prefix="$"
                inputMode="decimal"
                step="any"
                min={0}
                autoComplete="off"
                value={stopText}
                placeholder={last.toFixed(2)}
                onChange={(e) => setStopText(e.target.value)}
              />
            </TicketLine>
          ) : null}
          {type === "limit" || type === "stop_limit" ? (
            <TicketLine
              label="Limit price"
              htmlFor={`${uid}-limit`}
              hint={buyish(side) ? "Pays this or less" : "Gets this or more"}
              hintId={`${uid}-limit-hint`}
            >
              <DeskInput
                id={`${uid}-limit`}
                aria-describedby={`${uid}-limit-hint`}
                type="number"
                figures
                prefix="$"
                inputMode="decimal"
                step="any"
                min={0}
                autoComplete="off"
                value={limitText}
                placeholder={last.toFixed(2)}
                onChange={(e) => setLimitText(e.target.value)}
              />
            </TicketLine>
          ) : null}
          {type !== "market" ? (
            <TicketLine label="Good for" htmlFor={`${uid}-tif`}>
              <DeskSelect
                id={`${uid}-tif`}
                value={gtc ? "gtc" : "round"}
                disabled={disabledReason != null}
                onChange={(e) => {
                  const v = e.target.value === "gtc";
                  setGtc(v);
                  change("gtc", v);
                }}
              >
                <option value="round">This {noun}</option>
                <option value="gtc">Until cancelled</option>
              </DeskSelect>
            </TicketLine>
          ) : null}

          <dl id={`${uid}-estimate`} className="border-t-hair border-line pt-2">
            {estimate.map(([k, v]) => (
              <Row key={k} label={k}>
                {v}
              </Row>
            ))}
            <Row label={totalLabel} strong>
              {estTotal != null ? centsText(estTotal) : "—"}
            </Row>
            {moneyRows}
          </dl>

          {check && !check.ok ? <Problem>{capitalize(check.reason)}</Problem> : null}
          {error ? <Problem>{capitalize(error)}</Problem> : null}
          {disabledReason ? (
            <Notice>{disabledReason}</Notice>
          ) : !tradingOpen ? (
            <Problem>Trading is closed for this {noun}.</Problem>
          ) : null}
          {cooling ? <CooldownNote secs={coolSecs} /> : null}

          <Btn variant={cta} size="lg" className="w-full" disabled={!canSubmit} onClick={advance}>
            {busy ? "Placing…" : loan ? "Review loan" : review ? "Review order" : "Place order"}
          </Btn>
          <p className="text-center text-xs text-ink-muted">
            {closingSide ? (
              <>
                <span className="num font-semibold text-ink">{sharesText(available)}</span> shares available to{" "}
                {side === "sell" ? "sell" : "cover"}
              </>
            ) : side === "buy" && account.borrowing ? (
              <>
                <span className="num font-semibold text-ink">{centsText(account.cashToSpend)}</span> of your own cash
                to spend
                {account.canBorrow >= 1 ? (
                  <span className="block text-ink-subtle">
                    Type more to borrow up to <span className="num">{centsText(account.canBorrow)}</span>
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <span className="num font-semibold text-ink">{centsText(account.buyingPower)}</span> buying power
              </>
            )}
          </p>
          <p className="text-center text-xs text-ink-subtle">
            {type === "market"
              ? `Fills at the start of the ${noun}, at the last close plus half the spread.`
              : `Fills during the ${noun} if the price reaches it.`}
          </p>
          {inUse && onReset ? (
            <Btn variant="ghost" size="sm" className="w-full" disabled={busy} onClick={onReset}>
              Clear
            </Btn>
          ) : null}
        </fieldset>
      ) : stage === "risk" ? (
        <div className="space-y-3 px-4 pb-4 pt-3">
          <Notice tone="warn" title={SHORT_RISK.title}>
            <p className="mt-1">{SHORT_RISK.body}</p>
          </Notice>
          <OrderLine summary={summary} />
          {cooling ? <CooldownNote secs={coolSecs} /> : null}
          <Btn
            size="lg"
            className="w-full"
            disabled={!canSubmit}
            onClick={() => {
              const ms = shortAt.current ? Date.now() - shortAt.current : 0;
              shortDone.current = { ms };
              actions.log("risk_accepted", { slot: request.slot, kind: "short", ms });
              toReviewOrPlace();
            }}
          >
            {busy ? "Placing…" : "I understand, continue"}
          </Btn>
          <Btn
            variant="outline"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => {
              actions.log("risk_declined", {
                slot: request.slot,
                kind: "short",
                ms: shortAt.current ? Date.now() - shortAt.current : null,
              });
              setStage("edit");
            }}
          >
            Go back
          </Btn>
        </div>
      ) : (
        <div className="space-y-3 px-4 pb-4 pt-3">
          <OrderLine summary={summary} />
          <dl className="border-t-hair border-line pt-2">
            <Row label="Good for">{lasts}</Row>
            <Row label="Estimated price">{priceText(estPrice)}</Row>
            {estShares != null ? <Row label="Shares">{sharesText(estShares)}</Row> : null}
            {cfg.commission > 0 ? <Row label="Commission">{centsText(cfg.commission)}</Row> : null}
            {estTotal != null ? (
              <Row label={totalLabel} strong>
                {centsText(estTotal)}
              </Row>
            ) : null}
            {moneyRows}
          </dl>
          {knobs.typed_confirmation ? (
            <div>
              <label htmlFor={`${uid}-confirm`} className="mb-1.5 block text-[13px] font-medium text-ink">
                {dollars ? "Type the dollar amount again to confirm" : "Type the number of shares again to confirm"}
              </label>
              <DeskInput
                id={`${uid}-confirm`}
                type="number"
                figures
                prefix={dollars ? "$" : undefined}
                inputMode="decimal"
                step="any"
                min={0}
                autoComplete="off"
                value={confirmText}
                placeholder="0"
                onChange={(e) => setConfirmText(e.target.value)}
              />
            </div>
          ) : null}
          {!tradingOpen ? <Problem>Trading is closed for this {noun}.</Problem> : null}
          {cooling ? <CooldownNote secs={coolSecs} /> : null}
          <Btn variant={cta} size="lg" className="w-full" disabled={!canSubmit || !confirmed} onClick={place}>
            {busy ? "Placing…" : "Place order"}
          </Btn>
          <Btn
            variant="outline"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => {
              backToEdit();
              const ms = reviewAt.current ? Date.now() - reviewAt.current : null;
              actions.log("ticket_back", { slot: request.slot, ms });
              if (knobs.typed_confirmation) {
                actions.log("confirm_declined", { slot: request.slot, typed: confirmText.trim() !== "", ms });
              }
            }}
          >
            Edit
          </Btn>
        </div>
      )}
      {loanOpen && loan ? (
        <LoanDialog
          step={review && stage !== "review" ? "review" : "place"}
          plan={loan}
          cfg={cfg}
          summary={summary}
          afterOpenOrders={account.projected.cash !== account.balances.cash}
          mayNotFill={type !== "market"}
          blocked={
            !tradingOpen
              ? `Trading is closed for this ${noun}.`
              : cooling
                ? `Next order in ${coolSecs} s`
                : null
          }
          detail={{ slot: request.slot, from: "ticket" }}
          log={actions.log}
          onAgree={(agreed) => {
            loanDone.current = agreed;
            setLoanOpen(false);
            if (stage === "review") void place();
            else toReviewOrPlace();
          }}
          onBack={() => setLoanOpen(false)}
          // it fills in an amount, so it goes where the amount buttons go
          onUseCash={
            side === "buy" && knobs.amount_chips && chipBase >= (dollars ? 1 : 1e-4)
              ? () => {
                  pickChip(1);
                  setLoanOpen(false);
                  backToEdit();
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}

/**
 * The phone's ticket: a bottom sheet, opened by Buy or Sell. Focus goes in,
 * Escape closes it, and Tab stays inside.
 */
export function TicketSheet({
  request,
  model,
  actions,
  onClose,
}: {
  request: TicketRequest;
  model: TradingModel;
  actions: TradingActions;
  onClose: () => void;
}) {
  const listing = model.listings.find((l) => l.slot === request.slot);
  const secs = useCountdown(model.phase === "open" ? model.closesAt : null);
  const [side, setSide] = useState<OrderSide>(request.side);
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    sheet.current?.focus();
    return () => opener?.focus?.();
  }, []);

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    trapTab(e, sheet.current);
  }

  if (!listing) return null;

  return (
    <div data-trade-ticket className="fixed inset-0 z-50 flex items-end justify-center">
      <div aria-hidden="true" className="absolute inset-0 animate-fade-in bg-black/50" onClick={onClose} />
      <section
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ticket-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="relative max-h-[92dvh] w-full max-w-md animate-sheet-up overflow-y-auto rounded-t-2xl bg-surface pb-[env(safe-area-inset-bottom)] shadow-[var(--desk-float)] outline-none"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b-hair border-line bg-surface py-1.5 pl-4 pr-2">
          <div className="min-w-0">
            <h2 id="ticket-title" className="truncate text-base text-ink">
              {SIDE_TEXT[side]} {listing.ticker}
            </h2>
            <p className="truncate text-xs text-ink-muted">
              {listing.name} · last close <span className="num">{priceText(listing.quote?.last)}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {secs != null ? (
              <span
                className={clsx(
                  "num inline-flex items-center gap-1 text-[13px] font-semibold",
                  secs <= 10 ? "text-loss" : "text-ink-muted",
                )}
              >
                <Clock aria-hidden="true" />
                {formatCountdown(secs)}
              </span>
            ) : null}
            <IconBtn label="Close the order ticket" onClick={onClose}>
              <X />
            </IconBtn>
          </div>
        </div>
        <TicketForm
          request={request}
          layout="phone"
          opens="mount"
          model={model}
          actions={actions}
          onPlaced={onClose}
          onSide={setSide}
        />
      </section>
    </div>
  );
}

/**
 * The desk's ticket: always on screen beside the chart, for whichever
 * instrument is selected. It starts over after an order, when another
 * instrument is picked, and when trading opens or closes.
 */
export function TicketDock({
  slot,
  model,
  actions,
}: {
  slot: number;
  model: TradingModel;
  actions: TradingActions;
}) {
  const listing = model.listings.find((l) => l.slot === slot);
  const held = model.positions.find((p) => p.slot === slot)?.quantity ?? 0;
  const [attempt, setAttempt] = useState(0);
  const head = useRef<HTMLHeadingElement>(null);
  const startOver = useCallback(() => {
    // the button that was pressed is about to go away
    head.current?.focus({ preventScroll: true });
    setAttempt((n) => n + 1);
  }, []);
  if (!listing) return null;
  return (
    <section aria-labelledby="dock-title">
      <div className="flex min-h-[44px] items-center justify-between gap-3 border-b-hair border-line px-4">
        <h2 id="dock-title" ref={head} tabIndex={-1} className="truncate text-sm text-ink outline-none">
          Trade {listing.ticker}
        </h2>
        {held !== 0 ? (
          <span className="num shrink-0 text-xs text-ink-muted">
            {held < 0 ? "Short" : "You own"} {sharesText(Math.abs(held))}
          </span>
        ) : null}
      </div>
      <TicketForm
        key={`${slot}:${model.round}:${model.phase === "open"}:${attempt}`}
        request={{ slot, side: ticketSides(held, model.cfg.shorting_enabled)[0], from: "stock" }}
        layout="desk"
        opens="use"
        model={model}
        actions={actions}
        disabledReason={closedReason(model, slot)}
        onPlaced={startOver}
        onReset={startOver}
      />
    </section>
  );
}

/** A ticket line: the label on the left, its control on the right. */
function TicketLine({
  label,
  htmlFor,
  hint,
  hintId,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  hintId?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,11rem)] items-center gap-3">
      <div className="min-w-0">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[13px] text-ink">
            {label}
          </label>
        ) : (
          <span className="text-[13px] text-ink">{label}</span>
        )}
        {hint ? (
          <p id={hintId} className="text-xs leading-4 text-ink-subtle">
            {hint}
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function OrderLine({ summary }: { summary: string }) {
  return (
    <div className="rounded-lg bg-paper-2 px-3 py-2.5">
      <div className="text-xs text-ink-muted">Your order</div>
      <p className="num mt-0.5 text-[15px] font-semibold leading-snug text-ink">{summary}</p>
    </div>
  );
}

/** The friction profile's wait between orders, counting down (place_order enforces it). */
function CooldownNote({ secs }: { secs: number }) {
  return (
    <p className="flex items-center gap-2 rounded-lg bg-paper-2 px-3 py-2.5 text-[13px] text-ink">
      <Hourglass className="shrink-0" aria-hidden="true" />
      <span>
        Next order in <span className="num font-semibold">{secs} s</span>
      </span>
    </p>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-[13px] font-medium text-loss">
      <AlertTriangle className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
