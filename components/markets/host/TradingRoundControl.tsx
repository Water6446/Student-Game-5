"use client";

import { useMemo, useState, type ReactNode } from "react";
import { clsx } from "@/components/clsx";
import { formatCountdown, formatGameMonth, periodNoun } from "@/lib/markets/clock";
import { classLines, indexPath, periodChanges, rankMoves } from "@/lib/markets/trading/host";
import { isSimulatedMarket } from "@/lib/markets/trading/config";
import { CountUp } from "@/components/ui";
import { ArrowRight, Flag, Lock, Plus, Trash } from "@/components/icons";
import { useConfirm } from "@/components/ConfirmDialog";
import { useHotkeys } from "@/components/use-hotkeys";
import { keepKeys } from "@/components/markets/keep-keys";
import { RoundMeter } from "@/components/markets/RoundMeter";
import { Btn, Change, MarketStatus, Notice, PaneHead, type DeskButtonVariant } from "@/components/markets/ui";
import { ResearchExport } from "@/components/research/ResearchExport";
import { ClassChart } from "./ClassChart";
import type { HostActions, HostModel } from "./model";
import {
  DevDataBanner,
  Disclosure,
  HostBar,
  HostStandings,
  Progress,
  RealDates,
  SettingsDisclosure,
  splitMovers,
  TickerLine,
} from "./parts";

const EXTEND_SECONDS = 30;

/**
 * The host's live screen while a game runs, filling the window from 1024px up.
 * The panel on the right holds the one action that does the next thing (Lock &
 * reveal → Next quarter → … → Finish game), always in view, over the round's
 * clock and order count, then the period's result. The class chart and the
 * standings fill the rest; the real dates hide behind a host-only control. On
 * a phone the panel comes first and the page scrolls.
 */
export function TradingRoundControl({ model, actions }: { model: HostModel; actions: HostActions }) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the student picked out on the chart and in the standings together
  const [active, setActive] = useState<string | null>(null);
  const { cfg, phase, round } = model;
  const noun = periodNoun(cfg.period);
  const last = round >= cfg.num_rounds;

  async function run(fn: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    const e = await fn();
    setBusy(false);
    if (e) setError(e);
  }

  async function finishEarly() {
    const ok = await confirm({
      title: "Finish the game early?",
      body: (
        <>
          <p>
            You&apos;re at {noun.toLowerCase()} {round} of {cfg.num_rounds}. The game ends now: no more trading,
            students see their final results
            {isSimulatedMarket(cfg) ? "" : " and the real companies"}.
          </p>
          <p>This cannot be undone.</p>
        </>
      ),
      confirmLabel: "Finish game",
      tone: "danger",
    });
    if (ok) void run(actions.finish);
  }

  async function deleteSession() {
    const ok = await confirm({
      title: `Delete session ${model.joinCode}?`,
      body: "This permanently removes every player, order and trade in it. It cannot be undone.",
      confirmLabel: "Delete session",
      tone: "danger",
    });
    if (ok) void run(actions.deleteSession);
  }

  // The pinned button and its keyboard shortcut read the SAME choice.
  const primary: {
    label: string;
    run: () => void;
    disabled: boolean;
    variant?: DeskButtonVariant;
    icon?: ReactNode;
  } | null =
    phase === "loading"
      ? null
      : phase === "open"
        ? {
            label: "Lock & reveal",
            run: () => run(actions.lockAndReveal),
            disabled: busy || model.settling,
            icon: <Lock />,
          }
        : phase === "closed"
          ? {
              label: busy ? "Revealing…" : "Reveal the market",
              run: () => run(actions.lockAndReveal),
              disabled: busy,
            }
          : last
            ? {
                label: "Finish game",
                run: () => run(actions.finish),
                disabled: busy,
                icon: <Flag />,
              }
            : {
                label: `Next ${noun.toLowerCase()}`,
                run: () => run(actions.next),
                disabled: busy,
                icon: <ArrowRight />,
              };
  const primaryReady = primary != null && !primary.disabled;
  useHotkeys(primaryReady ? { space: () => primary!.run(), enter: () => primary!.run() } : {});

  const roster = useMemo(() => new Set(model.players.map((p) => p.id)), [model.players]);
  const moves = useMemo(
    () => rankMoves(model.rounds, model.allocations, (id) => roster.has(id)),
    [model.rounds, model.allocations, roster],
  );
  const changes = useMemo(
    () => periodChanges(model.rounds, model.allocations),
    [model.rounds, model.allocations],
  );
  const lines = useMemo(
    () => classLines(model.players, model.rounds, model.allocations, cfg.starting_wealth),
    [model.players, model.rounds, model.allocations, cfg.starting_wealth],
  );
  const index = useMemo(
    () => indexPath(model.periods, cfg.starting_wealth),
    [model.periods, cfg.starting_wealth],
  );

  return (
    <div className="flex min-h-dvh flex-col lg:h-[calc(100dvh-var(--desk-top,0px))] lg:min-h-[600px]">
      <HostBar sessionId={model.sessionId} joinCode={model.joinCode} title={model.title}>
        <RoundMeter cfg={cfg} round={round} phase={phase} className="shrink-0" />
        {/* the panel below has the clock */}
        <MarketStatus phase={phase} secs={null} className="ml-2 hidden sm:inline-flex" />
      </HostBar>
      {model.devData ? <DevDataBanner /> : null}

      <div className="grid gap-px bg-line lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_344px] xl:grid-cols-[minmax(0,1fr)_384px]">
        <aside
          aria-label="Run the round"
          className="pane-scroll flex flex-col bg-surface lg:order-last lg:min-h-0"
        >
          {/* Pinned first, so Lock & reveal and Next sit under the same cursor. */}
          <div className="sticky top-0 z-10 border-b-hair border-line bg-surface p-4">
            {primary ? (
              <>
                <Btn
                  size="lg"
                  variant={primary.variant}
                  onClick={primary.run}
                  disabled={primary.disabled}
                  className="w-full"
                >
                  {primary.label}
                  {primary.icon}
                </Btn>
                <p className="mt-2 hidden text-center text-xs text-ink-subtle lg:block">or press Space</p>
              </>
            ) : (
              <>
                <Btn size="lg" variant="outline" disabled className="w-full">
                  Loading {noun.toLowerCase()} {round}…
                </Btn>
                <p className="mt-2 text-center text-xs text-ink-subtle">Syncing with the server…</p>
              </>
            )}
            {error ? (
              <Notice tone="error" className="mt-3">
                {error}
              </Notice>
            ) : null}
          </div>

          <div className="divide-y-hair divide-line border-line max-lg:border-b-0 lg:border-b-hair">
            {phase === "open" || phase === "closed" ? (
              <OpenPanel model={model} busy={busy} onExtend={() => run(() => actions.extend(EXTEND_SECONDS))} />
            ) : phase === "revealed" ? (
              <RevealedPanel model={model} />
            ) : null}

            <SettingsDisclosure cfg={cfg} knobs={model.knobs} conditions={model.conditions} />
            <Disclosure title="Research data so far">
              <ResearchExport
                joinCode={model.joinCode}
                researchMode={cfg.research_mode}
                loadTables={actions.loadResearch}
                loadEvents={actions.loadResearchEvents}
              />
            </Disclosure>
            {isSimulatedMarket(cfg) ? null : (
              <RealDates loadTruth={actions.loadTruth} instruments={model.instruments} />
            )}
            {/* Last, away from the button that gets pressed every round. */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2">
              <Btn variant="ghost" size="sm" onClick={finishEarly} disabled={busy} title="End the game now">
                <Flag /> Finish early
              </Btn>
              <Btn
                variant="ghost"
                size="sm"
                onClick={deleteSession}
                disabled={busy}
                className="!text-loss hover:bg-loss-soft"
              >
                <Trash /> Delete session
              </Btn>
            </div>
          </div>
        </aside>

        <main
          className={clsx(
            "grid min-w-0 gap-px lg:min-h-0",
            lines.length > 0
              ? "max-lg:grid-rows-[20rem_auto] lg:grid-rows-[minmax(220px,1fr)_minmax(0,1.15fr)]"
              : "grid-rows-[auto_minmax(0,1fr)]",
          )}
        >
          <h1 className="sr-only">
            {noun} {round} of {cfg.num_rounds}
          </h1>
          <section aria-label="Class account values" className="min-h-0 bg-surface">
            <ClassChart
              lines={lines}
              index={index}
              period={cfg.period}
              startingCash={cfg.starting_wealth}
              active={active}
              onActive={setActive}
            />
          </section>
          <section className="flex min-h-0 flex-col bg-surface">
            <PaneHead
              title="Standings"
              count={model.players.length || null}
              info="By account value at the last close. Sharpe is annualized from each player's period returns; drawdown is the largest fall from a peak."
            />
            <div
              role="region"
              aria-label="Standings"
              tabIndex={0}
              onKeyDown={keepKeys}
              className="pane-scroll focus-inset min-h-0 flex-1"
            >
              <HostStandings
                standings={model.standings}
                players={model.players}
                moves={moves}
                changes={changes}
                startingCash={cfg.starting_wealth}
                noun={noun}
                manage={actions.manage}
                active={active}
                onActive={setActive}
              />
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

/**
 * While trading is open (or just closed): who has traded and, in a timed game,
 * the clock and more time. With no timer (null seconds) the host just closes it.
 */
function OpenPanel({ model, busy, onExtend }: { model: HostModel; busy: boolean; onExtend: () => void }) {
  const secs = model.secondsLeft;
  const timeUp = secs === 0 && model.roundStatus === "open";
  const locked = model.roundStatus === "locked";
  const urgent = secs != null && secs > 0 && secs <= 10;
  const a = model.activity;
  const total = a?.players ?? model.players.length;
  const traded = a?.players_with_orders ?? null;
  const names = new Map(model.instruments.map((i) => [i.slot, i]));

  return (
    <>
      <section aria-label="Trading" className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div className="min-w-0">
          {locked ? (
            <p className="flex items-center gap-2 text-lg font-semibold text-ink">
              <Lock aria-hidden="true" /> Trading closed
            </p>
          ) : secs == null ? (
            <p className="text-lg font-semibold text-ink">Trading is open</p>
          ) : (
            <p
              role="timer"
              aria-label={`${formatCountdown(secs)} left to trade`}
              className={clsx(
                "num text-5xl font-semibold leading-none tracking-tight transition-colors",
                urgent ? "text-loss" : timeUp ? "text-ink-subtle" : "text-ink",
              )}
            >
              {formatCountdown(secs)}
            </p>
          )}
          <p className="mt-1 text-[13px] text-ink-muted">
            {locked
              ? "Playing out the period…"
              : timeUp
                ? "Time's up: no new orders. Reveal, or add time."
                : secs == null
                  ? "Lock and reveal when the class is ready."
                  : "left to trade"}
          </p>
        </div>
        {model.roundStatus === "open" && secs != null ? (
          <Btn variant="outline" size="sm" onClick={onExtend} disabled={busy}>
            <Plus /> {EXTEND_SECONDS} seconds
          </Btn>
        ) : null}
      </section>

      <section aria-label="Orders this round" className="px-4 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[13px] text-ink-muted">
            {total > 0 && traded === total ? "Everyone has traded" : "Have placed an order"}
          </p>
          <p className="num text-lg font-semibold text-ink">
            {traded == null ? "—" : <CountUp value={traded} duration={400} />}
            <span className="font-medium text-ink-muted"> of {total}</span>
          </p>
        </div>
        <Progress value={traded ?? 0} total={total} className="mt-2" />
        {a && a.orders > 0 ? (
          <p className="num mt-2 text-xs text-ink-subtle">
            {a.orders} order{a.orders === 1 ? "" : "s"} this round
          </p>
        ) : null}
      </section>

      {a && a.most_bought.length > 0 ? (
        <section className="pb-3">
          <PaneHead title="Most bought" />
          <ul className="px-4">
            {a.most_bought.slice(0, 3).map((m) => (
              <TickerLine key={m.slot} instrument={names.get(m.slot)}>
                {m.players} student{m.players === 1 ? "" : "s"}
              </TickerLine>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** After the reveal: what the market did, the movers, the headlines, and how many traded. */
function RevealedPanel({ model }: { model: HostModel }) {
  const p = model.periods.find((x) => x.round_number === model.round);
  const names = new Map(model.instruments.map((i) => [i.slot, i]));
  const noun = periodNoun(model.cfg.period);
  if (!p) {
    return (
      <p role="status" className="px-4 py-4 text-[13px] text-ink-muted">
        Loading the results…
      </p>
    );
  }
  const { up, down } = splitMovers(p);
  const a = model.activity;

  return (
    <>
      <section className="px-4 py-4">
        <h2 className="text-sm text-ink">
          {noun} {model.round} results
        </h2>
        <p className="mt-2 flex items-baseline justify-between gap-3">
          <span className="text-[13px] text-ink-muted">The market</span>
          <Change value={p.index_return} caret className="text-2xl font-semibold" />
        </p>
        {a ? (
          <p className="num mt-1 text-[13px] text-ink-muted">
            {a.players_with_orders} of {a.players} traded this {noun.toLowerCase()}
          </p>
        ) : null}
      </section>

      {up.length > 0 ? (
        <section className="pb-3">
          <PaneHead title="Biggest risers" />
          <ul className="px-4">
            {up.map((m) => (
              <TickerLine key={m.slot} instrument={names.get(m.slot)}>
                <Change value={m.ret} className="font-medium" />
              </TickerLine>
            ))}
          </ul>
        </section>
      ) : null}
      {down.length > 0 ? (
        <section className="pb-3">
          <PaneHead title="Biggest fallers" />
          <ul className="px-4">
            {down.map((m) => (
              <TickerLine key={m.slot} instrument={names.get(m.slot)}>
                <Change value={m.ret} className="font-medium" />
              </TickerLine>
            ))}
          </ul>
        </section>
      ) : null}

      {model.cfg.headlines && p.headlines.length > 0 ? (
        <section className="pb-4">
          <PaneHead title="In the news" />
          <ul className="space-y-3 px-4">
            {p.headlines.slice(0, 3).map((h, k) => (
              <li key={k} className="text-[13px] leading-5 text-ink">
                <span className="num block text-xs text-ink-subtle">{formatGameMonth(h.y, h.m)}</span>
                {h.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
