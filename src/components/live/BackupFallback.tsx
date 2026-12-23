"use client";

import { useEffect, useRef, useState } from "react";

import { LIVE_COPY } from "./copy";
import styles from "./live.module.css";
import { clearClipboard, copyText } from "./seal-step/clipboard";
import { KeyCopyStatus, type KeyCopyResult } from "./seal-step/KeyCopyStatus";

/**
 * The backup-key screen for the Seal_Page (spec 06-lock-and-unlock,
 * design.md "Backup_Fallback"; R20.1–R20.6, R19.1). It is shown in the
 * `fallback_key` state, after the writer chooses the backup key on a cannot_lock
 * screen, or after the Seal_Step's Backup_Only_Start (spec 20, Part A).
 *
 * It shows:
 *
 *  - the key from formatBackupKey, in groups of four, with a Copy control;
 *  - a status line, empty until Copy is pressed, that says whether the key was
 *    copied. While the key may be on the clipboard, a button offers to clear it;
 *  - the fallbackWarning text, plainly worded;
 *  - an "I have saved this key" checkbox;
 *  - a seal control, disabled until the checkbox is ticked;
 *  - a Not now action that declines the fallback.
 *
 * The key arrives as text from the flow. It is never logged and never sent to
 * the server. Sealing uses the key bytes held in the flow's ref. This component
 * only renders the printed form. Copy uses the browser clipboard and nothing
 * else, and the clipboard is only written, never read. Copying or clearing says
 * nothing about whether the key was saved, so neither touches the checkbox.
 *
 * Every reader string comes from LIVE_COPY (R19.1).
 */

/** Where the fallback started: a cannot_lock screen or the Seal_Step's Backup_Only_Start. */
export type BackupFallbackOrigin = "cannot_lock" | "seal_step";

export interface BackupFallbackProps {
  /** The printed key from formatBackupKey: 27 characters in groups of four. */
  keyText: string;
  /** Seals with this key. Called only once the checkbox is ticked. */
  onSealPress: () => void;
  /** Declines the fallback. Seals nothing and sends nothing. */
  onDecline: () => void;
  /** Where the fallback started. `noPrfOther` shows only for `cannot_lock`. */
  origin: BackupFallbackOrigin;
  /** Takes focus on mount, once, so a screen reader announces the new step. */
  focusOnMount?: boolean;
}

/**
 * Splits the printed key into its groups of four, dropping the hyphens. The
 * final group may be shorter. Empty groups are removed.
 */
export function keyGroups(keyText: string): string[] {
  return keyText.split("-").filter((group) => group.length > 0);
}

export function BackupFallback({
  keyText,
  onSealPress,
  onDecline,
  origin,
  focusOnMount = false,
}: BackupFallbackProps) {
  const [saved, setSaved] = useState(false);
  const [copyResult, setCopyResult] = useState<KeyCopyResult>("idle");
  const [onClipboard, setOnClipboard] = useState(false);
  const copyRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!focusOnMount) return;
    const frame = requestAnimationFrame(() => headingRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [focusOnMount]);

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
    <div className={styles.panel} data-live-fallback="backup">
      <h1
        ref={headingRef}
        className={styles.heading}
        data-step-heading=""
        tabIndex={-1}
      >
        {LIVE_COPY.fallbackTitle}
      </h1>
      <p className={styles.intro}>{LIVE_COPY.fallbackIntro}</p>
      <p className={styles.intro} data-no-prf-press="">
        {LIVE_COPY.noPrfPress}
      </p>

      <div className={styles.keyBox} data-live-key>
        {keyGroups(keyText).map((group, index) => (
          <span key={index} className={styles.keyGroup}>
            {group}
          </span>
        ))}
      </div>
      <div className={styles.actions}>
        <button
          ref={copyRef}
          type="button"
          className={styles.secondary}
          onClick={() => void onCopy()}
          data-live-copy-key
        >
          {LIVE_COPY.copyKey}
        </button>
      </div>
      <KeyCopyStatus
        result={copyResult}
        onClipboard={onClipboard}
        onClear={() => void onClear()}
      />

      <div className={styles.warning}>
        <p>{LIVE_COPY.fallbackWarning}</p>
      </div>

      <label className={styles.warningLabel}>
        <input
          type="checkbox"
          className={styles.checkbox}
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
        />
        <span>{LIVE_COPY.savedLabel}</span>
      </label>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          disabled={!saved}
          onClick={onSealPress}
        >
          {LIVE_COPY.sealWithKey}
        </button>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onDecline}>
          {LIVE_COPY.notNow}
        </button>
      </div>
      {origin === "cannot_lock" ? (
        <p className={styles.intro} data-no-prf-other="">
          {LIVE_COPY.noPrfOther}
        </p>
      ) : null}
    </div>
  );
}
