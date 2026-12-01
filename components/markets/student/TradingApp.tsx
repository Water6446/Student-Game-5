"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DESK_QUERY, useMediaQuery } from "@/components/markets/use-media-query";
import { ConsentScreen } from "@/components/research/ConsentScreen";
import type { TradingActions, TradingModel } from "./model";
import { PeriodReveal } from "./PeriodReveal";
import { PhoneApp, type PhoneTab } from "./PhoneApp";
import { TradingFinished } from "./TradingFinished";
import { Workspace } from "./Workspace";

/** The stock a history entry stands for, if any. */
const stockIn = (state: unknown): number | null => {
  const slot = (state as { tradeStock?: unknown } | null)?.tradeStock;
  return typeof slot === "number" ? slot : null;
};

/**
 * The student's paper trading app. It picks the layout (the desktop workspace
 * from 1024px up, the phone app below that), keeps what both share (which
 * stock is open, which reveal has been seen), and puts the period reveal, the
 * consent screen and the end of the game in front of them. It renders a
 * TradingModel and calls TradingActions; it never touches the database.
 */
export function TradingApp({ model, actions }: { model: TradingModel; actions: TradingActions }) {
  const { phase, round, knobs } = model;
  const desk = useMediaQuery(DESK_QUERY);
  const [tab, setTab] = useState<PhoneTab>("home");
  // A refresh keeps the stock that was open.
  const [stock, setStock] = useState<number | null>(() =>
    typeof window === "undefined" ? null : stockIn(window.history.state),
  );
  const [reviewingConsent, setReviewingConsent] = useState(false);
  // The last reveal this student dismissed, kept across a refresh.
  const seenKey = `trade-reveal-seen:${model.sessionId}`;
  const [seenReveal, setSeenRevealState] = useState<number | null>(() => {
    try {
      const v = window.sessionStorage.getItem(seenKey);
      return v == null ? null : Number(v);
    } catch {
      return null;
    }
  });
  const setSeenReveal = (r: number) => {
    setSeenRevealState(r);
    try {
      window.sessionStorage.setItem(seenKey, String(r));
    } catch {
      // private mode: the reveal shows again after a refresh, which is harmless
    }
  };
  const log = actions.log;

  // Each phase change, as this student saw it (round-phase timestamps, Q14).
  useEffect(() => {
    log("phase_seen", { phase, round });
  }, [log, phase, round]);

  // An open stock is a history entry: Back closes the phone's stock page, and
  // returns the desk to the account.
  const stockRef = useRef<number | null>(null);
  stockRef.current = stock;
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setStock(stockIn(e.state));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const openStock = useCallback(
    (slot: number, from: string) => {
      if (stockRef.current === slot) return;
      log("stock_view", { slot, from });
      if (stockRef.current == null) window.history.pushState({ tradeStock: slot }, "");
      else window.history.replaceState({ tradeStock: slot }, "");
      setStock(slot);
    },
    [log],
  );
  const closeStock = useCallback(() => {
    if (stockIn(window.history.state) != null) window.history.back();
    else setStock(null);
  }, []);

  const showReveal =
    phase === "revealed" && seenReveal !== round && model.accountRounds.some((r) => r.round_number === round);

  if (phase === "finished") {
    return <TradingFinished model={model} actions={actions} />;
  }

  // Research mode: the consent screen comes before play, and again on request.
  if (model.research.mode && (model.research.consent === null || reviewingConsent)) {
    return (
      <ConsentScreen
        changing={model.research.consent !== null}
        onCancel={() => setReviewingConsent(false)}
        onAnswer={async (yes) => {
          const err = await actions.answerConsent(yes);
          if (!err) setReviewingConsent(false);
          return err;
        }}
      />
    );
  }

  const shared = {
    model,
    actions,
    stock,
    onOpenStock: openStock,
    onCloseStock: closeStock,
    onReviewConsent: () => {
      log("consent_review");
      setReviewingConsent(true);
    },
  };

  return (
    <>
      {desk ? <Workspace {...shared} /> : <PhoneApp {...shared} tab={tab} onTab={setTab} />}

      {showReveal ? (
        <PeriodReveal
          model={model}
          actions={actions}
          celebrate={knobs.celebrate_fills}
          onDone={() => {
            log("reveal_dismiss", { round });
            setSeenReveal(round);
            setTab("home");
          }}
        />
      ) : null}
    </>
  );
}
