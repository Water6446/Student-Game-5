"use client";

import { useMemo, useState } from "react";
import { periodNoun } from "@/lib/markets/clock";
import { returnText } from "@/lib/markets/format";
import { isSimulatedMarket } from "@/lib/markets/trading/config";
import { classLines, indexPath, periodChanges } from "@/lib/markets/trading/host";
import { revealCsv, revealFileName } from "@/lib/markets/trading/reveal";
import { Download } from "@/components/icons";
import { downloadFile } from "@/components/download-file";
import { RoundMeter } from "@/components/markets/RoundMeter";
import { ClassTurnover, RevealError, RevealSkeleton, useReveal } from "@/components/markets/RevealParts";
import { Btn, MarketStatus, Pane, PaneHead } from "@/components/markets/ui";
import { ResearchExport } from "@/components/research/ResearchExport";
import { ClassChart } from "./ClassChart";
import type { HostActions, HostModel } from "./model";
import { DevDataBanner, HostBar, HostStandings, RealDates } from "./parts";

const NO_MOVES = new Map<string, number>();

/**
 * The host's screen once the game is over: the class's turnover against return
 * with the Barber & Odean takeaway (names on hover), the account values
 * against the index fund, the final standings with the results CSV, the real
 * market (no longer a secret), and the research download.
 */
export function TradingHostFinished({ model, actions }: { model: HostModel; actions: HostActions }) {
  const { cfg } = model;
  const noun = periodNoun(cfg.period);
  const [active, setActive] = useState<string | null>(null);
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
  const { reveal, retry } = useReveal(actions.loadReveal);
  const played = model.periods.length;

  return (
    <div className="flex min-h-dvh flex-col">
      <HostBar sessionId={model.sessionId} joinCode={model.joinCode} title={model.title}>
        <RoundMeter cfg={cfg} round={model.round} phase="finished" className="shrink-0" />
        <MarketStatus phase="finished" secs={null} className="ml-2 hidden sm:inline-flex" />
      </HostBar>
      {model.devData ? <DevDataBanner /> : null}

      <main className="grid flex-1 content-start items-start gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-5 lg:p-5">
        <h1 className="sr-only">
          Game over: {played} {noun.toLowerCase()}
          {played === 1 ? "" : "s"} played
        </h1>

        <div className="grid min-w-0 gap-4 lg:gap-5">
          <Pane className="pb-5">
            <PaneHead title="Did trading more pay?" className="sm:px-5" />
            <div className="px-4 sm:px-5">
              {reveal === undefined ? (
                <RevealSkeleton rows={5} />
              ) : reveal === null ? (
                <RevealError onRetry={retry} what="The class summary" />
              ) : (
                <>
                  <p className="mb-3 text-[13px] text-ink-muted">
                    Each dot is a student; point at one for the name. Buying and holding the index fund returned{" "}
                    {returnText(reveal.index_return, 1)}.
                  </p>
                  <ClassTurnover reveal={reveal} showNames height={340} />
                </>
              )}
            </div>
          </Pane>

          <Pane className="h-[22rem]">
            <ClassChart
              lines={lines}
              index={index}
              period={cfg.period}
              startingCash={cfg.starting_wealth}
              active={active}
              onActive={setActive}
            />
          </Pane>
        </div>

        <div className="grid min-w-0 gap-4 lg:gap-5">
          <Pane className="overflow-hidden">
            <PaneHead
              title="Final standings"
              count={model.players.length || null}
              className="max-lg:py-2"
              action={
                reveal ? (
                  <Btn
                    variant="outline"
                    size="sm"
                    onClick={() => downloadFile(revealFileName(model.joinCode), revealCsv(reveal))}
                  >
                    <Download /> Results CSV
                  </Btn>
                ) : null
              }
            />
            <HostStandings
              compact
              standings={model.standings}
              players={model.players}
              moves={NO_MOVES}
              changes={changes}
              startingCash={cfg.starting_wealth}
              noun={noun}
              manage={actions.manage}
              active={active}
              onActive={setActive}
            />
          </Pane>

          {isSimulatedMarket(cfg) ? null : (
            <Pane className="overflow-hidden">
              <RealDates loadTruth={actions.loadTruth} instruments={model.instruments} finished />
            </Pane>
          )}

          <Pane className="pb-4">
            <PaneHead title="Research data" />
            <div className="px-4">
              <ResearchExport
                joinCode={model.joinCode}
                researchMode={cfg.research_mode}
                loadTables={actions.loadResearch}
                loadEvents={actions.loadResearchEvents}
              />
            </div>
          </Pane>
        </div>
      </main>
    </div>
  );
}
