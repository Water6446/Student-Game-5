import { describe, expect, it } from "vitest";
import type { MarketOrderRow } from "../db";
import { TRADING_DEFAULTS } from "./config";
import { resolvePeriod, type EngineConfig, type EngineOrder, type PeriodMarket } from "./engine";
import {
  afterOpenOrders,
  afterOrder,
  cancelLoan,
  estimatedPrice,
  fallText,
  fallToForcedSale,
  loanCovered,
  loanOf,
  loanPlan,
  loanPoints,
  loanRateText,
  ownCash,
  type Balances,
  type OrderTerms,
} from "./loan";
import { marginParams } from "./orders";

const params = marginParams(TRADING_DEFAULTS); // im 0.5, maintenance 25% / 30%, spread 0.1%
const start: Balances = { cash: 10_000, lmv: 0, smv: 0 };
const buy = (notional: number): OrderTerms => ({ side: "buy", type: "market", notional });

const row = (over: Partial<MarketOrderRow>): MarketOrderRow => ({
  id: "o", session_id: "s", player_id: "p", slot: 1, side: "buy", order_type: "market",
  quantity: null, notional: null, limit_price: null, stop_price: null, tif: "round", status: "open",
  reject_reason: null, triggered: false, reserved: 0, placed_round: 1, placed_at: "", closed_at: null,
  client_ref: null, context: null, ...over,
});
const last = () => 50;

describe("estimatedPrice", () => {
  it("adds half the spread to market and stop orders, and takes a limit as it is", () => {
    expect(estimatedPrice({ side: "buy", type: "market" }, 50, 0.002)).toBeCloseTo(50.05, 9);
    expect(estimatedPrice({ side: "sell", type: "market" }, 50, 0.002)).toBeCloseTo(49.95, 9);
    expect(estimatedPrice({ side: "buy", type: "limit", limit: 48 }, 50, 0.002)).toBe(48);
    expect(estimatedPrice({ side: "buy", type: "stop", stop: 55 }, 50, 0.002)).toBeCloseTo(55.055, 9);
  });

  it("uses today's price for a stop it has already passed, never a cheaper one", () => {
    expect(estimatedPrice({ side: "buy", type: "stop", stop: 40 }, 50, 0)).toBe(50);
    expect(estimatedPrice({ side: "sell", type: "stop", stop: 60 }, 50, 0)).toBe(50);
  });
});

describe("when an order borrows", () => {
  it("not when it spends exactly the cash on hand", () => {
    expect(loanPlan(start, afterOrder(start, buy(10_000), 50, params), params)).toBeNull();
  });

  it("the old Max: $10,000 of cash buying $19,980.01 of stock", () => {
    const plan = loanPlan(start, afterOrder(start, buy(19_980.01), 44.42, params), params)!;
    expect(plan.cost).toBeCloseTo(19_980.01, 6);
    expect(plan.fromCash).toBeCloseTo(10_000, 6);
    expect(plan.borrowed).toBeCloseTo(9_980.01, 6);
    expect(plan.loan).toBeCloseTo(9_980.01, 6);
    expect(plan.leverage).toBeCloseTo(2, 2);
  });

  it("borrows the whole cost once there is a loan already", () => {
    const owing: Balances = { cash: -2_000, lmv: 12_000, smv: 0 };
    const plan = loanPlan(owing, afterOrder(owing, buy(500), 50, params), params)!;
    expect(plan).toMatchObject({ fromCash: 0 });
    expect(plan.borrowed).toBeCloseTo(500, 6);
    expect(plan.loan).toBeCloseTo(2_500, 6);
  });

  it("counts the commission, and a buy to cover", () => {
    const withFee = { ...params, commission: 5 };
    expect(loanPlan(start, afterOrder(start, buy(10_000), 50, withFee), params)!.borrowed).toBeCloseTo(5, 6);
    const short: Balances = { cash: 100, lmv: 12_000, smv: 2_000 };
    const cover = afterOrder(short, { side: "buy_to_cover", type: "limit", quantity: 10, limit: 50 }, 50, params);
    expect(loanPlan(short, cover, params)!.borrowed).toBeCloseTo(400, 6);
  });

  it("ignores rounding dust", () => {
    expect(loanOf(-0.0004)).toBe(0);
    expect(loanOf(-12.5)).toBe(12.5);
  });
});

describe("open orders count", () => {
  it("two buys that each fit the cash still need a loan together", () => {
    const before = afterOpenOrders(start, [row({ notional: 9_995 })], last, params);
    expect(before.cash).toBeCloseTo(5, 6);
    const plan = loanPlan(before, afterOrder(before, buy(9_995), 50, params), params)!;
    expect(plan.fromCash).toBeCloseTo(5, 6);
    expect(plan.borrowed).toBeCloseTo(9_990, 6);
  });

  it("resting buys count, because they may need the cash", () => {
    const b = afterOpenOrders(
      start,
      [
        row({ order_type: "limit", quantity: 10, limit_price: 48 }),
        row({ order_type: "stop", quantity: 10, stop_price: 60 }),
        row({ notional: 5_000, status: "filled" }),
        row({ notional: 5_000, status: "canceled" }),
      ],
      last,
      params,
    );
    expect(b.cash).toBeCloseTo(10_000 - 480 - 10 * 60 * (1 + params.spread / 2), 6);
  });

  it("a market sale pays for a buy; a limit or stop sale may never fill, so it doesn't", () => {
    const invested: Balances = { cash: 0, lmv: 10_000, smv: 0 };
    const sale = row({ id: "sale", side: "sell", quantity: 200 });
    const sold = afterOpenOrders(invested, [sale], last, params);
    expect(loanPlan(sold, afterOrder(sold, buy(9_990), 50, params), params)).toBeNull();
    for (const resting of [
      row({ side: "sell", quantity: 200, order_type: "limit", limit_price: 50 }),
      row({ side: "sell", quantity: 200, order_type: "stop", stop_price: 45 }),
    ]) {
      expect(afterOpenOrders(invested, [resting], last, params)).toEqual(invested);
    }
  });

  it("cancelling the sale that was paying for a buy borrows", () => {
    const invested: Balances = { cash: 0, lmv: 10_000, smv: 0 };
    const sale = row({ id: "sale", side: "sell", quantity: 200 });
    const open = [sale, row({ id: "buy", slot: 2, notional: 9_990 })];
    expect(cancelLoan(invested, open, "sale", last, params)!.borrowed).toBeCloseTo(9_990, 6);
    // cancelling the buy frees cash instead, and so does one that is already gone
    expect(cancelLoan(invested, open, "buy", last, params)).toBeNull();
    expect(cancelLoan(invested, open, "gone", last, params)).toBeNull();
  });

  it("cancelling a sale that would only pay back a loan is not new borrowing", () => {
    const owing: Balances = { cash: -2_000, lmv: 12_000, smv: 0 };
    const sale = row({ id: "sale", side: "sell", quantity: 60 }); // about $3,000
    expect(cancelLoan(owing, [sale], "sale", last, params)).toBeNull();
    // with a $2,500 buy open too, only that buy is new
    const plan = cancelLoan(owing, [sale, row({ id: "buy", slot: 2, notional: 2_500 })], "sale", last, params)!;
    expect(plan.borrowed).toBeCloseTo(2_500, 6);
    expect(plan.loan).toBeCloseTo(4_500, 6);
  });
});

describe("ownCash (what Max spends)", () => {
  it("is the cash, less commission, and never below zero", () => {
    expect(ownCash(start, params)).toBe(10_000);
    expect(ownCash(start, { commission: 5 })).toBe(9_995);
    expect(ownCash({ cash: -50, lmv: 20_000, smv: 0 }, params)).toBe(0);
  });

  it("leaves out short-sale proceeds and the cash backing the short", () => {
    expect(ownCash({ cash: 12_000, lmv: 0, smv: 2_000 }, params)).toBe(8_000);
  });

  it("never needs a loan, with or without open orders", () => {
    for (const b of [start, { cash: 4_813.11, lmv: 5_000, smv: 400 }, { cash: 9_000, lmv: 0, smv: 5_000 }]) {
      const open = afterOpenOrders(b, [row({ notional: 700 })], last, params);
      const max = Math.floor(ownCash(open, params) * 100) / 100;
      expect(loanPlan(open, afterOrder(open, buy(max), 50, params), params)).toBeNull();
    }
  });
});

describe("agreeing to a loan", () => {
  const plan = loanPlan(start, afterOrder(start, buy(12_000), 50, params), params);
  it("covers that loan or a smaller one, not a bigger one", () => {
    expect(loanCovered(null, null)).toBe(true);
    expect(loanCovered(plan, null)).toBe(false);
    expect(loanCovered(plan, 2_000)).toBe(true);
    expect(loanCovered(plan, 1_999)).toBe(false);
  });
});

describe("the popup's words", () => {
  const cfg = { borrow_spread: 0.05, period: "quarter" as const };

  it("use the order's own numbers", () => {
    const plan = loanPlan(start, afterOrder(start, buy(19_980.01), 44.42, params), params)!;
    expect(loanPoints(plan, cfg)).toEqual([
      {
        kind: "interest",
        title: "You pay interest",
        text: "5% a year plus the T-bill rate, added to the loan as the quarter plays out. The 5% alone is about $124.75 a quarter.",
      },
      {
        kind: "swings",
        title: "Gains and losses get bigger",
        text: "If your stocks rise or fall 10%, your account rises or falls about 20%.",
      },
      {
        kind: "sale",
        title: "Your stock can be sold for you",
        text: "If your stocks fall about 33%, the game sells all of your largest holding at that day's close. Interest brings that closer.",
      },
      {
        kind: "payback",
        title: "Selling pays it back",
        text: "Money from a sale goes toward the loan first.",
      },
    ]);
  });

  it("price interest on the whole loan, and don't call a short a stock to sell", () => {
    const b: Balances = { cash: -1_000, lmv: 12_000, smv: 1_000 };
    const [interest, , sale] = loanPoints(loanPlan(b, afterOrder(b, buy(1_000), 50, params), params)!, cfg);
    expect(interest.text).toContain("about $25.00 a quarter on your whole loan");
    expect(sale).toMatchObject({ title: "Your positions can be closed for you" });
    expect(sale.text).toContain("closes your largest position");
  });

  it("handle no markup, and a sale that any fall would cause", () => {
    expect(loanRateText(0)).toBe("the T-bill rate");
    const plan = loanPlan(start, afterOrder(start, buy(12_000), 50, params), params)!;
    expect(loanPoints(plan, { ...cfg, borrow_spread: 0 })[0].text).toBe(
      "The T-bill rate, added to the loan as the quarter plays out.",
    );
    expect(fallText(0.004)).toBe("at all");
    expect(fallText(0.339)).toBe("about 33%");
    expect(fallText(0.29)).toBe("about 29%");
  });
});

// The popup promises what the engine then does, so check it against the engine.
describe("matches the engine", () => {
  const cfg: EngineConfig = {
    spread: params.spread, commission: 0, im: params.im, maintLong: params.maintLong,
    maintShort: params.maintShort, borrowFee: 0, borrowSpread: 0.05,
  };
  const account = { cash: 10_000, nlv: 10_000, peak: 10_000, maxDrawdown: 0, frozen: false, positions: {} };
  const order = (o: Partial<EngineOrder>): EngineOrder => ({
    id: "x", slot: 1, side: "buy", type: "market", quantity: null, notional: null, limit: null, stop: null,
    tif: "round", triggered: false, ...o,
  });
  /** One day, closing at these prices; rates are 0 and the loan runs for no time. */
  const day = (closes: Record<number, number>): PeriodMarket => ({
    days: [1],
    prevDay: 1,
    prevClose: { 1: 50, 2: 50 },
    bars: Object.fromEntries(Object.entries(closes).map(([k, c]) => [k, { 1: { o: 50, h: 50, l: Math.min(50, c), c } }])),
    cashEvents: [],
    delistings: {},
    rateOn: () => 0,
  });

  it("the loan in the popup is the loan you get", () => {
    const plan = loanPlan(start, afterOrder(start, buy(16_000), 50, params), params)!;
    const r = resolvePeriod(day({ 1: 50 }), cfg, account, [order({ notional: 16_000 })]);
    expect(-r.account.cash).toBeCloseTo(plan.loan, 2);
  });

  it("no popup means no loan: Max, and a buy paid for by a sale placed after it", () => {
    const max = resolvePeriod(day({ 1: 50 }), cfg, account, [order({ notional: ownCash(start, params) })]);
    expect(loanOf(max.account.cash)).toBe(0);

    const invested = { ...account, cash: 0, positions: { 1: { qty: 200, cost: 10_000, realized: 0 } } };
    const swapped = resolvePeriod(day({ 1: 50, 2: 50 }), cfg, invested, [
      order({ id: "b", slot: 2, notional: 9_900 }),
      order({ id: "s", side: "sell", quantity: 200 }),
    ]);
    expect(swapped.orders.map((o) => o.status)).toEqual(["filled", "filled"]);
    expect(loanOf(swapped.account.cash)).toBe(0);
    expect(swapped.ledger.filter((l) => l.kind === "margin_interest")).toEqual([]);
  });

  it("the forced sale comes just past the fall in the popup, not before it", () => {
    for (const notional of [12_000, 16_000, 19_980]) {
      const after = afterOrder(start, buy(notional), 50, params);
      const fall = fallToForcedSale(after, params)!;
      const forced = (f: number) =>
        resolvePeriod(day({ 1: 50 * (1 - f) }), cfg, account, [order({ notional })]).fills.some(
          (x) => x.reason === "margin_call",
        );
      expect(forced(fall - 0.002)).toBe(false);
      expect(forced(fall + 0.002)).toBe(true);
    }
  });

  it("without a loan, no fall forces a sale", () => {
    expect(fallToForcedSale({ cash: 0, lmv: 10_000, smv: 0 }, params)).toBeNull();
    expect(fallToForcedSale(start, params)).toBeNull();
  });
});
