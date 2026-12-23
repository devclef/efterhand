"use client";

import { useEffect, useId, useRef } from "react";

import { LIVE_COPY } from "../copy";
import styles from "../live.module.css";
import type { KeepGateState } from "./keep-gate";

/**
 * The finish control of the Keep step, shown only while a backup key is held.
 * It holds no state and never receives the key. SealedView owns the gate.
 */
export interface KeepConfirmProps {
  gate: KeepGateState;
  /** `backup`: the key is the only way in. `both`: it stands in for the passkey. */
  factors: "backup" | "both";
  onConfirmChange: (confirmed: boolean) => void;
  onFinish: () => void;
}

export function KeepConfirm({ gate, factors, onConfirmChange, onFinish }: KeepConfirmProps) {
  const openFirstId = useId();
  const finishedRef = useRef<HTMLParagraphElement>(null);
  const onlyKey = factors === "backup";

  // The pressed button is gone after Finish, so focus moves to the line that
  // replaced it.
  useEffect(() => {
    if (gate.finished) finishedRef.current?.focus();
  }, [gate.finished]);

  return (
    <>
      <div className={styles.warning}>
        <p>{onlyKey ? LIVE_COPY.keepWarningOnlyKey : LIVE_COPY.keepWarningBoth}</p>
      </div>
      {gate.finished ? (
        <p ref={finishedRef} className={styles.intro} tabIndex={-1} data-live-keep-finished>
          {LIVE_COPY.keepFinished}
        </p>
      ) : (
        <>
          {gate.cardOpened ? (
            <label className={styles.warningLabel}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={gate.confirmed}
                onChange={(event) => onConfirmChange(event.target.checked)}
                data-live-keep-confirm
              />
              <span>{onlyKey ? LIVE_COPY.keepConfirmOnlyKey : LIVE_COPY.keepConfirmBoth}</span>
            </label>
          ) : (
            <p id={openFirstId} className={styles.intro}>
              {LIVE_COPY.keepOpenFirst}
            </p>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              disabled={!gate.confirmed}
              aria-describedby={gate.cardOpened ? undefined : openFirstId}
              onClick={onFinish}
              data-live-keep-finish
            >
              {LIVE_COPY.keepFinish}
            </button>
          </div>
        </>
      )}
    </>
  );
}
