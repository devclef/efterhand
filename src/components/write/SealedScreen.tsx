"use client";

// After the seal (spec 22, design.md "Sealed"): the date for the calendar, the
// backup key and the letter card. Nothing here changes the letter.
//
// Hooks for tools/qa: [data-card="live-sealed"] is the content that SF1 and
// WH1 measure, and UQ1 counts two [data-wax-seal] marks for one wax.
//
// The backup key arrives as text from the flow. It is on the page only once
// its card is opened, and it is never logged, stored or sent from here.

import { useEffect, useReducer, useRef, useState } from "react";

import { BackupKeyCard } from "@/components/live/BackupKeyCard";
import { LIVE_COPY } from "@/components/live/copy";
import { buildKeepsakeIcs, downloadTextFile, icsFileName } from "@/components/live/keepsake-files";
import { LetterCard } from "@/components/live/LetterCard";
import type { SealState } from "@/components/live/seal-machine";
import {
  INITIAL_KEEP_GATE,
  keepGateReducer,
  keepNeedsLeaveGuard,
} from "@/components/live/seal-step/keep-gate";
import { useLeaveGuard } from "@/components/live/seal-step/leave-guard";
import { LETTERS_HREF, LETTERS_PAGE_BUILT } from "@/components/letters/routes";
import { Button } from "@/components/shell/Button";
import { Header, type HeaderWordmark } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { Tick } from "@/components/shell/Tick";
import { formatLongDate } from "@/components/ui/letter-date";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";

import { WRITE_COPY } from "./copy";
import { HOME, pressWordmark } from "./leaving";
import styles from "./SealedScreen.module.css";
import type { Leaving } from "./use-leaving";

/** Width of the picture. The wax itself fills about 85% of it. */
const WAX_SIZE = 212;

export interface SealedScreenProps {
  state: Extract<SealState, { tag: "sealed" }>;
  /** The name the letter was sealed with. It is on no card and in no file. */
  name: string;
  /** The colour the letter was sealed with. */
  wax: WaxColour;
  /** The zone the letter was sealed in, so the date is the one Seal showed. */
  timeZone: string;
  /** APP_ORIGIN without a trailing slash. */
  appOrigin: string;
  /** The printed key from formatBackupKey, or null when none is held. */
  backupKeyText: string | null;
  leaving: Pick<Leaving, "wordmark" | "goTo">;
  /** Whether `/letters` exists. Only tests pass it. */
  lettersPage?: boolean;
}

/** Home by a full page load, so the browser asks while the key is not saved. */
const loadHome: HeaderWordmark["onClick"] = (event) =>
  pressWordmark(event, () => window.location.assign(HOME));

export function SealedScreen({
  state,
  name,
  wax,
  timeZone,
  appOrigin,
  backupKeyText,
  leaving,
  lettersPage = LETTERS_PAGE_BUILT,
}: SealedScreenProps) {
  const { letterId, opensAt, envelopeHash } = state;
  const [gate, sendGate] = useReducer(keepGateReducer, INITIAL_KEEP_GATE);
  const [letterCardOpened, setLetterCardOpened] = useState(false);
  const keyCard = useRef<HTMLDivElement>(null);
  const letterCard = useRef<HTMLDivElement>(null);

  const heldKey = state.factors === "passkey" ? null : backupKeyText || null;
  const keyAtRisk = heldKey !== null && keepNeedsLeaveGuard(gate);
  useLeaveGuard(keyAtRisk);
  const wordmark = keyAtRisk ? { ...leaving.wordmark, onClick: loadHome } : leaving.wordmark;

  const doneHref = lettersPage ? LETTERS_HREF : HOME;

  // A card takes the place of its button, so it takes the focus too.
  useEffect(() => {
    if (gate.cardOpened) keyCard.current?.focus();
  }, [gate.cardOpened]);
  useEffect(() => {
    if (letterCardOpened) letterCard.current?.focus();
  }, [letterCardOpened]);

  function saveCalendarFile() {
    const text = buildKeepsakeIcs({
      letterId,
      appOrigin,
      opensAt,
      dtstamp: new Date().toISOString(),
    });
    downloadTextFile(text, icsFileName(letterId), "text/calendar;charset=utf-8");
  }

  return (
    <Page
      screen="sealed"
      layout="phone"
      header={
        <div className={styles.screenOnly}>
          <Header wordmark={wordmark} />
        </div>
      }
    >
      <div className={styles.screen} data-card="live-sealed">
        <div className={`${styles.top} ${styles.screenOnly}`} data-wax-seal="">
          <div className={styles.wax} data-wax-seal="">
            <Wax hash={envelopeHash} wax={wax} state="sealed" size={WAX_SIZE} alt="" />
          </div>
          <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>
            {WRITE_COPY.sealedUntil}{" "}
            {/* A break, not a block: S22-N5 reads two tight blocks as overlapping. */}
            <br />
            {formatLongDate(new Date(opensAt), timeZone)}
          </h1>
          {/* A function, so a "$&" in the name stays as it was typed. */}
          <p className={styles.text}>{WRITE_COPY.noLongerChanged.replace("{name}", () => name)}</p>
        </div>

        <div className={styles.actions}>
          <div className={`${styles.action} ${styles.screenOnly}`}>
            <Button variant="filled" onClick={saveCalendarFile}>
              {WRITE_COPY.addToCalendar}
            </Button>
          </div>
          {heldKey === null ? null : gate.cardOpened ? (
            <div
              ref={keyCard}
              className={styles.card}
              role="group"
              aria-label={LIVE_COPY.backupCardTitle}
              tabIndex={-1}
            >
              <BackupKeyCard
                letterId={letterId}
                appOrigin={appOrigin}
                keyText={heldKey}
                opensAt={opensAt}
              />
            </div>
          ) : (
            <div className={`${styles.action} ${styles.screenOnly}`}>
              <Button variant="outlined" onClick={() => sendGate({ type: "CARD_OPENED" })}>
                {WRITE_COPY.saveBackupKey}
              </Button>
            </div>
          )}
          {letterCardOpened ? (
            <div
              ref={letterCard}
              className={styles.card}
              role="group"
              aria-label={LIVE_COPY.letterCardTitle}
              tabIndex={-1}
            >
              <LetterCard
                letterId={letterId}
                appOrigin={appOrigin}
                opensAt={opensAt}
                envelopeHash={envelopeHash}
                wax={wax}
              />
            </div>
          ) : (
            <div className={`${styles.action} ${styles.screenOnly}`}>
              <Button variant="outlined" onClick={() => setLetterCardOpened(true)}>
                {WRITE_COPY.saveLetterCard}
              </Button>
            </div>
          )}
        </div>

        <div className={`${styles.end} ${styles.screenOnly}`}>
          {state.onShelf ? null : <p className={styles.important}>{WRITE_COPY.notOnShelf}</p>}
          <p className={styles.text}>{WRITE_COPY.onlyReminder}</p>
          {heldKey === null ? null : gate.cardOpened ? (
            <Tick
              name="key-saved"
              label={LIVE_COPY.savedLabel}
              checked={gate.confirmed}
              onChange={(event) =>
                sendGate({ type: "CONFIRM_CHANGED", confirmed: event.target.checked })
              }
            />
          ) : (
            <p className={styles.important}>{LIVE_COPY.keepOpenFirst}</p>
          )}
          {keyAtRisk ? null : (
            <TextButton
              href={doneHref}
              onClick={(event) => pressWordmark(event, () => leaving.goTo(doneHref))}
            >
              {WRITE_COPY.done}
            </TextButton>
          )}
        </div>
      </div>
    </Page>
  );
}
