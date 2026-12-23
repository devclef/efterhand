"use client";

import { useEffect, useRef, useState } from "react";
import { formatRemaining } from "@/components/live/format";
import { startRemainingTimer } from "@/components/live/remaining-timer";
import paper from "@/components/ui/paper.module.css";
import {
  browserTimeZone,
  formatLetterDate,
  letterZoneFor,
  type LetterZone,
} from "@/components/ui/letter-date";
import { REVEAL_COPY } from "./copy";
import styles from "./reveal.module.css";

/**
 * The still-sealed view (R7.2). Shown when the letter exists but has not opened
 * yet: `GET /api/letters/{id}` returned `sealed`, or the secret route returned
 * 403. It reveals nothing about the contents -- only the opening date and the
 * time remaining, in Revenant's voice (tone.md: "an envelope on a mantelpiece").
 *
 * The opening instant (`opensAt`) is a UTC `Z` string from the server. The
 * displayed date comes from the one letter-date module in the browser's own zone,
 * the zone the letter was sealed in.
 *
 * The time left is written in its two largest units, such as "3 months and
 * 4 days", in the same words as the Keep step of the Seal_Page. It is written
 * again at most once a minute, and each second only in the last minute.
 *
 * It is a DISPLAY-ONLY convenience driven by the browser clock. The client
 * clock never decides whether the letter may open (crypto.md: "The client clock
 * never decides"). When the browser clock reaches `opensAt`, the updates stop
 * and a "Try again" control takes the line's place; pressing it
 * dispatches `START`, which asks the server again. The server, holding the
 * time-lock secret, is the only authority on whether the letter opens.
 *
 * All strings come from copy.ts (R15.1). This component renders no sealed
 * payload field -- it has none.
 */

/**
 * The time-left line, for example "It opens in 3 months and 4 days." Pure, so
 * the wording is testable without a clock. Returns "" once the opening time has
 * passed, and for an opening time that is not a date.
 */
export function stillSealedRemainingText(opensAtMs: number, nowMs: number): string {
  const remaining = formatRemaining(nowMs, opensAtMs);
  return remaining === ""
    ? ""
    : REVEAL_COPY.sealedRemaining.replace("{remaining}", remaining);
}

/**
 * Runs the display-only countdown on the browser clock. Calls `onNow` with the
 * current time at once and at every update, and `onZero` once when the opening
 * time is reached. `onZero` is never called when the countdown starts at or
 * after the opening time. Returns a function that stops it.
 */
export function startCountdown(
  opensAtMs: number,
  onNow: (nowMs: number) => void,
  onZero: () => void,
): () => void {
  let zeroDue = opensAtMs > Date.now();
  return startRemainingTimer(
    () => opensAtMs - Date.now(),
    () => {
      const now = Date.now();
      onNow(now);
      if (zeroDue && now >= opensAtMs) {
        zeroDue = false;
        onZero();
      }
    },
  );
}

export type StillSealedProps = {
  /** The UTC `Z` instant the letter opens. */
  opensAt: string;
  /** Dispatches `START` to retry once the countdown reaches zero. */
  onRetry: () => void;
  /**
   * Called once when the countdown moves from above zero to zero while this
   * view is mounted. Not called when the view mounts already at zero. The
   * Letter_Page uses it for its single automatic re-check (R17.4).
   */
  onZero?: () => void;
};

export function StillSealed({
  opensAt,
  onRetry,
  onZero,
}: StillSealedProps) {
  const opensAtMs = new Date(opensAt).getTime();
  const onZeroRef = useRef(onZero);
  useEffect(() => {
    onZeroRef.current = onZero;
  }, [onZero]);

  // Display-only countdown. Seeded to `opensAt` so the first server-rendered
  // frame shows a stable value, then updated from the browser clock on the
  // client. The clock here only drives what the reader sees; it never gates
  // opening.
  const [nowMs, setNowMs] = useState(opensAtMs);

  useEffect(
    () => startCountdown(opensAtMs, setNowMs, () => onZeroRef.current?.()),
    [opensAtMs],
  );

  const atZero = nowMs >= opensAtMs;

  // The opening date reads in the browser's own zone, the zone it was sealed in.
  const zone: LetterZone = letterZoneFor("live", opensAt, browserTimeZone());
  const dateText = formatLetterDate(opensAt, zone);
  const bodyText = REVEAL_COPY.sealedBody.replace("{date}", dateText);
  const remainingText = stillSealedRemainingText(opensAtMs, nowMs);

  return (
    <section className={`${paper.paper} ${styles.sealed}`} data-paper="">
      <h1>{REVEAL_COPY.sealedTitle}</h1>
      <p>{bodyText}</p>
      {atZero ? (
        <button type="button" className={styles.button} onClick={onRetry}>
          {REVEAL_COPY.sealedRetry}
        </button>
      ) : (
        <p className={styles.remaining}>{remainingText}</p>
      )}
    </section>
  );
}
