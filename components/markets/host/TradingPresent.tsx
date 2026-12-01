"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { clsx } from "@/components/clsx";
import { joinDisplayUrl, joinUrl } from "@/lib/game/db";
import { COLOR } from "@/lib/design/colors";
import type {
  DailyBar,
  MarketPeriodResultRow,
  SessionInstrumentRow,
  TradingReveal,
} from "@/lib/markets/db";
import { eraText } from "@/lib/markets/trading/reveal";
import { isSimulatedMarket } from "@/lib/markets/trading/config";
import {
  formatCountdown,
  formatGameDate,
  formatGameMonth,
  periodCode,
  periodNoun,
} from "@/lib/markets/clock";
import { axisMoney, centsText, priceText, returnText } from "@/lib/markets/format";
import { tradeHostPath } from "@/lib/markets/routes";
import { periodChanges, rankMoves } from "@/lib/markets/trading/host";
import { upcomingRound } from "@/lib/markets/trading/phase";
import { roundsLine } from "@/lib/markets/trading/summary";
import { downsample, periodSlice } from "@/lib/markets/trading/view";
import { CountUp } from "@/components/ui";
import { CondensedList } from "@/components/CondensedList";
import { Confetti } from "@/components/Confetti";
import { Clock, Lock, Maximize, X } from "@/components/icons";
import { DeskMark } from "@/components/markets/AppBar";
import { PriceChart, type ChartPoint } from "@/components/markets/PriceChart";
import { RoundMeter } from "@/components/markets/RoundMeter";
import { ClassTurnover, RevealError, RevealSkeleton, useReveal } from "@/components/markets/RevealParts";
import { Change, IconBtn, MarketStatus, Pane, Rank, ThemeToggle } from "@/components/markets/ui";
import type { HostActions, HostModel } from "./model";
import { Progress, RankMove, splitMovers } from "./parts";

// The projector shows the class what everyone may see: the clock, counts,
// the market, the standings. Never a student's orders, never the real era
// before the game is over.
type PresentActions = Pick<HostActions, "loadIndexHistory" | "loadReveal">;

/** A bar button at projector size. */
const BAR_BTN = "lg:!h-11 lg:!w-11 text-2xl";

/**
 * The paper trading projector (DESIGN.md §12): read-only, driven by the same
 * model as the host's control screen, which keeps it live. From 1024px up it
 * is one screen that never scrolls the page, down to 720p, with type of about
 * 24px and more. Lobby: the join code; trading: whether the market is open and
 * how many have traded, over the market and the standings; after each period a
 * full-screen reveal of what the market did; at the end, the finale: the
 * standings, the real era, and turnover against return.
 */
export function TradingPresent({ model, actions }: { model: HostModel; actions: PresentActions }) {
  return (
    <div className="flex min-h-dvh flex-col lg:h-[calc(100dvh-var(--desk-top,0px))] lg:min-h-[600px]">
      <PresentHeader model={model} />
      <main className="flex min-h-0 flex-1 flex-col p-4 xl:p-5">
        {model.status === "lobby" ? (
          <PresentLobby model={model} />
        ) : model.status === "finished" ? (
          <PresentFinished model={model} actions={actions} />
        ) : (
          <PresentActive model={model} actions={actions} />
        )}
      </main>
    </div>
  );
}

function PresentHeader({ model }: { model: HostModel }) {
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const onChange = () => setFs(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b-hair border-line bg-surface px-4 xl:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <DeskMark className="!h-9 !w-9" />
        <span className="hidden truncate text-2xl font-semibold tracking-tight text-ink sm:inline">Paper Trading</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {model.status !== "finished" ? (
          <p className="mr-4 flex items-baseline gap-3">
            <span className="hidden text-xl text-ink-muted md:inline">Join code</span>
            <span className="num text-2xl font-semibold tracking-[0.12em] text-ink">{model.joinCode}</span>
          </p>
        ) : null}
        <ThemeToggle className={BAR_BTN} />
        <IconBtn label={fs ? "Exit fullscreen" : "Go fullscreen"} onClick={toggleFs} className={BAR_BTN}>
          <Maximize />
        </IconBtn>
        <Link
          href={tradeHostPath(model.sessionId)}
          aria-label="Exit present mode"
          title="Exit present mode"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-2xl text-ink-muted transition-colors hover:bg-paper-2 hover:text-ink"
        >
          <X />
        </Link>
      </div>
    </header>
  );
}

/* ── Lobby ───────────────────────────────────────────────────────────────── */
function PresentLobby({ model }: { model: HostModel }) {
  const link = joinUrl(model.joinCode);
  const { players } = model;
  return (
    <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:gap-5">
      <Pane
        label="How to join"
        className="flex flex-col items-center justify-center gap-[2.5vh] overflow-hidden p-6 text-center"
      >
        <div>
          <p className="text-2xl text-ink-muted">Game code</p>
          <p className="num text-[clamp(3.5rem,9vw,10rem)] font-semibold leading-[1.1] tracking-[0.06em] text-ink">
            {model.joinCode}
          </p>
        </div>
        {/* dark on white in both themes, or phones cannot read it */}
        <div className="rounded-2xl border-hair border-line bg-white p-5">
          <QRCodeSVG value={link} size={400} fgColor={COLOR.ink} className="h-[min(34vh,60vw)] w-auto" />
        </div>
        <p className="break-all text-3xl text-ink">
          Join at <span className="font-semibold">{joinDisplayUrl()}</span>
        </p>
      </Pane>

      <Pane label="Players joined" className="flex min-h-0 flex-col overflow-hidden">
        <div className="flex items-end justify-between gap-6 p-6">
          <div className="min-w-0">
            <h1 className="text-3xl text-ink">{players.length === 1 ? "Trader in" : "Traders in"}</h1>
            <p className="mt-2 text-2xl leading-8 text-ink-muted">
              {centsText(model.cfg.starting_wealth).replace(/\.00$/, "")} each · {roundsLine(model.cfg)} ·{" "}
              {isSimulatedMarket(model.cfg) ? "a simulated market" : "real stocks, names and dates hidden"}
            </p>
          </div>
          <p
            key={players.length}
            className="num animate-fade-in text-[clamp(4rem,9vw,9rem)] font-semibold leading-[0.9] text-ink"
          >
            {players.length}
          </p>
        </div>
        <ul className="grid min-h-0 flex-1 content-start overflow-hidden border-t-hair border-line sm:grid-cols-2 xl:grid-cols-3">
          {players.slice(-36).map((p) => (
            <li
              key={p.id}
              className="animate-fade-in truncate border-b-hair border-line px-6 py-2 text-2xl font-medium text-ink"
            >
              {p.display_name}
            </li>
          ))}
        </ul>
      </Pane>
    </div>
  );
}

/* ── The index chart's data ─────────────────────────────────────────────── */
function useIndexBars(model: HostModel, actions: PresentActions): DailyBar[] | null {
  const [bars, setBars] = useState<DailyBar[] | null>(null);
  const load = useRef(actions.loadIndexHistory);
  load.current = actions.loadIndexHistory;
  const revealed = model.periods.length;
  useEffect(() => {
    let live = true;
    load
      .current()
      .then((b) => live && setBars(b))
      .catch(() => live && setBars([]));
    return () => {
      live = false;
    };
  }, [revealed]);
  return bars;
}

const toPoints = (bars: DailyBar[]): ChartPoint[] =>
  bars.map(([g, y, m, d, , , , c]) => ({
    x: g,
    value: c,
    label: formatGameDate([g, y, m, d]),
  }));

/** The index fund at projector size, filling its container. */
function IndexChart({
  points,
  baseline,
  ahead,
  animate,
  ariaLabel,
}: {
  points: ChartPoint[];
  baseline: number;
  ahead?: string | null;
  animate?: boolean;
  ariaLabel: string;
}) {
  const format = useMemo(() => {
    const values = points.map((p) => p.value);
    return axisMoney(Math.min(...values), Math.max(...values));
  }, [points]);
  return (
    <PriceChart
      points={points}
      baseline={baseline}
      size="lg"
      format={format}
      tagFormat={priceText}
      ahead={ahead}
      animate={animate}
      ariaLabel={ariaLabel}
    />
  );
}

/* ── Active ──────────────────────────────────────────────────────────────── */
function PresentActive({ model, actions }: { model: HostModel; actions: PresentActions }) {
  const { cfg, phase, round } = model;
  const noun = periodNoun(cfg.period);
  const bars = useIndexBars(model, actions);
  const period = model.periods.find((p) => p.round_number === round) ?? null;
  const roster = useMemo(() => new Set(model.players.map((p) => p.id)), [model.players]);
  const moves = useMemo(
    () => rankMoves(model.rounds, model.allocations, (id) => roster.has(id)),
    [model.rounds, model.allocations, roster],
  );
  const changes = useMemo(
    () => periodChanges(model.rounds, model.allocations),
    [model.rounds, model.allocations],
  );
  const names = useMemo(() => new Map(model.instruments.map((i) => [i.slot, i])), [model.instruments]);

  // The market so far: from the start of Year 1 once a period is in, the year
  // before it until then.
  const chart = useMemo(() => {
    if (!bars || bars.length === 0) return null;
    const from = model.periods.length > 0 ? 0 : bars[bars.length - 1][0] - 365;
    const start = Math.max(0, bars.findIndex((b) => b[0] >= from) - 1);
    const slice = bars.slice(start);
    return { points: downsample(toPoints(slice), 320), baseline: slice[0][7] };
  }, [bars, model.periods.length]);
  const next = upcomingRound(phase, round, cfg.num_rounds);

  // The takeover: once per round, when it flips to revealed.
  const [takeover, setTakeover] = useState<number | null>(null);
  const shown = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== "revealed" || shown.current === round) return;
    shown.current = round;
    setTakeover(round);
  }, [phase, round]);
  useEffect(() => {
    if (takeover == null) return;
    const t = setTimeout(() => setTakeover(null), 7000);
    return () => clearTimeout(t);
  }, [takeover]);

  const latestHeadline = cfg.headlines
    ? ([...model.periods].reverse().find((p) => p.headlines.length > 0)?.headlines[0] ?? null)
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 xl:gap-5">
      <h1 className="sr-only">
        {noun} {round} of {cfg.num_rounds}
      </h1>
      <StatusBand model={model} period={period} names={names} />

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:gap-5">
        <Pane className="flex min-h-0 flex-col p-4 xl:p-5">
          <h2 className="text-2xl text-ink">The market</h2>
          <div className="mt-2 min-h-[150px] flex-1 max-lg:h-72 max-lg:flex-none">
            {chart ? (
              <IndexChart
                points={chart.points}
                baseline={chart.baseline}
                ahead={next == null ? null : periodCode(cfg.period, next)}
                ariaLabel="The index fund so far"
              />
            ) : (
              <p className="flex h-full items-center justify-center text-2xl text-ink-muted">
                {bars ? "No prices yet" : "Loading the market…"}
              </p>
            )}
          </div>
          {phase === "revealed" && period ? <Movers period={period} names={names} className="mt-3" /> : null}
          {latestHeadline ? (
            <p className="mt-3 text-2xl leading-8 text-ink">
              <span className="num text-ink-muted">{formatGameMonth(latestHeadline.y, latestHeadline.m)}</span>{" "}
              {latestHeadline.text}
            </p>
          ) : null}
        </Pane>

        <Pane className="flex min-h-0 flex-col overflow-hidden">
          <h2 className="px-5 pb-2 pt-4 text-2xl text-ink xl:pt-5">Standings</h2>
          <div className="pane-scroll min-h-0 flex-1">
            <Leaderboard model={model} moves={moves} changes={changes} />
          </div>
        </Pane>
      </div>

      {takeover != null && period ? (
        <RevealTakeover
          model={model}
          period={period}
          bars={bars}
          names={names}
          moves={moves}
          celebrate={model.knobs.celebrate_fills}
          onDismiss={() => setTakeover(null)}
        />
      ) : null}
      <span className="sr-only" aria-live="polite">
        {phase === "revealed" && period ? `${noun} ${round}: the market ${returnText(period.index_return)}` : ""}
      </span>
    </div>
  );
}

/** Across the top: where the game is, whether the market is open, who has traded. */
function StatusBand({
  model,
  period,
  names,
}: {
  model: HostModel;
  period: MarketPeriodResultRow | null;
  names: Map<number, SessionInstrumentRow>;
}) {
  const { cfg, phase, round } = model;
  const noun = periodNoun(cfg.period).toLowerCase();
  const secs = model.secondsLeft;
  const timed = phase === "open" && secs != null;
  const urgent = timed && secs > 0 && secs <= 10;
  const a = model.activity;
  const total = a?.players ?? model.players.length;
  const traded = a?.players_with_orders ?? null;
  const big = "flex items-center gap-4 text-4xl font-semibold tracking-tight text-ink 2xl:text-5xl";

  return (
    <Pane
      label="This round"
      className="grid shrink-0 items-center gap-x-8 gap-y-4 px-5 py-4 lg:min-h-[116px] lg:grid-cols-[minmax(min-content,1fr)_auto_minmax(min-content,1fr)]"
    >
      <RoundMeter cfg={cfg} round={round} phase={phase} size="lg" />

      <div className="text-center">
        {phase === "loading" ? (
          <p className="text-3xl text-ink-muted">
            Getting {noun} {round} ready…
          </p>
        ) : timed ? (
          <p
            role="timer"
            aria-label={`${formatCountdown(secs)} left to trade`}
            className={clsx(
              "num inline-flex items-center gap-4 rounded-2xl px-6 text-7xl font-semibold leading-[1.15] tracking-tight transition-colors",
              urgent ? "bg-loss text-on-fill" : "bg-gain-soft text-gain",
            )}
          >
            <Clock aria-hidden="true" className="text-[0.6em]" />
            {formatCountdown(secs)}
          </p>
        ) : phase === "open" ? (
          <MarketStatus phase="open" secs={null} size="lg" className="!px-7 !py-3 !text-4xl 2xl:!text-5xl" />
        ) : phase === "closed" ? (
          <>
            <p className={clsx(big, "justify-center")}>
              <Lock aria-hidden="true" className="text-[0.8em]" /> Trading is closed
            </p>
            <p className="mt-1 text-2xl text-ink-muted">The market is playing out the {noun}…</p>
          </>
        ) : period ? (
          <p className={clsx(big, "justify-center")}>
            The market <Change value={period.index_return} caret />
          </p>
        ) : (
          <p className="text-3xl text-ink-muted">Results are coming in…</p>
        )}
      </div>

      {phase === "open" ? (
        <div className="lg:justify-self-end lg:text-right">
          <p className="num text-4xl font-semibold text-ink">
            {traded == null ? "—" : <CountUp value={traded} duration={400} />}
            <span className="font-medium text-ink-muted"> of {total}</span>
          </p>
          <p className="text-2xl text-ink-muted">
            {total > 0 && traded === total ? "Everyone has traded" : "have placed an order"}
          </p>
          <Progress value={traded ?? 0} total={total} size="lg" className="mt-2 lg:w-72" />
        </div>
      ) : phase === "revealed" && a ? (
        <div className="lg:justify-self-end lg:text-right">
          <p className="num text-4xl font-semibold text-ink">
            {a.players_with_orders}
            <span className="font-medium text-ink-muted"> of {a.players}</span>
          </p>
          <p className="text-2xl text-ink-muted">traded this {noun}</p>
        </div>
      ) : null}

      {/* What classmates buy is a friction knob: the projector shows it only
          when the students' own screens do. */}
      {phase === "open" && model.knobs.show_class_popular && a && a.most_bought.length > 0 ? (
        <p className="text-2xl text-ink lg:col-span-3">
          <span className="text-ink-muted">Most bought:</span>{" "}
          {a.most_bought
            .slice(0, 3)
            .map((m) => names.get(m.slot)?.ticker ?? "?")
            .join(", ")}
        </p>
      ) : null}
    </Pane>
  );
}

/** The period's biggest risers on the left and its biggest fallers on the right. */
function Movers({
  period,
  names,
  wide = false,
  className,
}: {
  period: MarketPeriodResultRow;
  names: Map<number, SessionInstrumentRow>;
  /** each side in one row, for the reveal */
  wide?: boolean;
  className?: string;
}) {
  const { up, down } = splitMovers(period);
  const side = (title: string, rows: typeof up) =>
    rows.length === 0 ? null : (
      <div className="min-w-0">
        <h3 className="text-2xl !font-medium text-ink-muted">{title}</h3>
        <ul className={clsx(wide ? "mt-1 flex flex-wrap gap-x-8" : "divide-y-hair divide-line")}>
          {rows.map((m) => (
            <li
              key={m.slot}
              className={clsx("flex items-baseline gap-3 text-2xl leading-9", !wide && "justify-between")}
            >
              <span className="font-semibold text-ink">{names.get(m.slot)?.ticker ?? "?"}</span>
              <Change value={m.ret} digits={1} className="font-medium" />
            </li>
          ))}
        </ul>
      </div>
    );
  if (up.length + down.length === 0) return null;
  return (
    <div className={clsx("grid gap-x-8 gap-y-2 sm:grid-cols-2", className)}>
      {side("Biggest risers", up)}
      {side("Biggest fallers", down)}
    </div>
  );
}

/* ── The board ───────────────────────────────────────────────────────────── */

// Nine rows fit the board on a 720p projector; ten would need a scrollbar.
const BOARD_CONDENSE = { threshold: 9 };

function Leaderboard({
  model,
  moves,
  changes,
  rows,
}: {
  model: HostModel;
  moves?: Map<string, number>;
  changes?: Map<string, number>;
  /** a slice of the standings (the places under the top three); all of them by default */
  rows?: NonNullable<HostModel["standings"]>;
}) {
  if (model.standings == null) return <p className="px-5 py-4 text-2xl text-ink-muted">Loading the standings…</p>;
  const list = rows ?? model.standings;
  if (list.length === 0) return <p className="px-5 py-4 text-2xl text-ink-muted">No players yet.</p>;
  return (
    <CondensedList
      items={list}
      keyOf={(r) => r.player_id}
      options={BOARD_CONDENSE}
      moreNoun="players"
      className="border-t-hair border-line"
      gapClassName="mx-3 text-xl text-ink-muted hover:text-ink"
      toggleClassName="mx-3 my-1 text-xl text-ink-muted hover:text-ink"
      renderItem={(r) => {
        // As a percentage: "−8.0%" leaves the name room that "−$8,930.93" takes.
        const d = changes?.get(r.player_id);
        const pct = d != null && r.nlv - d > 0 ? d / (r.nlv - d) : null;
        return (
          <li className="flex items-center gap-4 border-b-hair border-line px-5 py-[clamp(0.2rem,0.65vh,0.8rem)] text-[clamp(1.5rem,2.9vh,2.25rem)] leading-[1.35] text-ink">
            <Rank rank={r.rank} className="!h-[1.45em] !min-w-[1.6em] !text-[1em]" />
            <span className="flex min-w-0 flex-1 items-center gap-3">
              <span className="truncate font-medium">{r.display_name}</span>
              <RankMove move={moves?.get(r.player_id)} size="lg" />
            </span>
            {pct != null ? <Change value={pct} className="shrink-0" /> : null}
            <span className="num min-w-[4.6em] shrink-0 text-right font-semibold">
              {centsText(r.nlv).replace(/\.\d\d$/, "")}
            </span>
          </li>
        );
      }}
    />
  );
}

/* ── The reveal ──────────────────────────────────────────────────────────── */
function RevealTakeover({
  model,
  period,
  bars,
  names,
  moves,
  celebrate,
  onDismiss,
}: {
  model: HostModel;
  period: MarketPeriodResultRow;
  bars: DailyBar[] | null;
  names: Map<number, SessionInstrumentRow>;
  moves: Map<string, number>;
  celebrate: boolean;
  onDismiss: () => void;
}) {
  const noun = periodNoun(model.cfg.period);
  const up = (period.index_return ?? 0) >= 0;
  // The period's line, once the history that includes it has arrived.
  const points = useMemo(() => {
    if (!bars || period.first_game_day == null || period.last_game_day == null) return null;
    const slice = periodSlice(bars, period.first_game_day, period.last_game_day);
    if (slice.length < 2 || slice[slice.length - 1][0] < period.last_game_day) return null;
    return toPoints(slice);
  }, [bars, period]);
  const climber = useMemo(() => {
    let best: { id: string; move: number } | null = null;
    for (const [id, move] of moves) if (move > 0 && (!best || move > best.move)) best = { id, move };
    if (!best) return null;
    const name = model.standings?.find((s) => s.player_id === best!.id)?.display_name;
    return name ? { name, move: best.move } : null;
  }, [moves, model.standings]);
  const a = model.activity;

  // A click anywhere dismisses it (the host's mouse is the only input on a
  // projector); the X is the labelled control for keyboards and screen readers.
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="takeover-title"
      onClick={onDismiss}
      onKeyDown={(e) => {
        if (e.key === "Escape") onDismiss();
      }}
      className="fixed inset-0 z-50 flex animate-fade-in cursor-pointer flex-col overflow-hidden bg-surface px-[4vw] py-[4vh]"
    >
      <IconBtn
        label="Close the results"
        onClick={onDismiss}
        autoFocus
        className={clsx(BAR_BTN, "absolute right-[2vw] top-[2.5vh] z-10")}
      >
        <X />
      </IconBtn>
      {celebrate && up ? <Confetti /> : null}
      <h2 id="takeover-title" className="text-3xl !font-medium text-ink-muted">
        {noun} {model.round} results
      </h2>
      <p className="mt-[1vh] flex flex-wrap items-baseline gap-x-[0.3em] text-[clamp(2.5rem,min(6.5vw,12vh),8rem)] font-semibold leading-[1.1] tracking-tight text-ink">
        The market {up ? "rose" : "fell"}
        <Change value={period.index_return} className="!gap-0" />
      </p>
      <div className="my-[2.5vh] min-h-0 flex-1">
        {points ? (
          <IndexChart
            points={points}
            baseline={points[0].value}
            animate
            ariaLabel={`The index fund over ${noun.toLowerCase()} ${model.round}`}
          />
        ) : null}
      </div>
      <Movers period={period} names={names} wide className="border-t-hair border-line pt-[2vh]" />
      {a || climber ? (
        <p className="num mt-[1.5vh] flex flex-wrap gap-x-10 text-3xl font-semibold text-ink">
          {a ? (
            <span>
              {a.players_with_orders} of {a.players} traded
            </span>
          ) : null}
          {climber ? (
            <span>
              Biggest climb: {climber.name} (up {climber.move})
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/* ── Finished ────────────────────────────────────────────────────────────── */
const FINALE = ["Final standings", "The real market", "Did trading pay?"] as const;
const SIMULATED_FINALE = ["Final standings", "The companies", "Did trading pay?"] as const;

/**
 * The finale, three screens the host steps through (the buttons, or the arrow
 * keys and space): the standings, then the real era and companies, then the
 * class's turnover against return with the Barber & Odean takeaway. Dots
 * only, never names.
 */
function PresentFinished({ model, actions }: { model: HostModel; actions: PresentActions }) {
  const [step, setStep] = useState(0);
  const simulated = isSimulatedMarket(model.cfg);
  const steps = simulated ? SIMULATED_FINALE : FINALE;
  const last = steps.length - 1;
  const { reveal, retry } = useReveal(actions.loadReveal);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("button, a, input, textarea, select")) return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setStep((s) => Math.min(last, s + 1));
      } else if (e.key === "ArrowLeft") {
        setStep((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex min-h-0 flex-1 flex-col">
        {step === 0 ? (
          <FinalStandings model={model} />
        ) : reveal === undefined ? (
          <Pane className="p-8">
            <RevealSkeleton rows={6} />
          </Pane>
        ) : reveal === null ? (
          <div className="mx-auto mt-16 w-full max-w-2xl">
            <RevealError onRetry={retry} />
          </div>
        ) : step === 1 ? (
          <FinaleMarket reveal={reveal} simulated={simulated} />
        ) : (
          <FinaleTurnover reveal={reveal} />
        )}
      </div>
      <nav aria-label="Finale" className="flex shrink-0 flex-wrap items-center justify-center gap-2">
        {steps.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(i)}
            aria-current={i === step ? "step" : undefined}
            className={clsx(
              "num min-h-[48px] rounded-full px-5 text-xl font-semibold transition-colors",
              i === step ? "bg-ink text-paper-inverse" : "text-ink-muted hover:bg-paper-2 hover:text-ink",
            )}
          >
            {i + 1}. {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function FinaleTitle({ children, hint }: { children: ReactNode; hint: ReactNode }) {
  return (
    <div className="mb-4 flex shrink-0 flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
      <h1 className="text-4xl text-ink xl:text-5xl">{children}</h1>
      <p className="num text-2xl text-ink-muted">{hint}</p>
    </div>
  );
}

function FinalStandings({ model }: { model: HostModel }) {
  const rows = model.standings ?? [];
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const noun = periodNoun(model.cfg.period).toLowerCase();
  const market = model.periods.reduce((v, p) => v * (1 + Number(p.index_return ?? 0)), 1) - 1;
  const start = model.cfg.starting_wealth;
  return (
    <>
      <FinaleTitle
        hint={`${model.periods.length} ${noun}${model.periods.length === 1 ? "" : "s"} · the market ${returnText(market)}`}
      >
        Final standings
      </FinaleTitle>
      <div
        className={clsx(
          "grid min-h-0 flex-1 gap-4 xl:gap-5",
          rest.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]",
        )}
      >
        {/* third place first, then second, then the winner */}
        <ol className="grid min-h-0 gap-4 lg:grid-rows-[1.35fr_1fr_1fr]">
          {top.map((r, i) => (
            <li
              key={r.player_id}
              style={{ animationDelay: `${(2 - i) * 0.45}s` } as CSSProperties}
              className={clsx(
                "flex min-h-0 animate-rise items-center gap-6 overflow-hidden rounded-xl px-6 py-4",
                i === 0 ? "bg-ink text-paper-inverse" : "border-hair border-line bg-surface text-ink",
              )}
            >
              <span
                className={clsx(
                  "num w-[1.2em] shrink-0 font-semibold leading-none",
                  i === 0 ? "text-7xl" : "text-5xl text-ink-muted",
                )}
              >
                {r.rank}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={clsx("block truncate font-semibold tracking-tight", i === 0 ? "text-5xl" : "text-4xl")}
                >
                  {r.display_name}
                </span>
                <span className="num mt-1 flex flex-wrap items-baseline gap-x-4 text-3xl">
                  <span className="font-medium">{centsText(r.nlv)}</span>
                  {/* green and red are too dark to read on the winner's panel */}
                  {i === 0 ? (
                    <span>{returnText(start > 0 ? r.nlv / start - 1 : null)}</span>
                  ) : (
                    <Change value={start > 0 ? r.nlv / start - 1 : null} />
                  )}
                </span>
              </span>
            </li>
          ))}
        </ol>
        {rest.length > 0 ? (
          <Pane label="Everyone else" className="flex min-h-0 flex-col overflow-hidden">
            <div className="pane-scroll -mt-px min-h-0 flex-1">
              <Leaderboard model={model} rows={rest} />
            </div>
          </Pane>
        ) : null}
        {rows.length === 0 ? <p className="text-2xl text-ink-muted">No players.</p> : null}
      </div>
    </>
  );
}

/**
 * "It was 1987–1993", then every fake name beside its real company and how its
 * price moved. On the simulated market there is no era: each company the class
 * traded and how it did.
 */
function FinaleMarket({ reveal, simulated }: { reveal: TradingReveal; simulated: boolean }) {
  return (
    <>
      {simulated ? (
        <FinaleTitle hint="A simulated market: generated prices, no real companies.">
          How each company did
        </FinaleTitle>
      ) : (
        <div className="mb-4 flex shrink-0 flex-wrap items-end justify-between gap-x-8 gap-y-1">
          <h1 className="animate-rise text-[clamp(3rem,min(7vw,13vh),8rem)] leading-none tracking-tight text-ink">
            <span className="font-medium text-ink-muted">It was</span> <span className="num">{eraText(reveal)}</span>
          </h1>
          <p className="text-2xl text-ink-muted">Every price was real. Only the names were changed.</p>
        </div>
      )}
      <Pane className="pane-scroll min-h-0 flex-1 px-6">
        {/* a third column only when two would not fit: real names need the width */}
        <ul className={clsx("grid gap-x-8 lg:grid-cols-2", reveal.instruments.length > 16 && "xl:grid-cols-3")}>
          {reveal.instruments.map((i) => (
            <li
              key={i.slot}
              className="flex items-center gap-3 border-b-hair border-line py-[clamp(0.15rem,calc(1.6vh-0.55rem),0.9rem)] text-[clamp(1.5rem,3vh,2.25rem)] leading-[1.5]"
            >
              <span className="w-[3.2em] shrink-0 text-ink-muted">{i.ticker}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                {simulated ? i.name : i.real_name}
              </span>
              <Change value={i.price_change} digits={1} className="shrink-0" />
            </li>
          ))}
        </ul>
      </Pane>
    </>
  );
}

function FinaleTurnover({ reveal }: { reveal: TradingReveal }) {
  return (
    <>
      <FinaleTitle hint="Each dot is one of you. The dashed line is buying and holding the index fund.">
        Did trading more pay?
      </FinaleTitle>
      <Pane className="min-h-0 flex-1 p-5 max-lg:h-[36rem]">
        <ClassTurnover reveal={reveal} size="lg" />
      </Pane>
    </>
  );
}
