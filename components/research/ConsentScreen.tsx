"use client";

import { useState } from "react";
import { AppBar } from "@/components/markets/AppBar";
import { Btn, Notice, Pane } from "@/components/markets/ui";
import { CONSENT_IS_PLACEHOLDER, CONSENT_TEXT } from "@/lib/research/consent";

/**
 * The research consent screen (section-level): shown before play when the
 * session is in research mode and the student has not answered. Both answers
 * look the same and both lead straight into the game, so the screen never
 * nudges; the words are lib/research/consent.ts (placeholder until the IRB
 * text lands).
 */
export function ConsentScreen({
  onAnswer,
  changing = false,
  onCancel,
}: {
  onAnswer: (yes: boolean) => Promise<string | null>;
  /** reopened from the account screen to change an earlier answer */
  changing?: boolean;
  onCancel?: () => void;
}) {
  const [busy, setBusy] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(yes: boolean) {
    setBusy(yes);
    setError(null);
    const err = await onAnswer(yes);
    setBusy(null);
    if (err) setError(err);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar />
      <main className="flex flex-1 items-start justify-center px-4 py-6 sm:py-12 lg:items-center">
        <Pane className="w-full max-w-xl p-5 sm:p-8">
          <h1 className="text-xl text-ink sm:text-2xl">{CONSENT_TEXT.title}</h1>
          <div className="mt-4 space-y-3 text-base leading-7 text-ink">
            {CONSENT_TEXT.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <p className="text-sm text-ink-muted">{CONSENT_TEXT.contact}</p>
          </div>
          {CONSENT_IS_PLACEHOLDER ? (
            <p className="mt-4 text-[13px] text-ink-subtle">Draft wording, pending the study&apos;s approval.</p>
          ) : null}
          {error ? (
            <Notice tone="error" className="mt-4">
              {error}
            </Notice>
          ) : null}
          {/* Two equal choices: the same button, the same size, side by side.
              Neither may ever become the primary one. */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <Btn variant="outline" size="lg" disabled={busy != null} onClick={() => answer(true)}>
              {busy === true ? "Saving…" : CONSENT_TEXT.agree}
            </Btn>
            <Btn variant="outline" size="lg" disabled={busy != null} onClick={() => answer(false)}>
              {busy === false ? "Saving…" : CONSENT_TEXT.decline}
            </Btn>
          </div>
          {changing && onCancel ? (
            <div className="mt-2 flex justify-center">
              <Btn variant="ghost" disabled={busy != null} onClick={onCancel}>
                Keep my answer
              </Btn>
            </div>
          ) : null}
        </Pane>
      </main>
    </div>
  );
}
