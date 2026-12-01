"use client";

import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clsx } from "@/components/clsx";
import type { FrictionProfile, TradingPeriod } from "@/lib/game/types";
import { PERIODS, periodPlural, windowLength } from "@/lib/markets/clock";
import {
  DEFAULT_TIMER_SECONDS,
  TRADING_DEFAULTS,
  tradingConfigProblems,
  type MarketData,
  type TradingConfig,
} from "@/lib/markets/trading/config";
import type { MarketDataOptions } from "@/lib/markets/db";
import { tradeHostPath } from "@/lib/markets/routes";
import { createTradingSession } from "@/lib/markets/trading/create-session";
import {
  COOLDOWN_MAX,
  FRICTION_PRESETS,
  FRICTION_PROFILE_TEXT,
  FRICTION_PROFILES,
  KNOB_KEYS,
  KNOB_TEXT,
  PER_PLAYER_ASSIGNMENT_OFFERED,
  frictionSummary,
  overridesFrom,
  type FrictionKnobs,
} from "@/lib/research/friction";
import { configSummary, roundsLine } from "@/lib/markets/trading/summary";
import { InfoTip } from "@/components/ui";
import { Check } from "@/components/icons";
import { Btn, DeskField, DeskInput, Notice, Pane, PaneHead, Switcher, SwitchRow } from "@/components/markets/ui";
import { useToast } from "@/components/Toast";

const MARKET_TEXT: Record<MarketData, string> = {
  historical: "Real history",
  simulated: "Simulated",
};

const PERIOD_TEXT: Record<TradingPeriod, string> = {
  year: "Year",
  half: "6\u00a0months",
  quarter: "Quarter",
  month: "Month",
  week: "Week",
};

// Every number the host can type, as the text in its box: a half-typed "0."
// must survive a render. Percent options are shown in percent.
type NumKey =
  | "num_rounds"
  | "round_seconds"
  | "starting_wealth"
  | "universe_size"
  | "initial_margin"
  | "maint_long"
  | "maint_short"
  | "borrow_fee"
  | "borrow_spread"
  | "spread"
  | "commission";

const PERCENT = new Set<NumKey>([
  "initial_margin",
  "maint_long",
  "maint_short",
  "borrow_fee",
  "borrow_spread",
  "spread",
]);

// What each option accepts, for the error under its box (the server's limits).
const LIMITS: Partial<Record<keyof TradingConfig, string>> = {
  num_rounds: "a whole number from 1 to 100",
  round_seconds: "a whole number from 30 to 600",
  starting_wealth: "between $1,000 and $10,000,000",
  universe_size: "a whole number from 5 to 25",
  initial_margin: "between 25% and 100%",
  maint_long: "at least 10% and no more than the initial margin",
  maint_short: "between 10% and 100%",
  borrow_fee: "between 0% and 50%",
  borrow_spread: "between 0% and 20%",
  spread: "between 0% and 2%",
  commission: "between $0 and $100",
};

const shown = (k: NumKey, v: number) =>
  String(PERCENT.has(k) ? Math.round(v * 100 * 1e6) / 1e6 : v);

function initialText(): Record<NumKey, string> {
  const out = {} as Record<NumKey, string>;
  for (const k of [
    "num_rounds",
    "round_seconds",
    "starting_wealth",
    "universe_size",
    "initial_margin",
    "maint_long",
    "maint_short",
    "borrow_fee",
    "borrow_spread",
    "spread",
    "commission",
  ] as NumKey[]) {
    out[k] = shown(k, TRADING_DEFAULTS[k]);
  }
  // the default is no timer (0); this is what the box holds once it is on
  out.round_seconds = String(DEFAULT_TIMER_SECONDS);
  return out;
}

/**
 * The paper trading setup: what a round covers and how many, on screen;
 * everything else behind "Advanced" (the optional round timer included). The
 * game being built is summed up in plain words beside it, above the Create
 * button. Validation mirrors create_trading_session
 * (lib/markets/trading/config.ts), and the server is still the authority: it
 * also checks the market data covers the chosen era.
 */
export function TradingSetupForm({ supabase }: { supabase: SupabaseClient }) {
  const router = useRouter();
  const toast = useToast();
  const [label, setLabel] = useState("");
  const [period, setPeriod] = useState<TradingPeriod>(TRADING_DEFAULTS.period);
  const [text, setText] = useState(initialText);
  const [timed, setTimed] = useState(TRADING_DEFAULTS.round_seconds > 0);
  const [flags, setFlags] = useState({
    margin_enabled: TRADING_DEFAULTS.margin_enabled,
    shorting_enabled: TRADING_DEFAULTS.shorting_enabled,
    headlines: TRADING_DEFAULTS.headlines,
    allow_late_join: TRADING_DEFAULTS.allow_late_join,
    show_full_leaderboard_to_students:
      TRADING_DEFAULTS.show_full_leaderboard_to_students,
  });
  const [friction, setFrictionState] = useState<FrictionProfile>(
    TRADING_DEFAULTS.friction_profile,
  );
  // "random": each student gets Low or High at random (built, not offered yet)
  const [assignRandom, setAssignRandom] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [knobs, setKnobs] = useState<FrictionKnobs>(
    FRICTION_PRESETS[TRADING_DEFAULTS.friction_profile],
  );
  const [cooldownText, setCooldownText] = useState(
    String(
      FRICTION_PRESETS[TRADING_DEFAULTS.friction_profile].cooldown_seconds,
    ),
  );
  const [researchMode, setResearchMode] = useState(
    TRADING_DEFAULTS.research_mode,
  );
  const setFriction = (f: FrictionProfile) => {
    setFrictionState(f);
    setAssignRandom(false);
    // a new preset starts the knobs over from it
    setKnobs(FRICTION_PRESETS[f]);
    setCooldownText(String(FRICTION_PRESETS[f].cooldown_seconds));
  };
  const setKnob = (k: keyof FrictionKnobs) => (v: boolean) =>
    setKnobs((x) => ({ ...x, [k]: v }));
  const [advanced, setAdvanced] = useState(false);
  const [pickYear, setPickYear] = useState(false);
  const [year, setYear] = useState("");
  // which markets the database holds (get_market_data_options, 0037); until it
  // answers, or if it fails, the server picks (real history when it has any)
  const [options, setOptions] = useState<MarketDataOptions | null>(null);
  const [market, setMarket] = useState<MarketData | null>(null);
  useEffect(() => {
    let live = true;
    supabase.rpc("get_market_data_options").then(({ data, error }) => {
      if (!live || error || !data) return;
      const o = data as MarketDataOptions;
      setOptions(o);
      setMarket(
        (m) =>
          m ?? (o.historical ? "historical" : o.simulated ? "simulated" : null),
      );
    });
    return () => {
      live = false;
    };
  }, [supabase]);
  const simulated = market === "simulated";
  const bothMarkets = !!options?.historical && !!options?.simulated;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // the knobs as typed: the cooldown box is text so a half-typed number survives
  function effectiveKnobs(): FrictionKnobs {
    const t = cooldownText.trim();
    return { ...knobs, cooldown_seconds: t === "" ? NaN : Number(t) };
  }
  const shownKnobs = customize ? effectiveKnobs() : FRICTION_PRESETS[friction];

  const num = (k: NumKey): number => {
    const t = text[k].trim();
    if (t === "") return NaN;
    const v = Number(t);
    return PERCENT.has(k) ? Math.round((v / 100) * 1e8) / 1e8 : v;
  };
  const setNum = (k: NumKey) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setText((t) => ({ ...t, [k]: e.target.value }));
  const setFlag = (k: keyof typeof flags) => (v: boolean) =>
    setFlags((f) => ({ ...f, [k]: v }));

  const config: Partial<TradingConfig> = {
    ...(label.trim() ? { label: label.trim().slice(0, 60) } : {}),
    ...(market ? { market_data: market } : {}),
    period,
    num_rounds: num("num_rounds"),
    // 0 means no timer, so a typed 0 is out of range rather than "off"
    round_seconds: timed ? num("round_seconds") || NaN : 0,
    starting_wealth: num("starting_wealth"),
    universe_size: num("universe_size"),
    initial_margin: num("initial_margin"),
    maint_long: num("maint_long"),
    maint_short: num("maint_short"),
    borrow_fee: num("borrow_fee"),
    borrow_spread: num("borrow_spread"),
    spread: num("spread"),
    commission: num("commission"),
    friction_profile: friction,
    friction_assignment: assignRandom ? "per_player" : "session",
    friction_arms: ["low", "high"],
    friction_overrides:
      customize && !assignRandom
        ? overridesFrom(friction, effectiveKnobs())
        : {},
    research_mode: researchMode,
    ...flags,
  };
  const problems = tradingConfigProblems(config);
  const errorFor = (k: keyof TradingConfig) =>
    problems.some((p) => p.field === k)
      ? `Must be ${LIMITS[k] ?? "valid"}`
      : null;
  const yearNum = Number(year);
  const ownYear = pickYear && !simulated;
  const yearBad =
    ownYear &&
    !(Number.isInteger(yearNum) && yearNum >= 1900 && yearNum < 2100);
  // A problem hidden in a closed Advanced section must still say where it is.
  const hiddenProblem =
    !advanced && (yearBad || problems.some((p) => p.field !== "num_rounds"));

  const rounds = num("num_rounds");
  // Summed up in the same words as the host's settings panel.
  const whole = { ...TRADING_DEFAULTS, ...config };

  async function create() {
    setBusy(true);
    setError(null);
    const result = await createTradingSession(
      supabase,
      config,
      ownYear ? yearNum : null,
    );
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    if (result.warning) toast(result.warning);
    router.push(tradeHostPath(result.id));
  }

  return (
    <div className="mx-auto grid w-full max-w-[1480px] items-start gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6 lg:p-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="grid min-w-0 gap-4">
        <div className="flex items-center gap-2 pt-1">
          <h1 className="text-2xl tracking-tight text-ink">New paper trading session</h1>
          <InfoTip label="About paper trading">
            {simulated
              ? "Students trade stocks in a simulated market, one round at a time. Each round plays out the market over the period it covers."
              : "Students trade real stocks from a hidden stretch of history, one round at a time. Each round plays out the market over the period it covers; the real names and dates are revealed when the game ends."}
          </InfoTip>
        </div>

        <Pane label="The game" className="grid gap-x-6 gap-y-5 p-4 sm:p-5 xl:grid-cols-2">
          <DeskField
            label="Session name"
            hint="Optional, only you see it"
            className={bothMarkets ? undefined : "xl:col-span-2"}
          >
            {(ids) => <DeskInput {...ids} value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />}
          </DeskField>
          {bothMarkets ? (
            <Choice
              label="Market data"
              options={(["historical", "simulated"] as const).map((m) => ({ value: m, label: MARKET_TEXT[m] }))}
              value={market ?? "historical"}
              onChange={setMarket}
            />
          ) : null}
          <Choice
            label="Each round covers"
            options={PERIODS.map((p) => ({ value: p, label: PERIOD_TEXT[p] }))}
            value={period}
            onChange={setPeriod}
          />
          <DeskField
            label={`Number of ${periodPlural(period)}`}
            hint={
              Number.isInteger(rounds) && rounds >= 1 ? `${windowLength(period, rounds)} of market time` : undefined
            }
            error={errorFor("num_rounds")}
          >
            {(ids) => (
              <NumberInput {...ids} value={text.num_rounds} min={1} max={100} onChange={setNum("num_rounds")} />
            )}
          </DeskField>
        </Pane>

        <Pane className="px-4 py-1.5 sm:px-5">
          <SwitchRow
            label="Advanced setup"
            hint="Cash, timer, margin, short selling, friction, research and class settings"
            checked={advanced}
            onChange={setAdvanced}
          />
        </Pane>

        {advanced ? (
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <div className="grid min-w-0 gap-4">
              <Group title="Money">
                <div className="grid gap-4 sm:grid-cols-2">
                  <DeskField label="Starting cash" error={errorFor("starting_wealth")}>
                    {(ids) => (
                      <NumberInput
                        {...ids}
                        decimal
                        prefix="$"
                        value={text.starting_wealth}
                        onChange={setNum("starting_wealth")}
                      />
                    )}
                  </DeskField>
                  <DeskField label="Companies" hint="Plus an index fund" error={errorFor("universe_size")}>
                    {(ids) => (
                      <NumberInput
                        {...ids}
                        value={text.universe_size}
                        min={5}
                        max={25}
                        onChange={setNum("universe_size")}
                      />
                    )}
                  </DeskField>
                  <DeskField
                    label="Spread"
                    info="Every trade pays half of it: buys fill a little above the price, sells a little below."
                    error={errorFor("spread")}
                  >
                    {(ids) => (
                      <NumberInput
                        {...ids}
                        decimal
                        suffix="%"
                        step={0.01}
                        value={text.spread}
                        onChange={setNum("spread")}
                      />
                    )}
                  </DeskField>
                  <DeskField label="Commission per order" error={errorFor("commission")}>
                    {(ids) => (
                      <NumberInput
                        {...ids}
                        decimal
                        prefix="$"
                        value={text.commission}
                        onChange={setNum("commission")}
                      />
                    )}
                  </DeskField>
                </div>
              </Group>

              <Group title="Timer">
                <SwitchRow
                  label="Limit the trading time each round"
                  hint={timed ? undefined : "Trading stays open until you close the round."}
                  checked={timed}
                  onChange={setTimed}
                />
                {timed ? (
                  <DeskField
                    label="Trading time each round"
                    hint="You can add time during a round"
                    error={errorFor("round_seconds")}
                    className="mt-2"
                  >
                    {(ids) => (
                      <NumberInput
                        {...ids}
                        suffix="s"
                        value={text.round_seconds}
                        min={30}
                        max={600}
                        onChange={setNum("round_seconds")}
                        wrapperClassName={HALF}
                      />
                    )}
                  </DeskField>
                ) : null}
              </Group>

              <Group title="Margin">
                <SwitchRow
                  label="Let students borrow to buy (margin)"
                  hint="Students see what each loan costs and must agree to it first."
                  checked={flags.margin_enabled}
                  onChange={setFlag("margin_enabled")}
                />
                {flags.margin_enabled ? (
                  <div className="mt-2 grid gap-4 sm:grid-cols-2">
                    <DeskField
                      label="Initial margin"
                      info="The share of a purchase the student pays with their own money. 50% lets them buy up to 2× their account."
                      error={errorFor("initial_margin")}
                    >
                      {(ids) => (
                        <NumberInput
                          {...ids}
                          decimal
                          suffix="%"
                          value={text.initial_margin}
                          onChange={setNum("initial_margin")}
                        />
                      )}
                    </DeskField>
                    <DeskField
                      label="Maintenance margin"
                      info="If equity falls below this share of the stocks held, the largest position is sold at the close."
                      error={errorFor("maint_long")}
                    >
                      {(ids) => (
                        <NumberInput
                          {...ids}
                          decimal
                          suffix="%"
                          value={text.maint_long}
                          onChange={setNum("maint_long")}
                        />
                      )}
                    </DeskField>
                    <DeskField
                      label="Loan rate above T-bills"
                      info="A margin loan costs the T-bill rate of the day plus this, per year."
                      error={errorFor("borrow_spread")}
                    >
                      {(ids) => (
                        <NumberInput
                          {...ids}
                          decimal
                          suffix="%"
                          value={text.borrow_spread}
                          onChange={setNum("borrow_spread")}
                        />
                      )}
                    </DeskField>
                  </div>
                ) : null}
              </Group>

              <Group title="Short selling">
                <SwitchRow
                  label="Let students sell short"
                  checked={flags.shorting_enabled}
                  onChange={setFlag("shorting_enabled")}
                />
                {flags.shorting_enabled ? (
                  <div className="mt-2 grid gap-4 sm:grid-cols-2">
                    <DeskField
                      label="Borrow fee per year"
                      info="Charged daily on the value of every short position."
                      error={errorFor("borrow_fee")}
                    >
                      {(ids) => (
                        <NumberInput
                          {...ids}
                          decimal
                          suffix="%"
                          step={0.1}
                          value={text.borrow_fee}
                          onChange={setNum("borrow_fee")}
                        />
                      )}
                    </DeskField>
                    <DeskField
                      label="Short maintenance"
                      info="A short position needs equity of at least this share of its value, or it is bought back at the close."
                      error={errorFor("maint_short")}
                    >
                      {(ids) => (
                        <NumberInput
                          {...ids}
                          decimal
                          suffix="%"
                          value={text.maint_short}
                          onChange={setNum("maint_short")}
                        />
                      )}
                    </DeskField>
                  </div>
                ) : null}
              </Group>
            </div>

            <div className="grid min-w-0 gap-4">
              <Group title="Friction">
                <Switcher<FrictionProfile | "random">
                  label="Friction"
                  options={[
                    ...FRICTION_PROFILES.map((f) => ({ value: f, label: FRICTION_PROFILE_TEXT[f].label })),
                    ...(PER_PLAYER_ASSIGNMENT_OFFERED
                      ? [{ value: "random" as const, label: "Low or High at random" }]
                      : []),
                  ]}
                  value={assignRandom ? "random" : friction}
                  onChange={(v) => {
                    if (v === "random") {
                      setAssignRandom(true);
                      setCustomize(false);
                    } else {
                      setFriction(v);
                    }
                  }}
                />
                {assignRandom ? (
                  <p className="mt-3 text-[13px] text-ink-muted">
                    Each student gets Low or High when they join, balanced across the class. Only you see who has
                    which.
                  </p>
                ) : (
                  <>
                    <p className="mt-3 text-[13px] text-ink-muted">{FRICTION_PROFILE_TEXT[friction].line}.</p>
                    <CheckList
                      className="mt-2"
                      lines={frictionSummary(
                        Number.isFinite(shownKnobs.cooldown_seconds)
                          ? shownKnobs
                          : { ...shownKnobs, cooldown_seconds: 0 },
                      )}
                    />
                    <SwitchRow
                      label="Customize each setting"
                      checked={customize}
                      onChange={setCustomize}
                      className="mt-3 border-t-hair border-line pt-2"
                    />
                    {customize ? (
                      <div className="divide-y-hair divide-line">
                        {KNOB_KEYS.filter((k) => k !== "cooldown_seconds").map((k) => (
                          <SwitchRow
                            key={k}
                            label={KNOB_TEXT[k]}
                            checked={knobs[k] as boolean}
                            onChange={setKnob(k)}
                          />
                        ))}
                        <DeskField
                          label={`${KNOB_TEXT.cooldown_seconds} (seconds)`}
                          error={
                            errorFor("friction_overrides") ? `Must be a whole number from 0 to ${COOLDOWN_MAX}` : null
                          }
                          className="pt-3"
                        >
                          {(ids) => (
                            <NumberInput
                              {...ids}
                              value={cooldownText}
                              min={0}
                              max={COOLDOWN_MAX}
                              onChange={(e) => setCooldownText(e.target.value)}
                              wrapperClassName={HALF}
                            />
                          )}
                        </DeskField>
                      </div>
                    ) : null}
                  </>
                )}
              </Group>

              <Group title="Research">
                <SwitchRow
                  label="Research mode (consent screen first)"
                  hint={
                    researchMode
                      ? "Students answer a consent screen before they play; only those who agree are recorded."
                      : "Behaviour is logged for every student, under codes instead of names."
                  }
                  checked={researchMode}
                  onChange={setResearchMode}
                />
              </Group>

              <Group title="The class">
                <div className="divide-y-hair divide-line">
                  <SwitchRow
                    label="Market headlines each round"
                    checked={flags.headlines}
                    onChange={setFlag("headlines")}
                  />
                  <SwitchRow
                    label="Show full leaderboard to students"
                    checked={flags.show_full_leaderboard_to_students}
                    onChange={setFlag("show_full_leaderboard_to_students")}
                  />
                  <SwitchRow
                    label="Allow late join (after start)"
                    checked={flags.allow_late_join}
                    onChange={setFlag("allow_late_join")}
                  />
                </div>
              </Group>

              {simulated ? null : (
                <Group title="Era">
                  <SwitchRow
                    label="Pick the era myself"
                    hint={
                      pickYear
                        ? undefined
                        : `The server picks a random era with enough data for this many ${periodPlural(period)}.`
                    }
                    checked={pickYear}
                    onChange={setPickYear}
                  />
                  {pickYear ? (
                    <DeskField
                      label="Year 1 is"
                      hint="The real year the game starts in. Students never see it."
                      error={yearBad && year !== "" ? "Enter a year, like 1987" : null}
                      className="mt-2"
                    >
                      {(ids) => (
                        <NumberInput
                          {...ids}
                          value={year}
                          onChange={(e) => setYear(e.target.value)}
                          wrapperClassName={HALF}
                        />
                      )}
                    </DeskField>
                  ) : null}
                </Group>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Like an order ticket: what is about to be created, and the button, always in view. */}
      <aside className="min-w-0 lg:sticky lg:top-20">
        <Pane label="Summary" className="p-4 sm:p-5">
          <h2 className="text-[13px] !font-medium text-ink-muted">Your game</h2>
          <p className="num mt-1 text-base font-semibold tracking-tight text-ink">{roundsLine(whole)}</p>
          <CheckList className="mt-4 border-t-hair border-line pt-4" lines={configSummary(whole)} />
          {hiddenProblem ? (
            <Notice tone="error" className="mt-4">
              An advanced setting is out of range. Open Advanced setup to fix it.
            </Notice>
          ) : null}
          {error ? (
            <Notice tone="error" className="mt-4">
              {error}
            </Notice>
          ) : null}
          <Btn
            variant="primary"
            size="lg"
            onClick={create}
            disabled={busy || problems.length > 0 || yearBad}
            className="mt-5 w-full"
          >
            {busy ? "Creating…" : "Create session"}
          </Btn>
        </Pane>
      </aside>
    </div>
  );
}

/** A lone box lines up with the two-column grids around it. */
const HALF = "sm:max-w-[calc(50%-0.5rem)]";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Pane className="pb-4">
      <PaneHead title={title} className="sm:px-5" />
      <div className="px-4 sm:px-5">{children}</div>
    </Pane>
  );
}

/** A labelled row of options, one of them chosen. */
function Choice<T extends string>({
  label,
  ...props
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="min-w-0">
      <span aria-hidden="true" className="mb-1.5 block text-[13px] font-medium text-ink">
        {label}
      </span>
      <Switcher label={label} {...props} className="[&>button]:px-0.5" />
    </div>
  );
}

function CheckList({ lines, className }: { lines: string[]; className?: string }) {
  return (
    <ul className={clsx("space-y-2 text-[13px] leading-5 text-ink", className)}>
      {lines.map((line) => (
        <li key={line} className="flex gap-2.5">
          <Check className="mt-[3px] shrink-0 text-play" />
          <span className="min-w-0">{line}</span>
        </li>
      ))}
    </ul>
  );
}

/** A number box; `decimal` brings up a keypad with a decimal point. */
function NumberInput({ decimal, ...props }: ComponentProps<typeof DeskInput> & { decimal?: boolean }) {
  return <DeskInput type="number" inputMode={decimal ? "decimal" : "numeric"} {...props} />;
}
