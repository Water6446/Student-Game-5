"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSupabaseUser } from "@/components/use-supabase-user";
import { canHost } from "@/lib/auth/can-host";
import { AppBar } from "@/components/markets/AppBar";
import { DeskSkeleton } from "@/components/markets/DeskStates";
import { TradingSetupForm } from "@/components/markets/host/TradingSetupForm";
import { deskButton } from "@/components/markets/ui";
import { TRADE_NEW } from "@/lib/markets/routes";

// Hosts only, like /host: anyone else goes to log in and comes back here.
export default function NewTradingSessionPage() {
  const router = useRouter();
  const { supabase, user, loading } = useSupabaseUser();
  const allowed = canHost(user);
  useEffect(() => {
    if (!loading && !allowed) router.replace(`/login?next=${encodeURIComponent(TRADE_NEW)}`);
  }, [loading, allowed, router]);

  if (loading || !allowed) return <DeskSkeleton label="Loading" layout="host" />;
  return (
    <div className="min-h-dvh">
      <AppBar
        home={{ href: "/host", label: "Back to your dashboard" }}
        end={
          <Link href="/host" className={deskButton("ghost", "sm")}>
            Dashboard
          </Link>
        }
      />
      <main>
        <TradingSetupForm supabase={supabase} />
      </main>
    </div>
  );
}
