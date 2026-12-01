import { describe, expect, it } from "vitest";
import { TRADING_DEFAULTS as DEFAULTS, type TradingConfig } from "./config";
import { configSummary, roundsLine, timerLine } from "./summary";

// a created session always says which market it played
const TRADING_DEFAULTS: TradingConfig = { ...DEFAULTS, market_data: "historical" };

describe("the setup in plain words", () => {
  it("sums up the standard setup", () => {
    expect(roundsLine(TRADING_DEFAULTS)).toBe("25 quarters (6.25 years of market time)");
    expect(configSummary(TRADING_DEFAULTS)).toEqual([
      "$10,000 each to trade 25 large US companies and an index fund",
      "Real prices from a hidden era: names and dates are revealed at the end",
      "No timer: trading stays open until you close the round",
      "Margin up to 2× the account, short selling on",
      "0.1% spread on every trade, no commission",
      "Standard friction: a review screen before every order",
      "Headlines each round · late joiners are locked out once it starts",
    ]);
  });

  it("follows the options", () => {
    const c = { ...TRADING_DEFAULTS, margin_enabled: false, commission: 4.95, friction_profile: "low" as const };
    const lines = configSummary(c);
    expect(lines[3]).toBe("No margin; short sales are fully backed by cash");
    expect(lines[4]).toBe("0.1% spread on every trade and $4.95 per order");
    expect(lines[5]).toBe("Low friction: orders go straight from the ticket");
    expect(configSummary({ ...c, shorting_enabled: false })[3]).toBe("No margin and no short selling");
    expect(roundsLine({ ...TRADING_DEFAULTS, period: "week", num_rounds: 1 })).toBe(
      "1 week (1 week of market time)",
    );
    expect(configSummary({ ...TRADING_DEFAULTS, friction_overrides: { review_step: false } })[5]).toBe(
      "Standard friction, customized: orders go straight from the ticket",
    );
    expect(configSummary({ ...TRADING_DEFAULTS, friction_assignment: "per_player" })[5]).toBe(
      "Friction: low or high, assigned at random",
    );
    expect(configSummary({ ...TRADING_DEFAULTS, research_mode: true })[7]).toBe(
      "Research mode: a consent screen first; only students who agree are recorded",
    );
    expect(roundsLine({ ...TRADING_DEFAULTS, period: "half", num_rounds: 4 })).toBe(
      "4 halves (2 years of market time)",
    );
  });

  it("names the market, or leaves it out until the setup form knows it", () => {
    const sim = configSummary({ ...TRADING_DEFAULTS, market_data: "simulated" });
    expect(sim[0]).toBe("$10,000 each to trade 25 companies and an index fund");
    expect(sim[1]).toBe("A simulated market: generated prices, with booms and crashes");
    const unknown = configSummary(DEFAULTS);
    expect(unknown).toHaveLength(6);
    expect(unknown[1]).toBe("No timer: trading stays open until you close the round");
  });

  it("says how long each round stays open", () => {
    expect(timerLine({ round_seconds: 90 })).toBe("90 s to trade each round");
    expect(configSummary({ ...TRADING_DEFAULTS, round_seconds: 120 })[2]).toBe(
      "120 s to trade each round",
    );
  });

  it("reads an emptied box as a dash, never NaN", () => {
    const lines = configSummary({ ...TRADING_DEFAULTS, starting_wealth: NaN, initial_margin: NaN });
    expect(lines[0]).toBe("— each to trade 25 large US companies and an index fund");
    expect(lines[3]).toBe("Margin up to —× the account, short selling on");
    expect(roundsLine({ ...TRADING_DEFAULTS, num_rounds: NaN })).toBe("— quarters");
    expect(timerLine({ round_seconds: NaN })).toBe("— s to trade each round");
  });
});
