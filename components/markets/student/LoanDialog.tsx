"use client";

import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { clsx } from "@/components/clsx";
import { AlertTriangle, ChartLine, Coins, Wallet } from "@/components/icons";
import { Btn, Row } from "@/components/markets/ui";
import { trapTab } from "@/components/markets/trap-focus";
import type { LogFn } from "@/components/use-behavior-log";
import { centsText } from "@/lib/markets/format";
import type { TradingConfig } from "@/lib/markets/trading/config";
import { loanPoints, type LoanPlan, type LoanPointKind } from "@/lib/markets/trading/loan";

const ICON: Record<LoanPointKind, typeof Coins> = {
  interest: Coins,
  swings: ChartLine,
  sale: AlertTriangle,
  payback: Wallet,
};

/** A double tap on the button that opened this must not answer it as well. */
const SETTLE_MS = 500;

/**
 * The popup before anything that takes out a loan or adds to one, at every
 * friction level: how much is borrowed, and what that means in this order's
 * own numbers. Nothing is sent until the student agrees.
 *
 * It sits over whatever asked for it, the phone's ticket included, so it is
 * portalled to <body> and keeps its key presses to itself. Focus starts on the
 * way out. Escape or a click outside also goes back. The plan is live: if the
 * loan changes while this is open, so do the figures and what is agreed to.
 */
export function LoanDialog({
  step,
  plan,
  cfg,
  summary,
  afterOpenOrders = false,
  mayNotFill = false,
  blocked = null,
  detail,
  log,
  onAgree,
  onBack,
  onUseCash,
}: {
  /** what agreeing does next */
  step: "place" | "review" | "cancel";
  plan: LoanPlan;
  cfg: TradingConfig;
  /** the order, in words */
  summary: string;
  /** open orders have a claim on the cash too */
  afterOpenOrders?: boolean;
  /** a limit or stop order, which borrows only if it fills */
  mayNotFill?: boolean;
  /** why agreeing would not work right now */
  blocked?: string | null;
  /** what this is about, for the research log */
  detail: Record<string, unknown>;
  log: LogFn;
  onAgree: (agreed: { borrow: number; ms: number }) => void;
  onBack: () => void;
  /** offers to bring the order down to the student's own cash */
  onUseCash?: () => void;
}) {
  const uid = useId();
  const panel = useRef<HTMLDivElement>(null);
  const backBtn = useRef<HTMLButtonElement>(null);
  const shownAt = useRef(0);

  const entry = (extra?: Record<string, unknown>) => ({
    ...detail,
    kind: "margin",
    borrow: Math.round(plan.borrowed * 100) / 100,
    ...extra,
  });

  useEffect(() => {
    if (shownAt.current === 0) {
      shownAt.current = Date.now();
      log("risk_shown", entry());
    }
    const opener = document.activeElement as HTMLElement | null;
    backBtn.current?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const waited = () => Date.now() - shownAt.current;
  function decline(then: () => void, to: "back" | "cash") {
    log("risk_declined", entry({ ms: waited(), to }));
    then();
  }
  function agree() {
    const ms = waited();
    if (ms < SETTLE_MS) return;
    log("risk_accepted", entry({ ms }));
    onAgree({ borrow: plan.borrowed, ms });
  }
  function onKeyDown(e: KeyboardEvent) {
    // React passes events up to whatever rendered this, not to <body>
    e.stopPropagation();
    if (e.key === "Escape") decline(onBack, "back");
    else trapTab(e, panel.current);
  }

  const cancelling = step === "cancel";
  const adds = plan.loan - plan.borrowed >= 0.005;
  const amount = centsText(plan.borrowed);
  const title = `${cancelling ? "Cancelling this" : "This order"} ${adds ? "adds to your loan" : "takes out a loan"}`;
  const lead = cancelling
    ? "This sale was going to pay for your other orders. Without it, they'd need a margin loan."
    : plan.fromCash >= 0.005
      ? "It costs more than your cash, so you'd borrow the rest. That's a margin loan."
      : "You have no cash left to spend, so you'd borrow all of it. That's a margin loan.";
  const cashShare = plan.cost > 0 ? (plan.fromCash / plan.cost) * 100 : 0;

  return createPortal(
    <div
      // like the ticket: keeps Escape from closing the stock page underneath
      data-trade-ticket
      onKeyDown={onKeyDown}
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 animate-fade-in bg-black/50"
        onClick={() => {
          if (waited() >= SETTLE_MS) decline(onBack, "back");
        }}
      />
      <div
        ref={panel}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        aria-describedby={`${uid}-body`}
        tabIndex={-1}
        className="relative flex max-h-[94dvh] w-full max-w-md animate-sheet-up flex-col rounded-t-2xl bg-surface text-left shadow-[var(--desk-float)] outline-none sm:animate-pop-in sm:rounded-2xl"
      >
        <div className="flex items-start gap-3 border-b-hair border-line px-5 py-4">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg text-brand-strong">
            <AlertTriangle aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id={`${uid}-title`} className="text-lg leading-6 text-ink">
              {title}
            </h2>
            <p className="num mt-0.5 text-[13px] text-ink-muted">{summary}</p>
          </div>
        </div>

        <div
          id={`${uid}-body`}
          // reachable by keyboard, so it can be scrolled on a short screen
          tabIndex={0}
          className="focus-inset min-h-0 flex-1 overflow-y-auto px-5 py-4"
        >
          <p className="text-sm text-ink">{lead}</p>

          {cancelling ? null : (
            <div aria-hidden="true" className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              {cashShare > 0 ? <span className="bg-play" style={{ width: `${cashShare}%` }} /> : null}
              <span className="min-w-1 flex-1 bg-brand" />
            </div>
          )}
          <dl className="mt-1.5">
            {cancelling ? null : (
              <>
                <Row label="Estimated cost">{centsText(plan.cost)}</Row>
                <Row
                  label={
                    <>
                      <Swatch className="bg-play" />
                      {afterOpenOrders ? "From your cash, after open orders" : "From your cash"}
                    </>
                  }
                >
                  {centsText(plan.fromCash)}
                </Row>
              </>
            )}
            <Row
              strong
              label={
                <>
                  {cancelling ? null : <Swatch className="bg-brand" />}
                  You&apos;d borrow
                </>
              }
            >
              {amount}
            </Row>
            {adds ? <Row label="Your loan would then be">{centsText(plan.loan)}</Row> : null}
          </dl>
          {mayNotFill ? <p className="text-xs text-ink-subtle">You only borrow if the order fills.</p> : null}

          <ul className="mt-3 space-y-2.5 border-t-hair border-line pt-3">
            {loanPoints(plan, cfg).map((p) => {
              const Icon = ICON[p.kind];
              return (
                <li key={p.kind} className="flex gap-3 text-[13px] leading-5 text-ink-muted">
                  <Icon aria-hidden="true" className="mt-0.5 shrink-0 text-base text-ink-subtle" />
                  <p className="min-w-0">
                    <span className="font-semibold text-ink">{p.title}.</span> {p.text}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-2 border-t-hair border-line px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
          {blocked ? (
            <p role="status" className="text-center text-[13px] font-medium text-ink">
              {blocked}
            </p>
          ) : null}
          <Btn size="lg" className="w-full !whitespace-normal" disabled={blocked != null} onClick={agree}>
            {step === "place"
              ? `Borrow ${amount} and place order`
              : step === "review"
                ? `Borrow ${amount} and review order`
                : `Cancel the sale and borrow ${amount}`}
          </Btn>
          <div className={clsx("grid gap-2", onUseCash && "grid-cols-2")}>
            {onUseCash ? (
              <Btn variant="outline" className="!px-2" onClick={() => decline(onUseCash, "cash")}>
                Use only my cash
              </Btn>
            ) : null}
            <Btn ref={backBtn} variant="outline" onClick={() => decline(onBack, "back")}>
              {cancelling ? "Keep the sale" : "Go back"}
            </Btn>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Ties a figure to its part of the bar. */
function Swatch({ className }: { className: string }) {
  return <span aria-hidden="true" className={clsx("h-2.5 w-2.5 shrink-0 rounded-sm", className)} />;
}
