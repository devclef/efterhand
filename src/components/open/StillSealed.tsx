"use client";

// Still sealed (spec 22, design.md "Screens > Still sealed", mockups/waiting.png).
//
// The letter's own wax, "Still sealed", the opening date, the time left and the
// calendar button. Nothing else about the letter: no name, no contents. The
// header's "Your letters" link is the same on every letter page.
//
// The time left is display only and runs on the browser clock. The client
// clock never decides whether a letter opens (crypto.md). When it reaches the
// opening time the screen asks the server again once (`onZero`), and then
// offers to ask again by hand (`onRetry`).

import { useEffect, useRef, useState } from "react";

import { LETTERS_HREF } from "@/components/letters/routes";
import { buildKeepsakeIcs, downloadTextFile, icsFileName } from "@/components/live/keepsake-files";
import { formatRemaining } from "@/components/live/format";
import { startRemainingTimer } from "@/components/live/remaining-timer";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { browserTimeZone, formatLetterDate, letterZoneFor } from "@/components/ui/letter-date";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";

import { OPEN_COPY } from "./copy";
import { useHeadingFocus } from "./heading-focus";
import styles from "./StillSealed.module.css";

const MINUTE_MS = 60_000;
const WAX_SIZE = 228;

/**
 * The time-left line, for example "In 5 months and 8 days". Two units at most
 * and never seconds: the last minute reads "In less than a minute". Returns ""
 * once the opening time has passed, and for an opening time that is not a date.
 */
export function timeLeftText(opensAtMs: number, nowMs: number): string {
  const written = formatRemaining(nowMs, opensAtMs);
  if (written === "") return "";
  const remaining = opensAtMs - nowMs < MINUTE_MS ? OPEN_COPY.underAMinute : written;
  return OPEN_COPY.timeLeft.replace("{remaining}", remaining);
}

/**
 * Keeps the time left up to date on the clock `readNow`. Calls `onNow` at once
 * and at every update, and `onZero` once when the opening time is reached.
 * `onZero` is never called when it starts at or after the opening time.
 * Returns a function that stops it.
 */
export function startTimeLeft(
  opensAtMs: number,
  readNow: () => number,
  onNow: (nowMs: number) => void,
  onZero: () => void,
): () => void {
  let zeroDue = opensAtMs > readNow();
  return startRemainingTimer(
    () => opensAtMs - readNow(),
    () => {
      const at = readNow();
      onNow(at);
      if (zeroDue && at >= opensAtMs) {
        zeroDue = false;
        onZero();
      }
    },
  );
}

/** Letters sealed before wax colours existed (formats 1 and 2) have none and show red. */
export function waxOf(wax: WaxColour | null | undefined): WaxColour {
  return wax ?? "red";
}

export interface StillSealedProps {
  letterId: string;
  /** The UTC `Z` instant the letter opens. */
  opensAt: string;
  /** The letter's wax colour, or null for formats 1 and 2. */
  wax: WaxColour | null;
  /** The envelope hash the letter's pattern is drawn from. */
  envelopeHash: string | null;
  /** APP_ORIGIN without a trailing slash, for the link in the calendar file. */
  appOrigin: string;
  /** Asks the server again. Offered by hand once the opening time is reached. */
  onRetry: () => void;
  /**
   * Called once when the time left moves from above zero to zero while this
   * screen is shown. Not called when it is shown at or after the opening time.
   */
  onZero?: () => void;
  /** The clock. Defaults to Date.now; a test fixes it. */
  nowMs?: () => number;
  /**
   * True when this screen replaces another one during the visit: the heading
   * then takes focus as it mounts (`heading-focus.ts`).
   */
  focusOnMount?: boolean;
}

export function StillSealed({
  letterId,
  opensAt,
  wax,
  envelopeHash,
  appOrigin,
  onRetry,
  onZero,
  nowMs = Date.now,
  focusOnMount = false,
}: StillSealedProps) {
  const heading = useHeadingFocus<HTMLHeadingElement>(focusOnMount);
  const opensAtMs = Date.parse(opensAt);
  const clock = useRef(nowMs);
  clock.current = nowMs;
  const zeroRef = useRef(onZero);
  zeroRef.current = onZero;

  const [now, setNow] = useState(() => clock.current());

  useEffect(
    () =>
      startTimeLeft(
        opensAtMs,
        () => clock.current(),
        setNow,
        () => zeroRef.current?.(),
      ),
    [opensAtMs],
  );

  const atZero = Number.isFinite(opensAtMs) && now >= opensAtMs;
  const zone = letterZoneFor("live", opensAt, browserTimeZone());
  const opensText = OPEN_COPY.opensOn.replace("{date}", formatLetterDate(opensAt, zone));

  function onAddToCalendar(): void {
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
      screen="waiting"
      layout="phone"
      fits
      header={
        <Header
          wordmark={{ label: OPEN_COPY.wordmark, href: "/" }}
          links={[{ label: OPEN_COPY.yourLetters, href: LETTERS_HREF }]}
          navLabel={OPEN_COPY.navLabel}
        />
      }
    >
      <div className={styles.body}>
        <div className={styles.wax}>
          <Wax
            hash={envelopeHash}
            wax={waxOf(wax)}
            state="sealed"
            size={WAX_SIZE}
            alt={OPEN_COPY.waxAlt}
          />
        </div>
        <h1 ref={heading} tabIndex={-1} className={styles.heading}>
          {OPEN_COPY.stillSealed}
        </h1>
        <p className={styles.date}>{opensText}</p>
        {atZero ? (
          <div className={styles.again}>
            <TextButton onClick={onRetry}>{OPEN_COPY.askAgain}</TextButton>
          </div>
        ) : (
          <p className={styles.left} role="status" suppressHydrationWarning>
            {timeLeftText(opensAtMs, now)}
          </p>
        )}
      </div>
      <div className={styles.actions}>
        <Button variant="filled" onClick={onAddToCalendar}>
          {OPEN_COPY.addToCalendar}
        </Button>
      </div>
    </Page>
  );
}
