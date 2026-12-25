"use client";

// The letter page between screens (spec 22 look): while it asks the server,
// while the code of Unlock or Remember loads, and when that load fails. The same
// header as the other letter screens, one heading and one plain line. A failed
// load also offers "Try again".
//
// It renders on the server, so the first HTML of /l/[id] already says what is
// happening. It shows nothing about the letter.

import { LETTERS_HREF } from "@/components/letters/routes";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";

import { OPEN_COPY } from "./copy";
import { useHeadingFocus } from "./heading-focus";
import styles from "./OpeningStatus.module.css";

export interface OpeningStatusProps {
  /** `waiting` before the letter's state is known, `unlock` for the key step. */
  screen: "waiting" | "unlock";
  heading: string;
  line: string;
  /** Shown as the one button, for a load that failed. */
  onRetry?: () => void;
  /**
   * True when a failed load replaces another screen during the visit: the
   * heading then takes focus as it mounts (`heading-focus.ts`).
   */
  focusOnMount?: boolean;
}

export function OpeningStatus({
  screen,
  heading,
  line,
  onRetry,
  focusOnMount = false,
}: OpeningStatusProps) {
  const headingRef = useHeadingFocus<HTMLHeadingElement>(focusOnMount);
  return (
    <Page
      screen={screen}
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
        <h1 ref={headingRef} tabIndex={-1} className={styles.heading}>
          {heading}
        </h1>
        <p className={styles.line} role={onRetry ? "alert" : "status"}>
          {line}
        </p>
      </div>
      {onRetry ? (
        <div className={styles.actions}>
          <Button variant="filled" onClick={onRetry}>
            {OPEN_COPY.loadAgain}
          </Button>
        </div>
      ) : null}
    </Page>
  );
}
