"use client";

// This device cannot lock a letter with a passkey (spec 22, design.md "Nothing
// was sealed"). The words are still the ones of the old screen: the heading
// "Nothing was sealed" and its causes come with task 14. Nothing is sealed, so
// the wax is blank again.
//
// The hooks stay as they were, for tools/qa and the backup key walk:
// [data-live-failure="cannot_lock"] holds the "Seal with a backup key instead"
// button. SealPage gives the heading the focus.

import { LIVE_COPY, REAL_COPY } from "@/components/live/copy";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";

import styles from "./CannotLockScreen.module.css";
import type { Leaving } from "./use-leaving";

const WAX_SIZE = 136;

export interface CannotLockScreenProps {
  /** The colour picked on Seal. */
  wax: WaxColour;
  /** A passkey was made before the device said it cannot lock with it. */
  passkeyCreated: boolean;
  /** Starts the backup key. Without it the button is disabled. */
  onFallbackStart?: () => void;
  leaving: Leaving;
}

export function CannotLockScreen({ wax, passkeyCreated, onFallbackStart, leaving }: CannotLockScreenProps) {
  return (
    <Page screen="failed" layout="phone" header={<Header wordmark={leaving.wordmark} />}>
      <div className={styles.screen} data-live-failure="cannot_lock">
        <div className={styles.middle}>
          <Wax wax={wax} state="blank" size={WAX_SIZE} alt="" />
          <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>
            {LIVE_COPY.cannotLockTitle}
          </h1>
          <p className={styles.text}>{LIVE_COPY.cannotLockBody}</p>
          <p className={styles.text}>{LIVE_COPY.cannotLockNext1}</p>
          <p className={styles.text}>{LIVE_COPY.cannotLockNext2}</p>
          {passkeyCreated ? <p className={styles.text}>{REAL_COPY.passkeyDeleteNote}</p> : null}
        </div>
        <div className={styles.end}>
          <Button variant="filled" disabled={onFallbackStart === undefined} onClick={onFallbackStart}>
            {LIVE_COPY.fallbackButton}
          </Button>
        </div>
      </div>
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
