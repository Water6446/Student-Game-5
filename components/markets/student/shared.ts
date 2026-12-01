// What both of the student's layouts (phone and desk) say about the same model.

import { periodCode, periodNoun } from "@/lib/markets/clock";
import { upcomingRound } from "@/lib/markets/trading/phase";
import type { TradingModel } from "./model";

export const capitalize = (s: string) => (s.length > 0 ? s[0].toUpperCase() + s.slice(1) : s);

/** An idempotency key for an order: a retried tap returns the first attempt's order. */
export function newOrderRef(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Why this instrument cannot be traded right now, or null when it can. */
export function closedReason(model: TradingModel, slot: number): string | null {
  const listing = model.listings.find((l) => l.slot === slot);
  const held = model.positions.some((p) => p.slot === slot);
  if (listing?.quote?.delisted) return "This company no longer trades.";
  switch (model.phase) {
    case "open":
      return model.account.frozen && !held ? "Your account is frozen: you can only close positions." : null;
    case "lobby":
      return "Trading opens when the professor starts the game.";
    case "finished":
      return "The game is over.";
    default:
      return `Trading opens with the next ${periodNoun(model.cfg.period).toLowerCase()}.`;
  }
}

/** The period an order placed now would fill in, for the charts: "Q4". */
export function aheadCode(model: TradingModel): string | null {
  const next = upcomingRound(model.phase, model.round, model.cfg.num_rounds);
  return next == null ? null : periodCode(model.cfg.period, next);
}

/** One line on where the round stands: what the student can do right now. */
export function phaseLine(model: TradingModel): string | null {
  const noun = periodNoun(model.cfg.period).toLowerCase();
  switch (model.phase) {
    case "open":
      return `Orders fill as this ${noun} plays out.`;
    case "closed":
      return `Waiting for the ${noun} to play out…`;
    case "revealed":
      return model.round < model.cfg.num_rounds
        ? `That ${noun} is in. The next one opens soon.`
        : "That was the last one. Final results are next.";
    case "loading":
      return `Getting the next ${noun} ready…`;
    default:
      return null;
  }
}
