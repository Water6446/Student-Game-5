"use client";

import {
  forwardRef,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { clsx } from "@/components/clsx";
import { InfoTip } from "@/components/ui";
import {
  AlertTriangle,
  CaretDown,
  CaretUp,
  Check,
  ChevronDown,
  Clock,
  Info,
  Lock,
  Moon,
  Sun,
} from "@/components/icons";
import { formatCountdown } from "@/lib/markets/clock";
import { returnText, signedCents } from "@/lib/markets/format";
import type { TradingPhase } from "@/lib/markets/trading/phase";
import { useDeskTheme } from "./DeskTheme";

// The trading desk's primitives (DESIGN.md §12). Every paper trading screen is
// built from these, never from components/ui.tsx, which is Academy Arcade.
// Touch targets are 44px on phones and tighten from `lg` up, where the screens
// are a mouse-and-keyboard workspace.

// ---- buttons ------------------------------------------------------------------------

const BTN_VARIANT = {
  /** the one action a screen is for */
  primary: "bg-play text-on-fill hover:brightness-110 active:brightness-95",
  buy: "bg-gain text-on-fill hover:brightness-110 active:brightness-95",
  sell: "bg-loss text-on-fill hover:brightness-110 active:brightness-95",
  outline: "border-hair border-line-strong bg-surface text-ink hover:bg-paper-2 active:bg-line",
  quiet: "bg-paper-2 text-ink hover:bg-line active:bg-line",
  ghost: "text-ink-muted hover:bg-paper-2 hover:text-ink active:bg-line",
} as const;

const BTN_SIZE = {
  sm: "min-h-[44px] rounded-md px-3 text-[13px] lg:min-h-[32px] lg:px-2.5",
  md: "min-h-[44px] rounded-lg px-4 text-sm lg:min-h-[38px]",
  /** the full-width call to action: a pill */
  lg: "min-h-[48px] rounded-full px-5 text-[15px]",
} as const;

export type DeskButtonVariant = keyof typeof BTN_VARIANT;

/** Button styling for a <Link>, so a link and a button side by side match. */
export function deskButton(
  variant: DeskButtonVariant = "primary",
  size: keyof typeof BTN_SIZE = "md",
  className?: string,
): string {
  return clsx(
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-[background-color,color,filter]",
    "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:brightness-100",
    BTN_VARIANT[variant],
    BTN_SIZE[size],
    className,
  );
}

export const Btn = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: DeskButtonVariant; size?: keyof typeof BTN_SIZE }
>(function Btn({ variant = "primary", size = "md", className, type = "button", ...props }, ref) {
  return <button ref={ref} type={type} className={deskButton(variant, size, className)} {...props} />;
});

/** A square icon button. `label` is its accessible name and its tooltip. */
export const IconBtn = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & { label: string }
>(function IconBtn({ label, className, type = "button", ...props }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={clsx(
        "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-lg text-ink-muted transition-colors hover:bg-paper-2 hover:text-ink lg:h-9 lg:w-9",
        className,
      )}
      {...props}
    />
  );
});

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useDeskTheme();
  const dark = theme === "dark";
  return (
    <IconBtn
      label={dark ? "Switch to the light theme" : "Switch to the dark theme"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={className}
    >
      {dark ? <Sun /> : <Moon />}
    </IconBtn>
  );
}

// ---- panes ----------------------------------------------------------------------------

/**
 * A pane: a plain surface with a hairline edge. Inside the workspace, panes
 * meet edge to edge (`flush`); elsewhere they are separate cards.
 */
export function Pane({
  children,
  className,
  flush = false,
  label,
}: {
  children: ReactNode;
  className?: string;
  flush?: boolean;
  /** names the region when it has no heading of its own */
  label?: string;
}) {
  return (
    <section
      aria-label={label}
      className={clsx("min-w-0 bg-surface", !flush && "rounded-xl border-hair border-line", className)}
    >
      {children}
    </section>
  );
}

/** A pane's title row, with an optional count, tip and action. */
export function PaneHead({
  title,
  count,
  info,
  action,
  as: Tag = "h2",
  className,
}: {
  title: ReactNode;
  count?: ReactNode;
  info?: ReactNode;
  action?: ReactNode;
  as?: "h1" | "h2" | "h3";
  className?: string;
}) {
  return (
    <div className={clsx("flex min-h-[44px] items-center justify-between gap-3 px-4", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <Tag className="truncate text-sm text-ink">{title}</Tag>
        {count != null ? <span className="num text-[13px] text-ink-subtle">{count}</span> : null}
        {info ? (
          <InfoTip label={`About ${typeof title === "string" ? title.toLowerCase() : "this"}`}>{info}</InfoTip>
        ) : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-1">{action}</div> : null}
    </div>
  );
}

/** One line of a label and its figure, as in a brokerage's account summary. */
export function Row({
  label,
  info,
  children,
  strong,
  className,
}: {
  label: ReactNode;
  info?: ReactNode;
  children: ReactNode;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className={clsx("flex min-h-[34px] items-center justify-between gap-4 text-[13px]", className)}>
      <dt className={clsx("flex min-w-0 items-center gap-1.5", strong ? "font-semibold text-ink" : "text-ink-muted")}>
        {label}
        {info ? (
          <InfoTip label={`About ${typeof label === "string" ? label.toLowerCase() : "this"}`}>{info}</InfoTip>
        ) : null}
      </dt>
      <dd className={clsx("num shrink-0 text-right text-ink", strong ? "font-semibold" : "font-medium")}>{children}</dd>
    </div>
  );
}

/** A label over its figure, for a strip of headline numbers. */
export function Figure({
  label,
  info,
  children,
  hint,
  className,
}: {
  label: ReactNode;
  info?: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx("min-w-0", className)}>
      <dt className="flex min-h-5 items-center gap-1.5 text-xs text-ink-muted">
        <span className="truncate">{label}</span>
        {info ? (
          <InfoTip label={`About ${typeof label === "string" ? label.toLowerCase() : "this"}`}>{info}</InfoTip>
        ) : null}
      </dt>
      <dd className="num mt-0.5 truncate text-[15px] font-semibold text-ink">{children}</dd>
      {hint ? <dd className="mt-0.5 text-xs text-ink-subtle">{hint}</dd> : null}
    </div>
  );
}

export function Skel({ className }: { className?: string }) {
  return <span aria-hidden="true" className={clsx("block animate-pulse-soft rounded-md bg-ink/[0.07]", className)} />;
}

export function Empty({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx("flex flex-col items-center justify-center gap-3 px-6 py-8 text-center", className)}>
      <p className="max-w-[36ch] text-sm text-ink-muted">{children}</p>
      {action}
    </div>
  );
}

/** A small label: a sector, an order's status. Neutral unless it means something. */
export function Tag({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "info" | "gain" | "loss" | "warn";
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold leading-4",
        tone === "neutral" && "bg-paper-2 text-ink-muted",
        tone === "info" && "bg-play-soft text-play",
        tone === "gain" && "bg-gain-soft text-gain",
        tone === "loss" && "bg-loss-soft text-loss",
        tone === "warn" && "bg-brand-soft text-brand-strong",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Something the reader should know. An icon and the wording carry it, not the colour. */
export function Notice({
  children,
  title,
  tone = "info",
  className,
}: {
  children?: ReactNode;
  title?: ReactNode;
  tone?: "info" | "warn" | "error" | "success";
  className?: string;
}) {
  const icon =
    tone === "success" ? <Check /> : tone === "info" ? <Info /> : <AlertTriangle />;
  return (
    <div
      role={tone === "error" || tone === "warn" ? "alert" : "status"}
      className={clsx(
        "flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-[13px] leading-5 text-ink",
        tone === "info" && "bg-play-soft",
        tone === "warn" && "bg-brand-soft",
        tone === "error" && "bg-loss-soft",
        tone === "success" && "bg-gain-soft",
        className,
      )}
    >
      <span
        className={clsx(
          "mt-0.5 shrink-0 text-base",
          tone === "info" && "text-play",
          tone === "warn" && "text-brand-strong",
          tone === "error" && "text-loss",
          tone === "success" && "text-gain",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold">{title}</div> : null}
        {children}
      </div>
    </div>
  );
}

// ---- figures ----------------------------------------------------------------------------

/**
 * A signed change in gain or loss colour: "+5.23%", "−$12.40". The sign (and
 * the triangle, with `caret`) says the direction as well as the colour. A
 * change that rounds to zero is neutral.
 */
export function Change({
  value,
  money,
  digits = 2,
  caret = false,
  className,
}: {
  /** a fraction (0.05 = 5%), or dollars when `money` is set */
  value: number | null | undefined;
  money?: boolean;
  /** decimals of a percentage */
  digits?: number;
  caret?: boolean;
  className?: string;
}) {
  const v = value ?? null;
  const text = v == null ? "—" : money ? signedCents(v) : returnText(v, digits);
  const dir = v == null || text.replace(/[^1-9]/g, "") === "" ? 0 : v > 0 ? 1 : -1;
  return (
    <span
      className={clsx(
        // sits on the text's baseline, whatever the triangle does
        "num inline-flex items-baseline gap-1 whitespace-nowrap",
        dir > 0 ? "text-gain" : dir < 0 ? "text-loss" : "text-ink-muted",
        className,
      )}
    >
      {caret && dir !== 0 ? (
        <span aria-hidden="true" className="self-center text-[0.6em]">
          {dir > 0 ? <CaretUp /> : <CaretDown />}
        </span>
      ) : null}
      {text}
    </span>
  );
}

/** A rank: the top three on a tinted square, everyone else a plain figure. */
export function Rank({ rank, className }: { rank: number; className?: string }) {
  return (
    <span
      className={clsx(
        "num inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded px-1 text-[13px] font-semibold",
        rank === 1 ? "bg-ink text-paper-inverse" : rank <= 3 ? "bg-paper-2 text-ink" : "text-ink-subtle",
        className,
      )}
    >
      {rank}
    </span>
  );
}

const URGENT_SECONDS = 10;

/**
 * Whether the market is taking orders, and for how long when the round is
 * timed (`secs` is null when it is not). The word carries it; the dot repeats it.
 */
export function MarketStatus({
  phase,
  secs,
  size = "md",
  className,
}: {
  phase: TradingPhase;
  secs: number | null;
  size?: "md" | "lg";
  className?: string;
}) {
  const open = phase === "open";
  const urgent = open && secs != null && secs <= URGENT_SECONDS;
  const text =
    phase === "open"
      ? "Market open"
      : phase === "lobby"
        ? "Not started"
        : phase === "revealed"
          ? "Results in"
          : phase === "finished"
            ? "Game over"
            : phase === "loading"
              ? "Getting ready"
              : "Market closed";
  return (
    <span
      className={clsx(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-semibold",
        size === "lg" ? "gap-3 px-5 py-2 text-2xl" : "min-h-[28px] gap-1.5 px-2.5 text-xs",
        urgent ? "bg-loss text-on-fill" : open ? "bg-gain-soft text-gain" : "bg-paper-2 text-ink-muted",
        className,
      )}
    >
      {open && secs != null ? (
        <>
          <Clock aria-hidden="true" />
          <span className={size === "lg" ? undefined : "sr-only sm:not-sr-only"}>Closes in</span>
          {/* read out only at the end, not once a second */}
          <span className="num" aria-hidden={urgent ? undefined : true}>
            {formatCountdown(secs)}
          </span>
        </>
      ) : (
        <>
          {phase === "closed" ? (
            <Lock aria-hidden="true" />
          ) : (
            <span
              aria-hidden="true"
              className={clsx(
                "rounded-full",
                size === "lg" ? "h-3 w-3" : "h-1.5 w-1.5",
                open ? "bg-gain" : "bg-ink-subtle",
              )}
            />
          )}
          {text}
        </>
      )}
    </span>
  );
}

// ---- choices ----------------------------------------------------------------------------

/**
 * Underlined tabs over a panel. `panelId` is the id of the element they
 * switch; give it role="tabpanel". Arrow keys move between tabs.
 */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  panelId,
  className,
}: {
  tabs: readonly { value: T; label: ReactNode; count?: number | null }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  panelId: string;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKeyDown(e: KeyboardEvent, i: number) {
    const to =
      e.key === "ArrowRight"
        ? (i + 1) % tabs.length
        : e.key === "ArrowLeft"
          ? (i - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : null;
    if (to == null) return;
    e.preventDefault();
    onChange(tabs[to].value);
    refs.current[to]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} className={clsx("flex items-stretch gap-5", className)}>
      {tabs.map((t, i) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${panelId}-${t.value}`}
            aria-selected={on}
            aria-controls={panelId}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={clsx(
              "focus-inset relative inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold transition-colors lg:min-h-[40px]",
              on ? "text-ink" : "text-ink-muted hover:text-ink",
            )}
          >
            {t.label}
            {t.count ? (
              <span className="num rounded bg-paper-2 px-1.5 text-[11px] leading-4 text-ink-muted">{t.count}</span>
            ) : null}
            <span
              aria-hidden="true"
              className={clsx("absolute inset-x-0 bottom-0 h-0.5 rounded-full", on ? "bg-play" : "bg-transparent")}
            />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Plain text options in a row (1M, 3M, 1Y): the chart's range, a list's sort.
 * The chosen one is tinted and says so to assistive tech.
 */
export function Options<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly { value: T; label: ReactNode; ariaLabel?: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={clsx("flex items-center gap-0.5", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            aria-label={o.ariaLabel}
            title={o.ariaLabel}
            onClick={() => onChange(o.value)}
            className={clsx(
              "num inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md px-2.5 text-[13px] font-semibold transition-colors lg:min-h-[28px] lg:min-w-[36px] lg:px-2",
              on ? "bg-play-soft text-play" : "text-ink-muted hover:bg-paper-2 hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A grey track whose chosen option is a raised block: Buy / Sell, $ / Shares. */
export function Switcher<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly { value: T; label: ReactNode; ariaLabel?: string; tone?: "gain" | "loss" }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={clsx("grid rounded-lg bg-paper-2 p-0.5", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            aria-label={o.ariaLabel}
            onClick={() => onChange(o.value)}
            className={clsx(
              "min-h-[44px] rounded-md px-2 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-[32px]",
              on
                ? clsx(
                    "bg-surface shadow-[0_0_0_1px_rgb(var(--line)),0_1px_2px_rgb(0_0_0/0.08)]",
                    o.tone === "gain" ? "text-gain" : o.tone === "loss" ? "text-loss" : "text-ink",
                  )
                : "text-ink-muted hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ---- form controls ------------------------------------------------------------------------

const CONTROL =
  "desk-field flex min-h-[44px] items-center rounded-lg border-hair border-line-strong bg-surface transition-colors lg:min-h-[38px]";

/** A labelled control with a hint, or the reason it is wrong. */
export function DeskField({
  label,
  hint,
  info,
  error,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  info?: ReactNode;
  /** replaces the hint while set */
  error?: string | null;
  /** given the ids to wire up: `<DeskInput {...ids} />` */
  children: (ids: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={clsx("min-w-0", className)}>
      <div className="mb-1.5 flex items-center gap-1.5">
        <label htmlFor={id} className="text-[13px] font-medium text-ink">
          {label}
        </label>
        {info ? <InfoTip label={`About ${label.toLowerCase()}`}>{info}</InfoTip> : null}
      </div>
      {children({
        id,
        ...(note ? { "aria-describedby": noteId } : {}),
        ...(error ? { "aria-invalid": true as const } : {}),
      })}
      {note ? (
        <p id={noteId} className={clsx("mt-1 text-xs", error ? "font-medium text-loss" : "text-ink-subtle")}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

export const DeskInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & {
    prefix?: string;
    suffix?: string;
    icon?: ReactNode;
    /** right-aligned tabular figures */
    figures?: boolean;
    wrapperClassName?: string;
  }
>(function DeskInput({ prefix, suffix, icon, figures, wrapperClassName, className, ...props }, ref) {
  return (
    <span className={clsx(CONTROL, "gap-1 px-3", props.disabled && "opacity-60", wrapperClassName)}>
      {icon ? <span className="shrink-0 text-base text-ink-subtle">{icon}</span> : null}
      {prefix ? <span className="shrink-0 text-sm text-ink-muted">{prefix}</span> : null}
      {/* 16px on phones: iOS zooms the page into anything smaller */}
      <input
        ref={ref}
        {...props}
        className={clsx(
          "w-full min-w-0 bg-transparent py-2 text-base text-ink outline-none placeholder:text-ink-subtle lg:py-1 lg:text-sm",
          figures && "no-spinner num text-right font-semibold",
          className,
        )}
      />
      {suffix ? <span className="shrink-0 text-sm text-ink-muted">{suffix}</span> : null}
    </span>
  );
});

export function DeskSelect({
  className,
  wrapperClassName,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }) {
  return (
    <span className={clsx(CONTROL, "relative", props.disabled && "opacity-60", wrapperClassName)}>
      <select
        {...props}
        className={clsx(
          "w-full min-w-0 cursor-pointer appearance-none rounded-lg bg-surface py-2 pl-3 pr-8 text-base font-medium text-ink outline-none lg:py-1 lg:text-sm",
          className,
        )}
      />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 text-ink-muted" />
    </span>
  );
}

/** An on/off setting: its label, an optional line of help, and the switch. */
export function SwitchRow({
  label,
  hint,
  info,
  checked,
  onChange,
  disabled,
  className,
}: {
  label: string;
  hint?: ReactNode;
  info?: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={clsx("flex min-h-[44px] items-center justify-between gap-4", className)}>
      <div className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span id={id} className="text-[13px] font-medium text-ink">
            {label}
          </span>
          {info ? <InfoTip label={`About ${label.toLowerCase()}`}>{info}</InfoTip> : null}
        </span>
        {hint ? <p className="mt-0.5 text-xs text-ink-subtle">{hint}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx(
          // the track is 24px tall; the invisible ::after makes the target 44px
          "relative h-6 w-10 shrink-0 rounded-full transition-colors after:absolute after:-inset-2.5 after:content-['']",
          "disabled:cursor-not-allowed disabled:opacity-50",
          checked ? "bg-play" : "bg-line-strong",
        )}
      >
        <span
          aria-hidden="true"
          className={clsx(
            "absolute top-0.5 h-5 w-5 rounded-full bg-surface transition-[left] duration-150",
            checked ? "left-[18px]" : "left-0.5",
          )}
        />
      </button>
    </div>
  );
}

// ---- tables ---------------------------------------------------------------------------------

/** Header cell classes; `TH_NUM` right-aligns a column of figures. */
export const TH =
  "desk-th sticky top-0 z-[1] whitespace-nowrap px-3 py-2 text-left text-xs font-medium text-ink-muted first:pl-4 last:pr-4";
export const TH_NUM = `${TH} !text-right`;
export const TD = "whitespace-nowrap px-3 py-2 text-[13px] text-ink first:pl-4 last:pr-4";
export const TD_NUM = `${TD} num text-right`;
