"use client";

// Backup key only (spec 22, design.md "Backup key only"): the backup key screen,
// for the fallback_key state. Copy, clear and print the key, tick the box, seal.
// "Back" returns to the failure the writer came from.
//
// The hooks are for tools/qa and the backup key walk:
// [data-live-fallback="backup"] holds the one box (name="key-saved") and the
// one filled button, "Seal with this key", and [data-live-key] holds one span
// per group of the key. SealPage gives the heading the focus.
//
// The key arrives as text from the flow. It is never logged, stored or sent
// from here, and the clipboard is only written, never read. Copying, clearing
// or printing says nothing about whether the key was saved, so none ticks the box.

import { Fragment, useRef, useState, type ReactNode } from "react";

import { LIVE_COPY } from "@/components/live/copy";
import { clearClipboard, copyText } from "@/components/live/seal-step/clipboard";
import { keyGroups } from "@/components/live/seal-step/key-groups";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { Tick } from "@/components/shell/Tick";

import { WRITE_COPY } from "./copy";
import styles from "./BackupOnlyScreen.module.css";
import type { Leaving } from "./use-leaving";

/** The result of the last Copy or Clear press, as in live/seal-step/KeyCopyStatus. */
type KeyCopyResult = "idle" | "copied" | "copyFailed" | "cleared" | "clearFailed";

const RESULT_TEXT: Record<KeyCopyResult, string> = {
  idle: "",
  copied: LIVE_COPY.keyCopied,
  copyFailed: LIVE_COPY.keyCopyFailed,
  cleared: LIVE_COPY.keyCleared,
  clearFailed: LIVE_COPY.keyClearFailed,
};

/** The key breaks here on screen, as it does on its card. */
const GROUPS_ON_FIRST_LINE = 3;

export interface BackupOnlyScreenProps {
  /** The printed key from formatBackupKey, in groups of four. */
  keyText: string;
  /** Seals with this key. Only once the box is ticked. */
  onSealPress: () => void;
  /** Back to the failure this came from. Seals and sends nothing. */
  onDecline: () => void;
  /** The key card, for paper only. SealPage gives it, as the cards are not part of this look. */
  printCard: ReactNode;
  leaving: Leaving;
}

export function BackupOnlyScreen({ keyText, onSealPress, onDecline, printCard, leaving }: BackupOnlyScreenProps) {
  const [saved, setSaved] = useState(false);
  const [copyResult, setCopyResult] = useState<KeyCopyResult>("idle");
  // A copy worked and no clear has worked since. Kept apart from the result, so
  // the clear button stays, with its focus, while the line is emptied.
  const [onClipboard, setOnClipboard] = useState(false);
  const copyRef = useRef<HTMLButtonElement>(null);

  async function onCopy(): Promise<void> {
    // Emptied first, so a second press with the same result is announced again.
    setCopyResult("idle");
    const copied = await copyText(navigator.clipboard, keyText);
    // After a failed copy, a key copied earlier may still be there.
    if (copied) setOnClipboard(true);
    setCopyResult(copied ? "copied" : "copyFailed");
  }

  async function onClear(): Promise<void> {
    setCopyResult("idle");
    const cleared = await clearClipboard(navigator.clipboard);
    if (cleared) {
      // The clear button is about to go, so focus moves while it is still here.
      copyRef.current?.focus();
      setOnClipboard(false);
    }
    setCopyResult(cleared ? "cleared" : "clearFailed");
  }

  return (
    <Page
      screen="backup-only"
      layout="phone"
      header={
        <Header wordmark={leaving.wordmark} action={{ label: WRITE_COPY.back, onClick: onDecline }} />
      }
    >
      <div className={styles.screen} data-live-fallback="backup">
        <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>
          {WRITE_COPY.backupKeyHeading}
        </h1>
        <p className={styles.text}>{WRITE_COPY.backupKeyText}</p>

        <div className={styles.panel}>
          <div className={styles.key} translate="no" data-live-key="">
            {keyGroups(keyText).map((group, index) => (
              <Fragment key={index}>
                {index === GROUPS_ON_FIRST_LINE ? <br /> : null}
                <span className={styles.group}>{group}</span>
              </Fragment>
            ))}
          </div>
          <Button ref={copyRef} variant="outlined" onClick={() => void onCopy()} data-live-copy-key="">
            {WRITE_COPY.copyTheKey}
          </Button>
          <Button variant="outlined" onClick={() => window.print()}>
            {WRITE_COPY.printKeyCard}
          </Button>
          <div className={styles.result}>
            <p className={styles.status} role="status" data-live-copy-key-status="">
              {RESULT_TEXT[copyResult]}
            </p>
            {onClipboard ? (
              <TextButton onClick={() => void onClear()} data-live-clear-key="">
                {LIVE_COPY.keyClear}
              </TextButton>
            ) : null}
          </div>
        </div>

        <Tick
          name="key-saved"
          label={WRITE_COPY.keySaved}
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
        />

        <div className={styles.end}>
          <Button variant="filled" disabled={!saved} onClick={onSealPress}>
            {WRITE_COPY.sealWithThisKey}
          </Button>
        </div>
      </div>
      <div className={styles.printOnly}>{printCard}</div>
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
