"use client";

import type { ReactNode } from "react";
import { AppBar } from "@/components/markets/AppBar";
import { RoundMeter } from "@/components/markets/RoundMeter";
import { MarketStatus } from "@/components/markets/ui";
import { useCountdown } from "@/components/markets/use-countdown";
import type { TradingModel } from "./model";

/** The phone's top bar: where the game is and whether the market is open. */
export function PhoneBar({ model, start }: { model: TradingModel; start?: ReactNode }) {
  const secs = useCountdown(model.phase === "open" ? model.closesAt : null);
  return (
    <AppBar start={start} end={<MarketStatus phase={model.phase} secs={secs} />}>
      {start ? null : <RoundMeter cfg={model.cfg} round={model.round} phase={model.phase} />}
    </AppBar>
  );
}
