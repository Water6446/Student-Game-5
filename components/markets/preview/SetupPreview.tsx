"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppBar } from "@/components/markets/AppBar";
import { TradingSetupForm } from "@/components/markets/host/TradingSetupForm";
import { PreviewBar } from "./PreviewBar";

// Create reaches no database here: it says so where a server error would show.
// It does say both markets are loaded, so the market choice shows.
const NO_DB = {
  rpc: async (fn: string) =>
    fn === "get_market_data_options"
      ? { data: { historical: true, simulated: true }, error: null }
      : { data: null, error: { message: "Preview: nothing is created here." } },
} as unknown as SupabaseClient;

/** DEV ONLY: the setup form, without the host sign-in the real page needs. */
export function SetupPreview() {
  return (
    <>
      <PreviewBar view="setup" phase="lobby" round={1} />
      <AppBar home={{ href: "/host", label: "Back to your dashboard" }} />
      <main>
        <TradingSetupForm supabase={NO_DB} />
      </main>
    </>
  );
}
