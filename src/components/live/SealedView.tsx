"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef, useState } from "react";

import { BackupKeyCard } from "./BackupKeyCard";
import { LIVE_COPY, REAL_COPY } from "./copy";
import { formatLocalDateTime, formatRemaining } from "./format";
import { goToLetterReady } from "./clock";
import styles from "./live.module.css";
import { startRemainingTimer } from "./remaining-timer";
import { INITIAL_KEEP_GATE, keepGateReducer, keepNeedsLeaveGuard } from "./seal-step/keep-gate";
import { KeepConfirm } from "./seal-step/KeepConfirm";
import { useLeaveGuard } from "./seal-step/leave-guard";
import { SealedKeepsakes } from "./SealedKeepsakes";
import type { SealState } from "./seal-machine";

/**
 * The sealed view, the Keep step of the Seal_Page (spec 06-lock-and-unlock,
 * design.md "Seal_Page"; spec 08, R24.10). It renders the `sealed` state of the
 * SealState union and nothing else.
 *
 * It shows:
 *
 *  - the still-sealed statement;
 *  - the opening date and time;
 *  - one status line. Until the opening time it is the time left in its two
 *    largest units, such as "Opens in 3 months and 4 days"; from then on it is
 *    the done line. It is written again at most once a minute, and each second
 *    only in the last minute, so a screen reader is not interrupted more often.
 *    An opening time that is not a date shows no time left and starts no timer;
 *  - at once, before and after the opening time, the letter link as TEXT
 *    (`${appOrigin}/l/${letterId}`) with a Copy control and the keep-the-link
 *    note. A second status line, empty until Copy is pressed, says whether the
 *    link was copied;
 *  - once the opening time has passed, "Go to your letter" (a next/link to the
 *    RELATIVE path `/l/${letterId}`, never built from APP_ORIGIN). It is
 *    withheld while a held backup key is not confirmed as kept, because a
 *    next/link leaves the page without a browser prompt and drops the key;
 *  - for a letter with a backup key, the backup-key reminder and the card offer;
 *  - while that key is held, the finish gate (KeepConfirm). Until the writer
 *    confirms the key was kept, the browser asks before the page is left;
 *  - the keepsakes (SealedKeepsakes): the printable letter card and the
 *    calendar download. Their controls are outside the `.noPrint` group, so a
 *    print shows the card and nothing else.
 *
 * It renders NO letter text and NO figure (R15.13).
 *
 * Every reader string comes from the copy file (R19.1); there are no literals
 * here. The clock is injected via `nowMs` so a test is deterministic; it
 * defaults to Date.now.
 */

export type SealedState = Extract<SealState, { tag: "sealed" }>;

export interface SealedViewProps {
  /** The sealed state, carrying the letter id, opening time, offset and factors. */
  state: SealedState;
  /** The app origin (APP_ORIGIN) without a trailing slash, from SealPage. */
  appOrigin: string;
  /** The clock the opening time is checked against. Defaults to Date.now; a test fixes it. */
  nowMs?: () => number;
  /**
   * Reads the printed backup key from the seal flow. It is called during render,
   * so the key is never passed as state. Returns null for a passkey-only letter,
   * or when the key is no longer held.
   */
  getBackupKeyText?: () => string | null;
}

/**
 * Copies `text` and says whether it worked. False when the browser has no
 * clipboard (as on a page without HTTPS), refuses the write, or throws.
 */
export async function copyText(
  clipboard: Pick<Clipboard, "writeText"> | undefined,
  text: string,
): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function SealedView({
  state,
  appOrigin,
  nowMs = Date.now,
  getBackupKeyText = () => null,
}: SealedViewProps) {
  const opensAtMs = Date.parse(state.opensAt);
  const [gate, sendGate] = useReducer(keepGateReducer, INITIAL_KEEP_GATE);
  const nowRef = useRef(nowMs);
  nowRef.current = nowMs;

  // The last clock reading. The first render reads it once, so it is
  // deterministic for a fixed `nowMs`. The done line (Property 19) and the time
  // left both come from this one reading, so they always agree.
  const [clockMs, setClockMs] = useState(() => nowRef.current());
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(
    () =>
      startRemainingTimer(
        () => opensAtMs - (nowRef.current() + state.offsetMs),
        () => setClockMs(nowRef.current()),
      ),
    [opensAtMs, state.offsetMs],
  );

  const done = goToLetterReady(opensAtMs, clockMs, state.offsetMs);
  const remaining = formatRemaining(clockMs + state.offsetMs, opensAtMs);
  const remainingText =
    remaining === "" ? "" : LIVE_COPY.opensIn.replace("{remaining}", remaining);

  const linkText = `${appOrigin}/l/${state.letterId}`;
  const relativeHref = `/l/${state.letterId}`;
  const keyFactors = state.factors === "passkey" ? null : state.factors;
  // The card is offered only for a letter with a Backup_Wrap, and only while
  // the printed key is still held. A passkey-only letter has no key to show.
  const backupKeyText = getBackupKeyText();
  const offerBackupCard =
    keyFactors !== null && backupKeyText !== null && backupKeyText.length > 0;
  const keyNotConfirmed = offerBackupCard && keepNeedsLeaveGuard(gate);
  useLeaveGuard(keyNotConfirmed);
  const opensText = LIVE_COPY.opensAt.replace("{time}", formatLocalDateTime(state.opensAt));

  async function onCopyLink(): Promise<void> {
    // Emptied first, so a second press with the same result is announced again.
    setCopyStatus("");
    const copied = await copyText(navigator.clipboard, linkText);
    setCopyStatus(copied ? LIVE_COPY.linkCopied : LIVE_COPY.linkCopyFailed);
  }

  return (
    <div className={styles.panel} data-card="live-sealed" data-live-sealed={state.factors}>
      <div className={styles.noPrint}>
        <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>
          {REAL_COPY.stillSealed}
        </h1>

        <p className={styles.intro}>{opensText}</p>
        {/* tools/qa/layout-check.mjs reads data-live-countdown: `ticking` until
            the opening time, `done` after it. */}
        <p className={styles.status} role="status" data-live-countdown={done ? "done" : "ticking"}>
          {done ? LIVE_COPY.countdownDone : remainingText}
        </p>

        <p className={styles.hint}>{LIVE_COPY.linkLabel}</p>
        <p className={styles.intro}>
          <span className={styles.linkText} data-live-link>
            {linkText}
          </span>
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => void onCopyLink()}>
            {LIVE_COPY.copyLink}
          </button>
        </div>
        <p className={styles.status} role="status" data-live-copy-status>
          {copyStatus}
        </p>

        {done && !keyNotConfirmed ? (
          <div className={styles.actions}>
            <Link href={relativeHref} className={styles.primary} data-live-goto>
              {LIVE_COPY.goToLetter}
            </Link>
          </div>
        ) : null}

        <p className={styles.hint}>{LIVE_COPY.keepLink}</p>
        {keyFactors !== null ? <p className={styles.intro}>{LIVE_COPY.keyReminder}</p> : null}
      </div>

      <SealedKeepsakes
        letterId={state.letterId}
        appOrigin={appOrigin}
        opensAt={state.opensAt}
        envelopeHash={state.envelopeHash}
      />

      {offerBackupCard ? (
        <>
          {gate.cardOpened ? (
            <div className={styles.backupCard}>
              <BackupKeyCard
                letterId={state.letterId}
                appOrigin={appOrigin}
                keyText={backupKeyText}
              />
            </div>
          ) : (
            <div className={`${styles.backupOffer} ${styles.noPrint}`}>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => sendGate({ type: "CARD_OPENED" })}
                data-live-backup-offer
              >
                {LIVE_COPY.backupCardShow}
              </button>
            </div>
          )}
          <div className={styles.noPrint}>
            <KeepConfirm
              gate={gate}
              factors={keyFactors}
              onConfirmChange={(confirmed) => sendGate({ type: "CONFIRM_CHANGED", confirmed })}
              onFinish={() => sendGate({ type: "FINISHED" })}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
