"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { clsx } from "@/components/clsx";
import type { PlayerRow } from "@/lib/game/db";
import { sharpeText } from "@/lib/game/format";
import { condenseRanked } from "@/lib/game/condense";
import type {
  MarketPeriodResultRow,
  SessionInstrumentRow,
  TradingStandingRow,
  TradingTruth,
} from "@/lib/markets/db";
import { centsText, percentText } from "@/lib/markets/format";
import { tradePresentPath } from "@/lib/markets/routes";
import type { TradingConfig } from "@/lib/markets/trading/config";
import { configSummary, roundsLine } from "@/lib/markets/trading/summary";
import { FRICTION_PROFILE_TEXT, frictionLabel, frictionSummary, type FrictionKnobs } from "@/lib/research/friction";
import type { SessionConditions } from "@/components/markets/use-friction";
import {
  ArrowLeft,
  CaretDown,
  CaretUp,
  ChevronDown,
  Eye,
  EyeOff,
  Monitor,
} from "@/components/icons";
import { AppBar, DeskMark } from "@/components/markets/AppBar";
import {
  Btn,
  Change,
  deskButton,
  Empty,
  Notice,
  PaneHead,
  Rank,
  Skel,
  TD,
  TD_NUM,
  TH,
  TH_NUM,
} from "@/components/markets/ui";

/**
 * The bar over every host screen: the way back to the dashboard, the session,
 * and the projector in a new tab.
 */
export function HostBar({
  sessionId,
  joinCode,
  title,
  children,
}: {
  sessionId: string;
  joinCode: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <AppBar
      start={
        <Link
          href="/host"
          aria-label="Dashboard"
          className="-ml-1 flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-lg px-1 text-[13px] font-semibold text-ink-muted hover:text-ink"
        >
          <DeskMark />
          <span className="hidden items-center gap-1 sm:inline-flex">
            <ArrowLeft aria-hidden="true" /> Dashboard
          </span>
        </Link>
      }
      end={
        <>
          <dl className="mr-1 text-right md:mr-2">
            {/* a phone has room for the code alone */}
            <dt className="max-w-[16rem] truncate text-xs leading-4 text-ink-muted max-md:sr-only">
              {title === joinCode ? "Join code" : title}
            </dt>
            <dd className="num text-[13px] font-semibold leading-4 tracking-wider text-ink">{joinCode}</dd>
          </dl>
          <Link
            href={tradePresentPath(sessionId)}
            target="_blank"
            aria-label="Present: open the projector view in a new tab"
            title="Open the projector view in a new tab"
            className={deskButton("outline", "md", "max-sm:w-11 max-sm:px-0")}
          >
            <Monitor /> <span className="hidden sm:inline">Present</span>
          </Link>
        </>
      }
    >
      <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-line sm:block" />
      {children}
    </AppBar>
  );
}

/** Places climbed or fallen over the last period: up 2 in green, down 1 in red, nothing when level. */
export function RankMove({ move, size = "sm" }: { move: number | undefined; size?: "sm" | "lg" }) {
  if (!move) return null;
  const up = move > 0;
  return (
    <span
      className={clsx(
        "num inline-flex shrink-0 items-center gap-0.5 font-semibold",
        size === "lg" ? "text-2xl" : "text-xs",
        up ? "text-gain" : "text-loss",
      )}
    >
      <span aria-hidden="true" className="inline-flex items-center gap-0.5">
        <span className="text-[0.7em]">{up ? <CaretUp /> : <CaretDown />}</span>
        {Math.abs(move)}
      </span>
      <span className="sr-only">
        {up ? "up" : "down"} {Math.abs(move)} place{Math.abs(move) === 1 ? "" : "s"}
      </span>
    </span>
  );
}

const drawdownText = (d: number) => (d > 0 ? `−${percentText(d, 1)}` : "0%");

// The control screen's list: whoever is falling behind matters as much as the
// lead, so it keeps the top and the bottom in view.
const STANDINGS_CONDENSE = { top: 8, bottom: 3 };

/**
 * The host's standings: rank (and places moved last period), name, account
 * value, its change last period, return, Sharpe and drawdown. Ranks are the
 * server's (get_trading_standings). Pointing at a row picks that student out
 * on the class chart.
 */
export function HostStandings({
  standings,
  players,
  moves,
  changes,
  startingCash,
  noun,
  manage,
  compact = false,
  active = null,
  onActive,
}: {
  standings: TradingStandingRow[] | null;
  players: PlayerRow[];
  moves: Map<string, number>;
  changes: Map<string, number>;
  startingCash: number;
  /** what a round is called: "Quarter" */
  noun: string;
  manage?: (player: PlayerRow) => ReactNode;
  /** a narrow pane: Sharpe and drawdown go under the name at every width */
  compact?: boolean;
  /** the student picked out on the class chart */
  active?: string | null;
  onActive?: (id: string | null) => void;
}) {
  const [all, setAll] = useState(false);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const condensed = useMemo(() => condenseRanked(standings ?? [], STANDINGS_CONDENSE), [standings]);
  const collapsible = condensed.some((i) => i.kind === "gap");

  if (standings == null) {
    return (
      <div role="status" className="space-y-4 p-4">
        <span className="sr-only">Loading the standings…</span>
        {[0, 1, 2, 3].map((i) => (
          <Skel key={i} className="h-5 w-full" />
        ))}
      </div>
    );
  }
  if (standings.length === 0) return <Empty>No players yet.</Empty>;

  const items = all ? condenseRanked(standings, { ...STANDINGS_CONDENSE, threshold: Infinity }) : condensed;
  const wide = compact ? "hidden" : "hidden md:table-cell";
  return (
    <>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th scope="col" className={clsx(TH, "w-20")}>
              Rank
            </th>
            <th scope="col" className={TH}>
              Student
            </th>
            <th scope="col" className={clsx(TH_NUM, "hidden sm:table-cell")}>
              Last {noun.toLowerCase()}
            </th>
            <th scope="col" className={TH_NUM}>
              Value
            </th>
            <th scope="col" className={clsx(TH_NUM, wide)}>
              Return
            </th>
            <th scope="col" className={clsx(TH_NUM, wide)}>
              Sharpe
            </th>
            <th scope="col" className={clsx(TH_NUM, wide)}>
              Max drawdown
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            if (item.kind === "gap") {
              return (
                <tr key="gap" className="border-b-hair border-line">
                  <td colSpan={7} className="px-2 py-0.5">
                    <Btn variant="ghost" size="sm" onClick={() => setAll(true)}>
                      <ChevronDown aria-hidden="true" /> {item.hidden} more players
                    </Btn>
                  </td>
                </tr>
              );
            }
            const r = item.item;
            const p = byId.get(r.player_id);
            return (
              <tr
                key={r.player_id}
                onPointerEnter={() => onActive?.(r.player_id)}
                onPointerLeave={() => onActive?.(null)}
                className={clsx(
                  "border-b-hair border-line transition-colors",
                  onActive && (active === r.player_id ? "bg-play-soft" : "hover:bg-paper-2"),
                )}
              >
                <td className={TD}>
                  <span className="flex items-center gap-1.5">
                    <Rank rank={r.rank} />
                    <RankMove move={moves.get(r.player_id)} />
                  </span>
                </td>
                <td className={clsx(TD, "w-full max-w-0")}>
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.display_name}</span>
                      <span
                        className={clsx("num block whitespace-normal text-xs text-ink-subtle", !compact && "md:hidden")}
                      >
                        Sharpe {sharpeText(r.sharpe)} · drawdown {drawdownText(r.max_drawdown)}
                      </span>
                    </span>
                    {p && manage ? manage(p) : null}
                  </span>
                </td>
                <td className={clsx(TD_NUM, "hidden sm:table-cell")}>
                  {changes.has(r.player_id) ? <Change value={changes.get(r.player_id)} money /> : "—"}
                </td>
                <td className={clsx(TD_NUM, "font-semibold")}>{centsText(r.nlv)}</td>
                <td className={clsx(TD_NUM, wide)}>
                  <Change value={startingCash > 0 ? r.nlv / startingCash - 1 : null} />
                </td>
                <td className={clsx(TD_NUM, wide)}>{sharpeText(r.sharpe)}</td>
                <td className={clsx(TD_NUM, wide)}>{drawdownText(r.max_drawdown)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {all && collapsible ? (
        <div className="px-2 py-0.5">
          <Btn variant="ghost" size="sm" onClick={() => setAll(false)}>
            Show fewer
          </Btn>
        </div>
      ) : null}
    </>
  );
}

/** How many of the class have done something, as a bar. */
export function Progress({
  value,
  total,
  size = "md",
  className,
}: {
  value: number;
  total: number;
  size?: "md" | "lg";
  className?: string;
}) {
  const pct = total > 0 ? Math.min(value / total, 1) * 100 : 0;
  return (
    <div
      aria-hidden="true"
      className={clsx("w-full overflow-hidden rounded-full bg-line", size === "lg" ? "h-3" : "h-1.5", className)}
    >
      <div
        className="h-full rounded-full bg-play transition-[width] duration-500 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** The period's three biggest risers and its three biggest fallers. */
export function splitMovers(period: MarketPeriodResultRow) {
  return {
    up: period.movers.filter((m) => m.ret > 0).slice(0, 3),
    down: [...period.movers]
      .filter((m) => m.ret < 0)
      .sort((a, b) => a.ret - b.ret)
      .slice(0, 3),
  };
}

/** One stock in a short list: its ticker, its name and a figure. */
export function TickerLine({
  instrument,
  children,
}: {
  instrument: Pick<SessionInstrumentRow, "ticker" | "name"> | undefined;
  children: ReactNode;
}) {
  return (
    <li className="flex min-h-[30px] items-center gap-3 text-[13px]">
      <span className="w-12 shrink-0 font-semibold text-ink">{instrument?.ticker ?? "?"}</span>
      <span className="min-w-0 flex-1 truncate text-ink-muted">{instrument?.name}</span>
      <span className="num shrink-0 text-ink">{children}</span>
    </li>
  );
}

/** A block of the host's side panel that opens on request. */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="focus-inset flex min-h-[44px] cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold text-ink marker:content-none hover:bg-paper-2 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          aria-hidden="true"
          className="text-ink-muted transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <div className="px-4 pb-4 pt-1">{children}</div>
    </details>
  );
}

/** The session's setup in plain words, collapsed: rarely needed mid-class. */
export function SettingsDisclosure({
  cfg,
  knobs,
  conditions,
}: {
  cfg: TradingConfig;
  knobs: FrictionKnobs;
  conditions?: SessionConditions | null;
}) {
  const perPlayer = cfg.friction_assignment === "per_player";
  return (
    <Disclosure title="Session settings">
      <div className="space-y-4 text-[13px] leading-5 text-ink-muted">
        <ul className="space-y-1">
          <li>{roundsLine(cfg)}</li>
          {configSummary(cfg).map((line) => (
            <li key={line}>{line}</li>
          ))}
          <li>
            {cfg.show_full_leaderboard_to_students
              ? "Students see the full leaderboard"
              : "Students see only their own rank"}
          </li>
        </ul>
        <div>
          <h3 className="text-[13px] text-ink">
            {perPlayer ? `Friction: ${frictionLabel(cfg)}` : `${frictionLabel(cfg)} friction, what students get`}
          </h3>
          {perPlayer ? (
            <ul className="mt-1 space-y-1">
              {cfg.friction_arms.map((arm) => {
                const n = conditions?.armCounts.find((a) => a.arm === arm)?.players ?? 0;
                return (
                  <li key={arm}>
                    {FRICTION_PROFILE_TEXT[arm].label}: {n} student{n === 1 ? "" : "s"}
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul className="mt-1 space-y-1">
              {frictionSummary(knobs).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
        {cfg.research_mode ? (
          <div>
            <h3 className="text-[13px] text-ink">Research consent</h3>
            <p className="mt-1">
              {conditions
                ? `${conditions.consent.agreed} agreed · ${conditions.consent.declined} declined · ${conditions.consent.undecided} not answered`
                : "Counting…"}
            </p>
          </div>
        ) : null}
      </div>
    </Disclosure>
  );
}

const fmtDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

/**
 * The real era and the real companies behind the fake names, for the host
 * only (get_trading_truth). Hidden until asked for on every visit, because a
 * host's laptop is often mirrored to the projector; the projector never shows it.
 */
export function RealDates({
  loadTruth,
  instruments,
  finished = false,
}: {
  loadTruth: () => Promise<TradingTruth | null>;
  instruments: SessionInstrumentRow[];
  /** the game is over: open from the start, and no longer a secret */
  finished?: boolean;
}) {
  const [open, setOpen] = useState(finished);
  const [truth, setTruth] = useState<TradingTruth | null>(null);
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);
  const load = useRef(loadTruth);
  load.current = loadTruth;

  // Fetched the first time it opens, then kept for the visit.
  useEffect(() => {
    if (!open || asked.current) return;
    asked.current = true;
    void load.current().then((t) => (t ? setTruth(t) : setFailed(true)));
  }, [open]);

  if (!open) {
    return (
      <div className="px-4 py-3">
        <Btn variant="outline" className="w-full" onClick={() => setOpen(true)}>
          <Eye /> Show real dates <span className="font-normal text-ink-muted">(host only)</span>
        </Btn>
      </div>
    );
  }

  const fake = new Map(instruments.map((i) => [i.slot, i]));
  return (
    <section className="pb-4">
      <PaneHead
        title="The real market"
        action={
          <Btn variant="ghost" size="sm" onClick={() => setOpen(false)}>
            <EyeOff /> Hide
          </Btn>
        }
      />
      <p className="px-4 text-[13px] text-ink-muted">
        {finished
          ? "The game is over, so students see this too."
          : "Only on this screen. Check the projector isn’t mirroring it."}
      </p>
      {failed ? (
        <Notice tone="error" className="mx-4 mt-3">
          Couldn&apos;t load the real dates. Reload the page to try again.
        </Notice>
      ) : !truth ? (
        <div role="status" className="space-y-3 px-4 pt-4">
          <span className="sr-only">Loading…</span>
          <Skel className="h-7 w-40" />
          <Skel className="h-4 w-full" />
        </div>
      ) : (
        <>
          <p className="num mt-3 px-4 text-xl font-semibold text-ink">Year 1 is {truth.start_year}</p>
          <p className="mt-1 px-4 text-[13px] leading-5 text-ink-muted">
            Trading runs {fmtDate(truth.window_first_date)} to {fmtDate(truth.window_last_date)}; the charts start{" "}
            {fmtDate(truth.history_first_date)}. {truth.host_picked_year ? "You picked the year." : "A random era."}
            {truth.data_license === "dev-only" ? " Development data." : ""}
          </p>
          <ul className="pane-scroll mt-3 max-h-80 divide-y-hair divide-line border-y-hair border-line">
            {truth.instruments.map((t) => {
              const f = fake.get(t.slot);
              const renamed = t.current_name !== t.real_name;
              return (
                <li key={t.slot} className="flex items-baseline gap-3 px-4 py-2 text-[13px]">
                  <span className="w-12 shrink-0 font-semibold text-ink-muted">{f?.ticker}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">
                      {t.real_name} <span className="font-normal text-ink-muted">{t.real_ticker}</span>
                    </span>
                    <span className="block truncate text-xs text-ink-subtle">
                      {f ? `Plays as ${f.name}` : ""}
                      {renamed ? ` · today ${t.current_name} (${t.current_ticker})` : ""}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** Development data must never reach a real class: said once, at the top. */
export function DevDataBanner() {
  return (
    <p
      role="status"
      className="shrink-0 border-b-hair border-line bg-brand-soft px-4 py-1.5 text-center text-xs font-semibold text-brand-strong"
    >
      Development market data: for testing only, never for a real class.
    </p>
  );
}
