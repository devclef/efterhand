"use client";

// Backup key only (spec 22, design.md "Backup key only"): the backup key screen
// in the new look, for the fallback_key state. It does what live/BackupFallback
// did, with the same words: copy and clear, the saved box that the seal button
// waits for, and Not now.
//
// The hooks stay as they were, for tools/qa and the backup key walk:
// [data-live-fallback="backup"] holds the one box (name="key-saved") and the
// one filled button, "Seal with this key", and [data-live-key] holds one span
// per group of the key. SealPage gives the heading the focus.
//
// The key arrives as text from the flow. It is never logged, stored or sent
// from here, and the clipboard is only written, never read. Copying or
// clearing says nothing about whether the key was saved, so neither ticks the box.

import { useRef, useState } from "react";

import { LIVE_COPY } from "@/components/live/copy";
import type { FallbackOrigin } from "@/components/live/seal-machine";
import { clearClipboard, copyText } from "@/components/live/seal-step/clipboard";
import { keyGroups } from "@/components/live/seal-step/key-groups";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { Tick } from "@/components/shell/Tick";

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

export interface BackupOnlyScreenProps {
  /** The printed key from formatBackupKey, in groups of four. */
  keyText: string;
  /** Seals with this key. Only once the box is ticked. */
  onSealPress: () => void;
  /** Goes back without the backup key. Seals and sends nothing. */
  onDecline: () => void;
  /** Where the backup key started. `noPrfOther` shows only after cannot_lock. */
  origin: FallbackOrigin;
  leaving: Leaving;
}

export function BackupOnlyScreen({ keyText, onSealPress, onDecline, origin, leaving }: BackupOnlyScreenProps) {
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
    <Page screen="backup-only" layout="phone" header={<Header wordmark={leaving.wordmark} />}>
      <div className={styles.screen} data-live-fallback="backup">
        <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>
          {LIVE_COPY.fallbackTitle}
        </h1>
        <p className={styles.text}>{LIVE_COPY.fallbackIntro}</p>
        <p className={styles.text} data-no-prf-press="">
          {LIVE_COPY.noPrfPress}
        </p>

        <div className={styles.key} data-live-key>
          {keyGroups(keyText).map((group, index) => (
            <span key={index} className={styles.group}>
              {group}
            </span>
          ))}
        </div>
        <div className={styles.copy}>
          <Button ref={copyRef} variant="outlined" onClick={() => void onCopy()} data-live-copy-key="">
            {LIVE_COPY.copyKey}
          </Button>
          <p className={styles.status} role="status" data-live-copy-key-status="">
            {RESULT_TEXT[copyResult]}
          </p>
          {onClipboard ? (
            <TextButton onClick={() => void onClear()} data-live-clear-key="">
              {LIVE_COPY.keyClear}
            </TextButton>
          ) : null}
        </div>

        <p className={styles.warning}>{LIVE_COPY.fallbackWarning}</p>
        <Tick
          name="key-saved"
          label={LIVE_COPY.savedLabel}
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
        />

        <div className={styles.end}>
          <Button variant="filled" disabled={!saved} onClick={onSealPress}>
            {LIVE_COPY.sealWithKey}
          </Button>
          <Button variant="outlined" onClick={onDecline}>
            {LIVE_COPY.notNow}
          </Button>
          {origin === "cannot_lock" ? (
            <p className={styles.text} data-no-prf-other="">
              {LIVE_COPY.noPrfOther}
            </p>
          ) : null}
        </div>
      </div>
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
