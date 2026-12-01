import { describe, expect, it } from "vitest";
import type {
  DailyBar,
  MarketAccountRoundRow,
  MarketFillRow,
  MarketLedgerRow,
  MarketOrderRow,
  MarketPositionRow,
  MarketSnapshot,
  SessionInstrumentRow,
} from "../db";
import { TRADING_DEFAULTS } from "./config";
import { orderLoan } from "./loan";
import { buyingPower, marginParams } from "./orders";
import {
  accountRanges,
  accountSeries,
  accountShare,
  accountView,
  candleBars,
  downsample,
  hasCandles,
  lastRoundChange,
  listingsOf,
  moversOf,
  orderEntries,
  pendingClose,
  periodCashflows,
  periodSlice,
  positionViews,
  priceLevels,
  priceRanges,
  rangePosition,
  roundTicks,
  searchListings,
  sliceAccountSeries,
  slicePriceRange,
  sortListings,
  ticketSides,
  trendOf,
} from "./view";

const inst = (slot: number, name: string, kind: "equity" | "index_fund" = "equity"): SessionInstrumentRow => ({
  session_id: "s",
  slot,
  kind,
  name,
  ticker: name.slice(0, 4).toUpperCase(),
  sector: kind === "index_fund" ? "Index fund" : "Technology",
  about: "",
});

const quote = (slot: number, last: number, change: number | null, delisted = false) => ({
  slot,
  last,
  prev: null,
  change,
  high_52w: null,
  low_52w: null,
  dividend_yield: null,
  spark: [],
  delisted,
});

const snapshot = (quotes: MarketSnapshot["instruments"]): MarketSnapshot => ({
  as_of: [90, 1, 3, 31],
  revealed_rounds: 1,
  change_basis: "period",
  instruments: quotes,
});

const pos = (slot: number, quantity: number, cost_basis: number, realized_pnl = 0): MarketPositionRow => ({
  player_id: "p",
  session_id: "s",
  slot,
  quantity,
  cost_basis,
  realized_pnl,
  updated_at: "",
});

const order = (over: Partial<MarketOrderRow>): MarketOrderRow => ({
  id: "o",
  session_id: "s",
  player_id: "p",
  slot: 1,
  side: "buy",
  order_type: "limit",
  quantity: 10,
  notional: null,
  limit_price: 40,
  stop_price: null,
  tif: "round",
  status: "open",
  reject_reason: null,
  triggered: false,
  reserved: 0,
  placed_round: 1,
  placed_at: "",
  closed_at: null,
  client_ref: null,
  context: null,
  ...over,
});

const instruments = [inst(0, "Index", "index_fund"), inst(1, "Alpha"), inst(2, "Bravo"), inst(3, "Charlie")];
// The golden scenario's state after round 1 (lib/markets/trading/__fixtures__/golden.ts)
const listings = listingsOf(
  instruments,
  snapshot([quote(0, 100, 0.01), quote(1, 50.4, 0.008), quote(2, 21.5, 0.075), quote(3, 10, -0.2)]),
);

describe("positionViews", () => {
  it("values longs and shorts at the last close, largest first", () => {
    const views = positionViews([pos(1, 20, 1004.166667, -325.533333), pos(2, -50, -999), pos(3, 0, 0, 12)], listings);
    expect(views.map((v) => v.slot)).toEqual([2, 1]);
    const [short, long] = views;
    expect(short.value).toBeCloseTo(-1075, 6);
    expect(short.unrealized).toBeCloseTo(-76, 6); // short 50 at 19.98, now 21.50
    expect(short.averageCost).toBeCloseTo(19.98, 6);
    expect(long.value).toBeCloseTo(1008, 6);
    expect(long.unrealized).toBeCloseTo(3.833333, 6);
    expect(long.unrealizedPct).toBeCloseTo(3.833333 / 1004.166667, 9);
    expect(long.realized).toBeCloseTo(-325.533333, 6);
  });
});

describe("accountView", () => {
  const cfg = { ...TRADING_DEFAULTS, starting_wealth: 100_000 }; // the golden game's cash
  const account = { cash: 100421.952466, nlv: 100290.952466, frozen: false, sharpe: null, max_drawdown: 0.01 };
  const positions = [pos(1, 20, 1004.166667), pos(2, -50, -999)];

  it("uses the server's account value and the place_order mirror for buying power", () => {
    const v = accountView(account, positions, listings, [order({ reserved: 250 })], cfg);
    expect(v.nlv).toBe(100290.952466);
    expect(v.change).toBeCloseTo(290.952466, 6);
    expect(v.longValue).toBeCloseTo(1008, 6);
    expect(v.shortValue).toBeCloseTo(1075, 6);
    expect(v.reserved).toBe(250);
    const marks = { lmv: 1008, smv: 1075, equity: 100421.952466 + 1008 - 1075 };
    expect(v.buyingPower).toBeCloseTo(buyingPower(marks, marginParams(cfg), 250), 6);
    expect(v.marginLoan).toBe(0);
  });

  it("calls negative cash a margin loan, and a frozen account has no buying power", () => {
    const v = accountView({ ...account, cash: -15500, frozen: true }, positions, listings, [], cfg);
    expect(v.marginLoan).toBe(15500);
    expect(v.buyingPower).toBe(0);
  });

  it("starts at the starting cash before the account row arrives", () => {
    const v = accountView(null, [], listings, [], cfg);
    expect(v.nlv).toBe(cfg.starting_wealth);
    expect(v.change).toBe(0);
  });

  it("keeps a student's own cash apart from what they could borrow", () => {
    const v = accountView(null, [], listings, [], TRADING_DEFAULTS);
    expect(v).toMatchObject({ borrowing: true, cashToSpend: 10_000, marginLoan: 0, fallToSale: null });
    expect(v.cashToSpend + v.canBorrow).toBeCloseTo(v.buyingPower, 6);
    expect(v.canBorrow).toBeGreaterThan(9_900);
  });

  it("counts open orders, so Max twice never borrows", () => {
    const buy = order({ order_type: "market", quantity: null, notional: 10_000, limit_price: null, reserved: 5_005 });
    const v = accountView(null, [], listings, [buy], TRADING_DEFAULTS);
    expect(v.cashToSpend).toBeCloseTo(0, 6);
    expect(v.canBorrow).toBeCloseTo(v.buyingPower, 6);
    const more = { side: "buy", type: "market", notional: 100 } as const;
    expect(orderLoan(v.projected, more, 50, marginParams(TRADING_DEFAULTS))!.borrowed).toBeCloseTo(100, 6);
  });

  it("takes the cash for open orders, a short's backing included, out of what is left to spend", () => {
    const open = [
      order({ id: "a", order_type: "market", quantity: null, notional: 2_000, limit_price: null, reserved: 1_001 }),
      order({ id: "b", slot: 2, side: "sell_short", order_type: "market", quantity: 40, limit_price: null, reserved: 430.43 }),
    ];
    const v = accountView(null, [], listings, open, TRADING_DEFAULTS);
    expect(v.cashForOrders).toBeGreaterThan(2_000 + 40 * 21.5);
    expect(v.cash - v.cashForOrders).toBeCloseTo(v.cashToSpend, 6);
  });

  it("offers nothing to borrow when borrowing is off or the account is frozen", () => {
    const off = accountView(null, [], listings, [], { ...TRADING_DEFAULTS, margin_enabled: false });
    expect(off).toMatchObject({ borrowing: false, canBorrow: 0 });
    expect(off.cashToSpend).toBe(off.buyingPower);
    const frozen = accountView({ ...account, frozen: true }, positions, listings, [], cfg);
    expect(frozen).toMatchObject({ cashToSpend: 0, canBorrow: 0 });
  });

  it("gives the fall that forces a sale once there is a loan, and ignores a fraction of a cent", () => {
    const owing = accountView({ ...account, cash: -504, nlv: 504 }, [pos(1, 20, 1000)], listings, [], cfg);
    expect(owing.marginLoan).toBe(504);
    expect(owing.fallToSale).toBeCloseTo((504 - 0.25 * 1008) / (0.75 * 1008), 9);
    const dust = accountView({ ...account, cash: -0.0004 }, [pos(1, 20, 1000)], listings, [], cfg);
    expect(dust).toMatchObject({ cash: 0, marginLoan: 0, fallToSale: null });
  });
});

describe("orderEntries", () => {
  const fill = (over: Partial<MarketFillRow>): MarketFillRow => ({
    id: "f",
    order_id: null,
    session_id: "s",
    player_id: "p",
    round_number: 1,
    game_day: 10,
    slot: 1,
    side: "buy",
    quantity: 10,
    price: 40,
    notional: 400,
    commission: 0,
    reason: "order",
    created_at: "",
    ...over,
  });

  it("lists open orders oldest first and finished ones newest round first, with their fills", () => {
    const { open, done } = orderEntries(
      [
        order({ id: "late", placed_at: "2026-01-01T00:00:09Z", placed_round: 3 }),
        order({ id: "early", placed_at: "2026-01-01T00:00:01Z", placed_round: 2 }),
        order({ id: "a", status: "filled", placed_at: "2026-01-01T00:00:01Z", placed_round: 1 }),
        order({ id: "b", status: "expired", placed_at: "2026-01-01T00:00:02Z", placed_round: 1 }),
        order({ id: "c", status: "canceled", placed_at: "2026-01-01T00:00:03Z", placed_round: 2 }),
      ],
      [fill({ id: "fa", order_id: "a" })],
    );
    expect(open.map((o) => o.id)).toEqual(["early", "late"]);
    expect(done.map((e) => (e.kind === "order" ? e.order.id : e.fill.id))).toEqual(["c", "b", "a"]);
    const a = done[2];
    expect(a.kind === "order" && a.fills.map((f) => f.id)).toEqual(["fa"]);
  });

  it("puts a round's forced fills after its orders", () => {
    const { done } = orderEntries(
      [order({ id: "a", status: "filled", placed_round: 2 })],
      [
        fill({ id: "call", reason: "margin_call", round_number: 2 }),
        fill({ id: "gone", reason: "delisting", round_number: 3 }),
      ],
    );
    expect(done.map((e) => (e.kind === "order" ? e.order.id : e.fill.id))).toEqual(["gone", "a", "call"]);
  });
});

describe("order helpers", () => {
  it("counts shares already promised to open closing orders", () => {
    const orders = [
      order({ side: "sell", quantity: 5 }),
      order({ id: "b", side: "sell", quantity: null, notional: 100 }),
      order({ id: "c", side: "sell", status: "filled", quantity: 7 }),
      order({ id: "d", side: "buy", quantity: 3 }),
    ];
    expect(pendingClose(orders, 1, "sell", 50)).toBeCloseTo(7, 9);
  });

  it("lists the prices that matter on a chart: cost, then open orders", () => {
    const orders = [
      order({ id: "a", limit_price: 40 }),
      order({ id: "b", side: "sell", order_type: "stop", limit_price: null, stop_price: 35 }),
      order({ id: "c", order_type: "stop_limit", stop_price: 52, limit_price: 53 }),
      order({ id: "d", order_type: "stop_limit", stop_price: 54, limit_price: 55, triggered: true }),
      order({ id: "e", status: "filled", limit_price: 1 }),
      order({ id: "f", slot: 2, limit_price: 2 }),
      order({ id: "g", order_type: "market", limit_price: null }),
    ];
    expect(priceLevels({ averageCost: 50.2 }, orders, 1).map((l) => [l.text, l.price])).toEqual([
      ["Avg cost", 50.2],
      ["Buy limit", 40],
      ["Sell stop", 35],
      ["Buy stop", 52],
      ["Buy limit", 53],
      ["Buy limit", 55],
    ]);
    expect(priceLevels(null, [], 1)).toEqual([]);
  });

  it("offers the sides a position allows", () => {
    expect(ticketSides(10, true)).toEqual(["buy", "sell"]);
    expect(ticketSides(-10, true)).toEqual(["buy_to_cover", "sell_short"]);
    expect(ticketSides(0, true)).toEqual(["buy", "sell_short"]);
    expect(ticketSides(0, false)).toEqual(["buy"]);
  });
});

describe("account series", () => {
  const round = (n: number, start: number, days: number[]): MarketAccountRoundRow => ({
    player_id: "p",
    session_id: "s",
    round_number: n,
    nlv_start: start,
    nlv_end: days[days.length - 1],
    daily_nlv: days,
    traded: 0,
  });
  const rounds = [round(2, 105, [104, 110]), round(1, 100, [101, 103, 105])];

  it("starts at the starting cash and runs through every day, in round order", () => {
    const s = accountSeries(rounds, 100);
    expect(s.map((p) => p.value)).toEqual([100, 101, 103, 105, 104, 110]);
    expect(s.map((p) => p.round)).toEqual([0, 1, 1, 1, 2, 2]);
  });

  it("slices the last period from the close before it", () => {
    const s = accountSeries(rounds, 100);
    expect(sliceAccountSeries(s, "period", "quarter", 2).map((p) => p.value)).toEqual([105, 104, 110]);
    expect(sliceAccountSeries(s, "all", "quarter", 2)).toHaveLength(6);
  });

  it("marks where each round begins, thinned to fit", () => {
    const s = accountSeries(rounds, 100);
    expect(roundTicks(s, 6, (r) => `Q${r}`)).toEqual([
      { x: 1, text: "Q1" },
      { x: 4, text: "Q2" },
    ]);
    expect(roundTicks(s, 1, (r) => `Q${r}`)).toEqual([{ x: 1, text: "Q1" }]);
    expect(roundTicks([], 6, String)).toEqual([]);
  });

  it("reads the latest round's change whatever order the rows come in", () => {
    const c = lastRoundChange(rounds);
    expect(c?.change).toBe(5);
    expect(c?.pct).toBeCloseTo(5 / 105, 9);
    expect(lastRoundChange([])).toBeNull();
    expect(lastRoundChange([round(1, 0, [10])])?.pct).toBeNull();
  });

  it("shares the account out, signed, and not at all when it is worth nothing", () => {
    expect(accountShare(250, 1000)).toBe(0.25);
    expect(accountShare(-100, 1000)).toBe(-0.1);
    expect(accountShare(100, 0)).toBeNull();
  });

  it("draws a listing's line over the same window as its change", () => {
    const year = Array.from({ length: 52 }, (_, i) => 100 + i);
    const quarter = trendOf({ prev: 160, spark: year }, "period", "quarter");
    // a year that rose, a quarter that fell: the line falls with its figure
    expect(quarter.matches).toBe(true);
    expect(quarter.values).toEqual([160, ...year.slice(-13)]);
    expect(trendOf({ prev: 160, spark: year }, "period", "month").values).toEqual([160, 148, 149, 150, 151]);
    expect(trendOf({ prev: 90, spark: year }, "period", "year").values).toEqual([90, ...year]);
    // before round 1 the change covers the past year, whatever the period
    expect(trendOf({ prev: 90, spark: year }, "year", "week").values).toEqual([90, ...year]);
    // the line ends at the latest price, which is what the change ends on
    expect(quarter.values[quarter.values.length - 1]).toBe(151);
  });

  it("falls back to the past year, and says so, where the change has no line", () => {
    const spark = [100, 101, 102];
    expect(trendOf({ prev: 101, spark }, "period", "week")).toEqual({ values: spark, matches: false });
    expect(trendOf({ prev: null, spark }, "period", "quarter")).toEqual({ values: spark, matches: false });
  });

  it("offers only ranges that show something new", () => {
    expect(accountRanges("quarter", 1)).toEqual([]);
    expect(accountRanges("quarter", 4)).toEqual(["period", "all"]);
    expect(accountRanges("quarter", 5)).toEqual(["period", "year", "all"]);
    expect(accountRanges("year", 3)).toEqual(["period", "all"]);
    expect(accountRanges("week", 53)).toEqual(["period", "year", "all"]);
  });
});

describe("price ranges", () => {
  const bars: DailyBar[] = [];
  for (let d = -800; d <= 100; d += 1) bars.push([d, d < 0 ? -1 : 1, 1, 1, 10, 10, 10, 10 + d / 100]);

  it("offers ranges shorter than the history, then All", () => {
    expect(priceRanges(bars)).toEqual(["1m", "3m", "1y", "all"]);
    expect(priceRanges(bars.slice(0, 1))).toEqual([]);
  });

  it("slices from the bar before the range starts", () => {
    const m = slicePriceRange(bars, "1m");
    expect(m[m.length - 1][0]).toBe(100);
    expect(m[0][0]).toBe(68);
    expect(slicePriceRange(bars, "all")).toBe(bars);
  });

  it("slices a period from the close before it", () => {
    const p = periodSlice(bars, 10, 20);
    expect(p[0][0]).toBe(9);
    expect(p[p.length - 1][0]).toBe(20);
    expect(p).toHaveLength(12);
    expect(periodSlice(bars, -800, -799).map((b) => b[0])).toEqual([-800, -799]);
    expect(periodSlice(bars, 500, 600)).toEqual([]);
  });

  it("merges days into candles without losing a price", () => {
    const b: DailyBar[] = [
      [1, 1, 1, 2, 10, 12, 9, 11],
      [2, 1, 1, 3, 11, 13, 10, 12],
      [3, 1, 1, 4, 12, 20, 11, 15],
      [4, 1, 1, 5, 15, 16, 5, 6],
      [5, 1, 1, 6, 6, 8, 6, 7],
    ];
    // five days into at most three: two whole pairs, and the oldest day alone
    expect(candleBars(b, 3)).toEqual([
      [1, 1, 1, 2, 10, 12, 9, 11],
      [3, 1, 1, 4, 11, 20, 10, 15],
      [5, 1, 1, 6, 15, 16, 5, 7],
    ]);
    expect(candleBars(b, 5)).toBe(b);
    expect(hasCandles(b)).toBe(true);
    expect(hasCandles([[1, 1, 1, 2, 10, 10, 10, 10]])).toBe(false);
  });

  it("downsamples evenly and keeps both ends", () => {
    const pts = Array.from({ length: 1000 }, (_, i) => i);
    const d = downsample(pts, 100);
    expect(d).toHaveLength(100);
    expect(d[0]).toBe(0);
    expect(d[99]).toBe(999);
    expect(downsample(pts.slice(0, 50), 100)).toHaveLength(50);
  });
});

describe("the market list", () => {
  it("sorts by name or change, missing changes last", () => {
    const rows = listingsOf(
      instruments,
      snapshot([quote(0, 100, 0.01), quote(1, 1, 0.1), quote(2, 1, null), quote(3, 1, -0.3)]),
    ).filter((l) => l.kind === "equity");
    expect(sortListings(rows, "name").map((l) => l.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(sortListings(rows, "gainers").map((l) => l.slot)).toEqual([1, 3, 2]);
    expect(sortListings(rows, "losers").map((l) => l.slot)).toEqual([3, 1, 2]);
  });

  it("searches by ticker first, then by name or sector", () => {
    expect(searchListings(listings, "al").map((l) => l.slot)).toEqual([1]);
    expect(searchListings(listings, " CHAR ").map((l) => l.slot)).toEqual([3]);
    expect(searchListings(listings, "technology").map((l) => l.slot)).toEqual([1, 2, 3]);
    expect(searchListings(listings, "r").map((l) => l.slot)).toEqual([2, 3]);
    expect(searchListings(listings, "")).toBe(listings);
    expect(searchListings(listings, "zzz")).toEqual([]);
  });

  it("finds movers among live companies only", () => {
    const rows = listingsOf(
      instruments,
      snapshot([quote(0, 100, 0.5), quote(1, 1, 0.1), quote(2, 1, -0.05, true), quote(3, 1, -0.3)]),
    );
    const m = moversOf(rows);
    expect(m.up.map((l) => l.slot)).toEqual([1]);
    expect(m.down.map((l) => l.slot)).toEqual([3]);
  });
});

describe("periodCashflows", () => {
  const row = (kind: MarketLedgerRow["kind"], amount: number, round = 1): MarketLedgerRow => ({
    id: `${kind}${amount}`,
    session_id: "s",
    player_id: "p",
    round_number: round,
    game_day: 1,
    kind,
    amount,
    slot: null,
    fill_id: null,
    note: null,
    created_at: "",
  });

  it("sums the period's cash events by kind, leaving trades out", () => {
    const flows = periodCashflows(
      [
        row("trade", -5000),
        row("dividend", 50),
        row("dividend", 5),
        row("interest", 702.579313),
        row("borrow_fee", -0.926847),
        row("commission", -4),
        row("dividend", 99, 2),
        row("forced_liquidation", 100),
      ],
      1,
    );
    expect(flows.map((f) => f.kind)).toEqual(["dividend", "interest", "borrow_fee", "commission"]);
    expect(flows[0].amount).toBe(55);
  });
});

describe("rangePosition", () => {
  it("places a value inside its range, clamped", () => {
    expect(rangePosition(15, 10, 20)).toBe(0.5);
    expect(rangePosition(25, 10, 20)).toBe(1);
    expect(rangePosition(5, 5, 5)).toBe(0.5);
  });
});
