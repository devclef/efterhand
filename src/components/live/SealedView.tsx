"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { BackupKeyCard } from "./BackupKeyCard";
import { OPENING_CHECK_MS } from "./constants";
import { LIVE_COPY, REAL_COPY } from "./copy";
import { formatLocalDateTime } from "./format";
import { goToLetterReady } from "./clock";
import styles from "./live.module.css";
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
 *  - one status line. Until the opening time it is the opening date and time;
 *    from then on it is the done line, with the opening date above it. No
 *    seconds are counted: a letter opens months from now;
 *  - once the opening time has passed, the letter link as TEXT
 *    (`${appOrigin}/l/${letterId}`) with a Copy control, "Go to your letter" (a
 *    next/link to the RELATIVE path `/l/${letterId}`, never built from
 *    APP_ORIGIN) and the keep-the-link note;
 *  - for a letter with a backup key, the backup-key reminder and the card offer;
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

export function SealedView({
  state,
  appOrigin,
  nowMs = Date.now,
  getBackupKeyText = () => null,
}: SealedViewProps) {
  const opensAtMs = Date.parse(state.opensAt);
  const [showBackupCard, setShowBackupCard] = useState(false);
  const nowRef = useRef(nowMs);
  nowRef.current = nowMs;

  // Whether the opening time has passed (Property 19). The first render (server
  // and first client render) reads the clock once, so it is deterministic for a
  // fixed `nowMs`.
  const [done, setDone] = useState(() =>
    goToLetterReady(opensAtMs, nowRef.current(), state.offsetMs),
  );

  useEffect(() => {
    const check = () => goToLetterReady(opensAtMs, nowRef.current(), state.offsetMs);
    setDone(check());
    if (check()) return;
    const id = setInterval(() => {
      if (!check()) return;
      setDone(true);
      clearInterval(id);
    }, OPENING_CHECK_MS);
    return () => clearInterval(id);
  }, [opensAtMs, state.offsetMs]);

  const linkText = `${appOrigin}/l/${state.letterId}`;
  const relativeHref = `/l/${state.letterId}`;
  const showKeyReminder = state.factors === "backup" || state.factors === "both";
  // The card is offered only for a letter with a Backup_Wrap, and only while
  // the printed key is still held. A passkey-only letter has no key to show.
  const backupKeyText = getBackupKeyText();
  const offerBackupCard = showKeyReminder && backupKeyText !== null && backupKeyText.length > 0;
  const opensText = LIVE_COPY.opensAt.replace("{time}", formatLocalDateTime(state.opensAt));

  function onCopyLink(): void {
    void navigator.clipboard?.writeText(linkText);
  }

  return (
    <div className={styles.panel} data-card="live-sealed" data-live-sealed={state.factors}>
      <div className={styles.noPrint}>
        <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>
          {REAL_COPY.stillSealed}
        </h1>

        {done ? <p className={styles.intro}>{opensText}</p> : null}
        {/* tools/qa/layout-check.mjs reads data-live-countdown: `ticking` until
            the opening time, `done` after it. */}
        <p className={styles.status} role="status" data-live-countdown={done ? "done" : "ticking"}>
          {done ? LIVE_COPY.countdownDone : opensText}
        </p>

        {done ? (
          <>
            <p className={styles.hint}>{LIVE_COPY.linkLabel}</p>
            <p className={styles.intro}>
              <span className={styles.linkText} data-live-link>
                {linkText}
              </span>
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} onClick={onCopyLink}>
                {LIVE_COPY.copyLink}
              </button>
            </div>

            <div className={styles.actions}>
              <Link href={relativeHref} className={styles.primary} data-live-goto>
                {LIVE_COPY.goToLetter}
              </Link>
            </div>

            <p className={styles.hint}>{LIVE_COPY.keepLink}</p>
          </>
        ) : null}
        {showKeyReminder ? <p className={styles.intro}>{LIVE_COPY.keyReminder}</p> : null}
      </div>

      <SealedKeepsakes
        letterId={state.letterId}
        appOrigin={appOrigin}
        opensAt={state.opensAt}
        envelopeHash={state.envelopeHash}
      />

      {offerBackupCard && backupKeyText !== null ? (
        showBackupCard ? (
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
              onClick={() => setShowBackupCard(true)}
              data-live-backup-offer
            >
              {LIVE_COPY.backupCardShow}
            </button>
          </div>
        )
      ) : null}
    </div>
  );
}
