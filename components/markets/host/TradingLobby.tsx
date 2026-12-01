"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { joinDisplayUrl, joinUrl } from "@/lib/game/db";
import { COLOR } from "@/lib/design/colors";
import { isSimulatedMarket } from "@/lib/markets/trading/config";
import { roundsLine } from "@/lib/markets/trading/summary";
import { ArrowRight, Check, Trash } from "@/components/icons";
import { CondensedList } from "@/components/CondensedList";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { RoundMeter } from "@/components/markets/RoundMeter";
import { Btn, Empty, MarketStatus, Notice, PaneHead, Tag } from "@/components/markets/ui";
import type { HostActions, HostModel } from "./model";
import { DevDataBanner, HostBar, RealDates, SettingsDisclosure } from "./parts";

// The lobby is a live roster, not a ranking: every name stays visible until the
// list is long enough that ~100 animated rows become a real jank source.
const LOBBY_CONDENSE = { threshold: 24 };

/**
 * Before the game: the code the room can scan, the roster as it fills, and the
 * panel with Start (in the place the next action keeps all game). Under Start:
 * the companies the class will trade (by their game names), the session's
 * settings and, for the host only, the real era.
 */
export function TradingLobby({ model, actions }: { model: HostModel; actions: HostActions }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { players, cfg } = model;
  const link = joinUrl(model.joinCode);

  async function run(fn: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    const e = await fn();
    // on success the session row flips to 'active' and the page re-renders
    if (e) {
      setError(e);
      setBusy(false);
    }
  }

  async function deleteSession() {
    const ok = await confirm({
      title: `Delete session ${model.joinCode}?`,
      body: "This permanently removes the lobby and everyone who has joined it. It cannot be undone.",
      confirmLabel: "Delete session",
      tone: "danger",
    });
    if (ok) void run(actions.deleteSession);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast("Join link copied");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("Couldn't copy: the link is shown above the button", { tone: "error" });
    }
  }

  const equities = model.instruments.filter((i) => i.kind === "equity");
  const index = model.instruments.find((i) => i.kind === "index_fund");
  const listed = index ? [index, ...equities] : equities;

  return (
    <div className="flex min-h-dvh flex-col lg:h-[calc(100dvh-var(--desk-top,0px))] lg:min-h-[600px]">
      <HostBar sessionId={model.sessionId} joinCode={model.joinCode} title={model.title}>
        <RoundMeter cfg={cfg} round={0} phase="lobby" className="shrink-0" />
        <MarketStatus phase="lobby" secs={null} className="ml-2 hidden sm:inline-flex" />
      </HostBar>
      {model.devData ? <DevDataBanner /> : null}

      <div className="grid gap-px bg-line lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_344px] xl:grid-cols-[minmax(0,1fr)_384px]">
        <aside aria-label="Start the game" className="pane-scroll flex flex-col bg-surface lg:order-last lg:min-h-0">
          <div className="sticky top-0 z-10 border-b-hair border-line bg-surface p-4">
            <Btn
              size="lg"
              onClick={() => run(actions.start)}
              disabled={busy || players.length === 0}
              className="w-full"
            >
              {busy ? (
                "Starting…"
              ) : (
                <>
                  Start the game <ArrowRight />
                </>
              )}
            </Btn>
            <p className="mt-2 text-center text-xs text-ink-subtle">
              {players.length === 0
                ? "Needs at least one player to start."
                : `${roundsLine(cfg)} · late joiners ${
                    cfg.allow_late_join ? "can still get in" : "are locked out once it starts"
                  }`}
            </p>
            {error ? (
              <Notice tone="error" className="mt-3">
                {error}
              </Notice>
            ) : null}
          </div>

          <div className="divide-y-hair divide-line lg:border-b-hair lg:border-line">
            <section className="pb-3">
              <PaneHead
                title="The market"
                count={`${equities.length} companies${index ? " and an index fund" : ""}`}
                info={
                  isSimulatedMarket(cfg)
                    ? "The names students trade under, in a simulated market."
                    : "The game names students trade under. The real companies are revealed when the game ends."
                }
              />
              <ul className="pane-scroll max-h-72 px-4 lg:max-h-[38vh]">
                {listed.map((i) => (
                  <li key={i.slot} className="flex min-h-[30px] items-center gap-3 text-[13px]">
                    <span className="w-12 shrink-0 font-semibold text-ink">{i.ticker}</span>
                    <span className="min-w-0 flex-1 truncate text-ink">{i.name}</span>
                    {i.kind === "index_fund" ? (
                      <Tag tone="info">Index fund</Tag>
                    ) : (
                      <span className="max-w-[8rem] shrink-0 truncate text-xs text-ink-subtle">{i.sector}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <SettingsDisclosure cfg={cfg} knobs={model.knobs} conditions={model.conditions} />
            {isSimulatedMarket(cfg) ? null : (
              <RealDates loadTruth={actions.loadTruth} instruments={model.instruments} />
            )}
            <div className="flex justify-end px-2 py-2">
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

        <main className="grid min-w-0 gap-px lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <h1 className="sr-only">Waiting to start</h1>
          <section
            aria-label="How to join"
            className="flex flex-col items-center justify-center bg-surface px-4 py-6 text-center lg:min-h-0 lg:overflow-y-auto"
          >
            <p className="text-sm text-ink-muted">Game code</p>
            <p className="num mt-1 text-5xl font-semibold tracking-[0.08em] text-ink sm:text-6xl xl:text-7xl">
              {model.joinCode}
            </p>
            {/* dark on white in both themes, or phones cannot read it */}
            <div className="my-5 rounded-xl border-hair border-line bg-white p-4">
              <QRCodeSVG value={link} size={240} fgColor={COLOR.ink} className="h-auto w-[180px] xl:w-[240px]" />
            </div>
            <p className="break-all text-base text-ink">
              Join at <span className="font-semibold">{joinDisplayUrl()}</span>
            </p>
            <Btn variant="outline" onClick={copyLink} className="mt-4 min-w-[9rem]">
              {copied ? (
                <>
                  <Check /> Copied
                </>
              ) : (
                "Copy link"
              )}
            </Btn>
          </section>

          <section aria-label="Players joined" className="flex min-h-0 flex-col bg-surface">
            <div className="flex items-baseline justify-between gap-3 px-4 pb-3 pt-4">
              <h2 className="text-sm text-ink">Players joined</h2>
              <span
                key={players.length}
                className="num animate-fade-in text-3xl font-semibold text-ink"
                aria-label={`${players.length} joined`}
              >
                {players.length}
              </span>
            </div>
            <div className="pane-scroll min-h-0 flex-1 border-t-hair border-line">
              {players.length === 0 ? (
                <Empty className="h-full min-h-[10rem]">Waiting for players: share the code or the QR.</Empty>
              ) : (
                <CondensedList
                  items={players}
                  keyOf={(p) => p.id}
                  as="ul"
                  options={LOBBY_CONDENSE}
                  moreNoun="players"
                  className="sm:grid sm:grid-cols-2"
                  gapClassName="text-[13px] font-semibold text-ink-muted hover:text-ink"
                  toggleClassName="m-2 text-[13px] font-semibold text-ink-muted hover:text-ink"
                  renderItem={(p) => (
                    <li className="flex min-h-[44px] min-w-0 animate-fade-in items-center justify-between gap-1 border-b-hair border-line pl-4 pr-2 text-sm font-medium text-ink">
                      <span className="min-w-0 truncate">{p.display_name}</span>
                      {actions.manage ? actions.manage(p) : null}
                    </li>
                  )}
                />
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
