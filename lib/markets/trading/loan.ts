// Loans: when an order would borrow, and what that means for the student. Pure
// and display only: the server decides what it accepts (./orders.ts) and the
// engine charges the interest (./engine.ts). See MECHANICS.md, "Loans".
//
//   A loan is negative cash: exactly what the engine charges margin interest on.
//   An order is judged on the account as it will be once the open orders fill,
//   because nothing fills until the period plays out. Two buys can each fit the
//   cash and still need a loan together.

import type { TradingPeriod } from "../../game/types";
import type { MarketOrderRow, OrderSide, OrderType } from "../db";
import { periodNoun } from "../clock";
import { centsText, percentText } from "../format";
import { round6, type MarginParams } from "./orders";
import { PERIODS_PER_YEAR } from "./stats";

/** Less than this is rounding, not a loan. */
const HALF_CENT = 0.005;

const buyish = (side: OrderSide) => side === "buy" || side === "buy_to_cover";

export interface Balances {
  /** signed: negative is a loan */
  cash: number;
  /** long and short market value, both positive */
  lmv: number;
  smv: number;
}

export interface OrderTerms {
  side: OrderSide;
  type: OrderType;
  quantity?: number | null;
  notional?: number | null;
  limit?: number | null;
  stop?: number | null;
}

/** The price an order is expected to fill at, half the spread included. */
export function estimatedPrice(
  o: Pick<OrderTerms, "side" | "type" | "limit" | "stop">,
  last: number,
  spread: number,
): number {
  const up = buyish(o.side);
  const half = up ? 1 + spread / 2 : 1 - spread / 2;
  if (o.type === "market") return last * half;
  if (o.type === "stop") {
    // a stop the price has already passed fills at the open
    const at = o.stop ?? last;
    return (up ? Math.max(at, last) : Math.min(at, last)) * half;
  }
  return o.limit ?? last;
}

/** The account once this order fills at its estimated price. */
export function afterOrder(
  b: Balances,
  o: OrderTerms,
  last: number,
  params: Pick<MarginParams, "spread" | "commission">,
): Balances {
  const px = estimatedPrice(o, last, params.spread);
  const qty = o.quantity ?? (px > 0 ? round6((o.notional ?? 0) / px) : 0);
  const traded = o.notional ?? qty * px;
  const worth = qty * last;
  const cash = b.cash + (buyish(o.side) ? -traded : traded) - params.commission;
  switch (o.side) {
    case "buy":
      return { ...b, cash, lmv: b.lmv + worth };
    case "sell":
      return { ...b, cash, lmv: Math.max(0, b.lmv - worth) };
    case "sell_short":
      return { ...b, cash, smv: b.smv + worth };
    case "buy_to_cover":
      return { ...b, cash, smv: Math.max(0, b.smv - worth) };
  }
}

/**
 * The account once its open orders fill. Every open buy counts, since it may
 * need the cash. A sale or short counts only as a market order: those all fill
 * before day 1, so their money is there before any interest is charged. A limit
 * or stop sale may never fill, so it cannot be relied on to pay for anything.
 */
export function afterOpenOrders(
  b: Balances,
  orders: readonly MarketOrderRow[],
  lastOf: (slot: number) => number | null | undefined,
  params: Pick<MarginParams, "spread" | "commission">,
): Balances {
  const num = (x: number | null) => (x == null ? null : Number(x));
  return orders.reduce((acc, o) => {
    if (o.status !== "open" || (!buyish(o.side) && o.order_type !== "market")) return acc;
    const limit = num(o.limit_price);
    const stop = num(o.stop_price);
    const last = lastOf(o.slot) ?? limit ?? stop ?? 0;
    return afterOrder(
      acc,
      { side: o.side, type: o.order_type, quantity: num(o.quantity), notional: num(o.notional), limit, stop },
      last,
      params,
    );
  }, b);
}

/** What is owed: negative cash, ignoring rounding. */
export const loanOf = (cash: number): number => (cash < -HALF_CENT ? -cash : 0);

/**
 * The student's own money: the most a buy can cost without borrowing, before
 * commission is added. Short-sale proceeds are not theirs to spend, and each
 * short is backed by as much again, which is what a game with borrowing off
 * requires.
 */
export function ownCash(b: Balances, params: Pick<MarginParams, "commission">): number {
  return Math.max(0, b.cash - 2 * b.smv - params.commission);
}

/**
 * How far the stocks owned can fall together, with any shorts unchanged, before
 * the account breaks the maintenance rule and the engine closes its largest
 * position. 0 means any fall would; null means no fall would. Interest, which
 * brings it closer, is left out.
 */
export function fallToForcedSale(
  b: Balances,
  params: Pick<MarginParams, "maintLong" | "maintShort">,
): number | null {
  if (!(b.lmv > 0)) return null;
  const equity = b.cash + b.lmv - b.smv;
  const room = equity - params.maintLong * b.lmv - params.maintShort * b.smv;
  const fall = room / ((1 - params.maintLong) * b.lmv);
  return fall >= 1 ? null : Math.max(0, fall);
}

export interface LoanPlan {
  /** the cash the step takes: for an order, its cost with commission */
  cost: number;
  fromCash: number;
  /** the part this step borrows */
  borrowed: number;
  /** everything owed afterwards */
  loan: number;
  /** stocks owned ÷ account value; null without stocks, or an account above $0 */
  leverage: number | null;
  /** see fallToForcedSale */
  fallToSale: number | null;
  shorts: boolean;
}

/** The loan a step would add to what is `owed` without it, or null when it adds none. */
export function loanPlan(
  before: Balances,
  after: Balances,
  params: Pick<MarginParams, "maintLong" | "maintShort">,
  owed: number = loanOf(before.cash),
): LoanPlan | null {
  const loan = loanOf(after.cash);
  const borrowed = loan - owed;
  if (borrowed < HALF_CENT) return null;
  const cost = before.cash - after.cash;
  const equity = after.cash + after.lmv - after.smv;
  return {
    cost,
    fromCash: Math.max(0, cost - borrowed),
    borrowed,
    loan,
    leverage: after.lmv > 0 && equity > 0 ? after.lmv / equity : null,
    fallToSale: fallToForcedSale(after, params),
    shorts: after.smv > 0,
  };
}

/** The loan a new order would add on top of `before`, or null. */
export function orderLoan(before: Balances, o: OrderTerms, last: number, params: MarginParams): LoanPlan | null {
  return loanPlan(before, afterOrder(before, o, last, params), params);
}

/**
 * The loan that cancelling an open order would add: cancelling a market sale
 * whose money was going to pay for another order leaves that order to borrow.
 * Keeping a loan the sale would only have paid back is not new borrowing.
 */
export function cancelLoan(
  now: Balances,
  orders: readonly MarketOrderRow[],
  orderId: string,
  lastOf: (slot: number) => number | null | undefined,
  params: MarginParams,
): LoanPlan | null {
  const without = orders.filter((o) => o.id !== orderId);
  if (without.length === orders.length) return null;
  const before = afterOpenOrders(now, orders, lastOf, params);
  const after = afterOpenOrders(now, without, lastOf, params);
  return loanPlan(before, after, params, Math.max(loanOf(now.cash), loanOf(before.cash)));
}

/** Whether what the student agreed to borrow covers this loan. */
export function loanCovered(plan: LoanPlan | null, agreed: number | null): boolean {
  return plan == null || (agreed != null && plan.borrowed <= agreed + HALF_CENT);
}

/** "5% a year plus the T-bill rate". The T-bill rate itself would date the game. */
export function loanRateText(borrowSpread: number): string {
  return borrowSpread > 0 ? `${percentText(borrowSpread)} a year plus the T-bill rate` : "the T-bill rate";
}

/** "about 33%", rounded down so the warning never comes late; "at all" under 1%. */
export function fallText(fall: number): string {
  const pct = Math.floor(fall * 100 + 1e-9);
  return pct < 1 ? "at all" : `about ${pct}%`;
}

export type LoanPointKind = "interest" | "swings" | "sale" | "payback";

export interface LoanPoint {
  kind: LoanPointKind;
  title: string;
  text: string;
}

/** What a loan means, in this order's own numbers: one short line each. */
export function loanPoints(plan: LoanPlan, cfg: { borrow_spread: number; period: TradingPeriod }): LoanPoint[] {
  const noun = periodNoun(cfg.period).toLowerCase();
  const spreadCost = (plan.loan * cfg.borrow_spread) / PERIODS_PER_YEAR[cfg.period];
  const whole = plan.loan - plan.borrowed >= HALF_CENT ? " on your whole loan" : "";
  const points: LoanPoint[] = [
    {
      kind: "interest",
      title: "You pay interest",
      text: `${capital(loanRateText(cfg.borrow_spread))}, added to the loan as the ${noun} plays out.${
        spreadCost >= HALF_CENT
          ? ` The ${percentText(cfg.borrow_spread)} alone is about ${centsText(spreadCost)} a ${noun}${whole}.`
          : ""
      }`,
    },
  ];
  if (plan.leverage != null) {
    points.push({
      kind: "swings",
      title: "Gains and losses get bigger",
      text: `If your stocks rise or fall 10%, your account rises or falls about ${Math.round(plan.leverage * 10)}%.`,
    });
  }
  if (plan.fallToSale != null) {
    points.push({
      kind: "sale",
      title: plan.shorts ? "Your positions can be closed for you" : "Your stock can be sold for you",
      text: `If your stocks fall ${fallText(plan.fallToSale)}, the game ${
        plan.shorts ? "closes your largest position" : "sells all of your largest holding"
      } at that day's close. Interest brings that closer.`,
    });
  }
  points.push({
    kind: "payback",
    title: "Selling pays it back",
    text: "Money from a sale goes toward the loan first.",
  });
  return points;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
