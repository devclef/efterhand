"use client";

// Nothing was sealed (spec 22, design.md "Nothing was sealed"): the one screen
// for every failure while sealing. The words and buttons of each cause are in
// failure-rules.ts. Nothing is sealed, so the wax is blank again.
//
// [data-live-failure] names the cause, for tools/qa and the backup key walk.
// SealPage gives the heading the focus.

import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";

import { WRITE_COPY } from "./copy";
import styles from "./FailedScreen.module.css";
import { failureView, type FailureAction, type FailureState } from "./failure-rules";
import type { Leaving } from "./use-leaving";

const WAX_SIZE = 184;

export interface FailedScreenProps {
  state: FailureState;
  /** The colour picked on Seal. */
  wax: WaxColour;
  /** Back to Seal, with everything kept. */
  onRetry: () => void;
  /** Opens Backup key only. */
  onBackupKey: () => void;
  /** Back to Seal, set to make a new passkey. */
  onNewPasskey: () => void;
  /** Back to Numbers. */
  onChangeNumbers: () => void;
  leaving: Leaving;
}

export function FailedScreen({
  state,
  wax,
  onRetry,
  onBackupKey,
  onNewPasskey,
  onChangeNumbers,
  leaving,
}: FailedScreenProps) {
  const { cause, text, note, main, other } = failureView(state);
  const press: Record<FailureAction, () => void> = {
    retry: onRetry,
    "backup-key": onBackupKey,
    "new-passkey": onNewPasskey,
    numbers: onChangeNumbers,
  };

  return (
    <Page screen="failed" layout="phone" fits header={<Header wordmark={leaving.wordmark} />}>
      <div className={styles.screen} data-live-failure={cause}>
        <div className={styles.middle}>
          <Wax wax={wax} state="blank" size={WAX_SIZE} alt="" />
          <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>
            {WRITE_COPY.failedHeading}
          </h1>
          <p className={styles.text}>{text}</p>
          {note ? <p className={styles.text}>{note}</p> : null}
        </div>
        <div className={styles.end}>
          <Button variant="filled" onClick={press[main.action]}>
            {main.label}
          </Button>
          {other ? <TextButton onClick={press[other.action]}>{other.label}</TextButton> : null}
        </div>
      </div>
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
