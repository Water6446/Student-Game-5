import { describe, expect, it } from "vitest";
import { tradingPhase, upcomingRound } from "./phase";

describe("upcomingRound", () => {
  it("is the round still to be played", () => {
    expect(upcomingRound("lobby", 0, 8)).toBe(1);
    expect(upcomingRound("open", 3, 8)).toBe(3);
    expect(upcomingRound("closed", 3, 8)).toBe(3);
    expect(upcomingRound("loading", 4, 8)).toBe(4);
    expect(upcomingRound("revealed", 3, 8)).toBe(4);
  });

  it("is nothing after the last round", () => {
    expect(upcomingRound("revealed", 8, 8)).toBeNull();
    expect(upcomingRound("finished", 8, 8)).toBeNull();
  });
});

describe("tradingPhase", () => {
  it("follows the session first", () => {
    expect(tradingPhase("lobby", "loading", null)).toBe("lobby");
    expect(tradingPhase("finished", "revealed", null)).toBe("finished");
  });

  it("is open until the clock runs out or the host locks", () => {
    expect(tradingPhase("active", "open", 42)).toBe("open");
    expect(tradingPhase("active", "open", null)).toBe("open");
    expect(tradingPhase("active", "open", 0)).toBe("closed");
    expect(tradingPhase("active", "locked", 30)).toBe("closed");
  });

  it("shows the reveal and the in-between load as their own phases", () => {
    expect(tradingPhase("active", "revealed", null)).toBe("revealed");
    expect(tradingPhase("active", "loading", null)).toBe("loading");
  });
});
