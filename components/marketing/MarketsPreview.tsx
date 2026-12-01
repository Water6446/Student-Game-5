import localFont from "next/font/local";
import { clsx } from "@/components/clsx";
import { DeskMark } from "@/components/markets/AppBar";
import { Change, MarketStatus } from "@/components/markets/ui";
import { MARKETS_PAGE } from "@/lib/marketing/content";

// The replica wears the trading desk's look (DESIGN.md §12) on its own element,
// so it needs the desk's typeface here too. Not preloaded: it is decoration.
const desk = localFont({
  src: "../../app/fonts/figtree-latin.woff2",
  weight: "300 900",
  variable: "--font-desk",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: ["'Figtree Extra'", "'Figtree Fallback'"],
});

/**
 * A static replica of the student's trading desk, built from its own parts and
 * theme: the market on the left, the chosen stock's chart on the right, with
 * the hatched stretch still to be played. An illustration: hidden from screen
 * readers, which get the caption. The frame is the site's; the inside is the
 * desk's. Used by the /markets hub and the homepage's Markets band.
 */
export function MarketsPreview() {
  const p = MARKETS_PAGE.preview;
  return (
    <figure className="mx-auto w-full max-w-lg">
      <div aria-hidden="true" className="overflow-hidden rounded-2xl border-2 border-ink shadow-card">
        <div className={clsx("desk bg-surface font-sans text-ink", desk.variable)}>
          <div className="flex h-12 items-center justify-between gap-3 border-b-hair border-line px-3">
            <span className="flex min-w-0 items-center gap-2">
              <DeskMark className="!h-6 !w-6" />
              <span className="truncate text-sm font-semibold tracking-tight">{p.title}</span>
            </span>
            <MarketStatus phase="open" secs={null} />
          </div>

          <div className="grid grid-cols-[7.25rem_minmax(0,1fr)] sm:grid-cols-[9.5rem_minmax(0,1fr)]">
            <ul className="divide-y-hair divide-line border-r-hair border-line">
              {p.rows.map((r) => (
                <li
                  key={r.ticker}
                  className={clsx(
                    "flex h-[58px] items-center justify-between gap-2 px-3",
                    r.ticker === p.open.ticker && "bg-play-soft shadow-[inset_3px_0_0_rgb(var(--play))]",
                  )}
                >
                  <span className="text-[13px] font-semibold">{r.ticker}</span>
                  <span className="flex flex-col items-end">
                    <span className="num hidden text-[13px] font-semibold leading-5 sm:block">{r.price}</span>
                    <Change value={r.change} className="text-xs font-medium" />
                  </span>
                </li>
              ))}
            </ul>

            <div className="flex min-w-0 flex-col p-3 sm:p-4">
              <span className="truncate text-[13px] text-ink-muted">{p.open.name}</span>
              <span className="num mt-0.5 text-[26px] font-semibold leading-tight tracking-tight">{p.open.price}</span>
              <span className="text-xs text-ink-muted">
                <Change value={p.open.change} caret className="font-semibold" /> {p.open.span}
              </span>
              <Line values={p.open.chart} />
              <span className="num mt-2 flex justify-between text-[11px] text-ink-subtle">
                <span>{p.open.from}</span>
                <span>{p.open.to}</span>
                <span className="w-[14%] text-center font-semibold text-ink">{p.open.ahead}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-sm text-ink-muted">{p.caption}</figcaption>
    </figure>
  );
}

/** The chart's line over its dotted baseline, and the hatched period ahead. */
function Line({ values }: { values: readonly number[] }) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * 88;
  const line = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const end = y(values[values.length - 1]);
  return (
    <span className="mt-3 flex min-h-[120px] flex-1">
      <span className="relative block min-w-0 flex-1">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-gain">
          <polygon points={`0,100 ${line} 100,100`} fill="currentColor" fillOpacity={0.08} />
          <line
            x1={0}
            x2={100}
            y1={y(values[0])}
            y2={y(values[0])}
            className="stroke-ink-subtle"
            strokeDasharray="1 4"
            strokeLinecap="round"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={line}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span
          className="absolute right-0 h-3 w-3 -translate-y-1/2 translate-x-1/2 rounded-full border-2 border-surface bg-gain"
          style={{ top: `${end}%` }}
        />
      </span>
      <span
        className="block w-[14%] border-l-hair border-dashed border-line-strong"
        style={{
          backgroundImage: "repeating-linear-gradient(135deg, rgb(var(--line)) 0 1px, transparent 1px 6px)",
        }}
      />
    </span>
  );
}
