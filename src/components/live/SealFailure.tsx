"use client";

import { CATALOGUE } from "@/lib/figures/catalogue";

import { LIVE_COPY, REAL_COPY } from "./copy";
import styles from "./live.module.css";
import { RECALL_SUBJECTS } from "./recall-subjects";
import type { SealState } from "./seal-machine";

/**
 * The failure screens for the Seal_Page (spec 06-lock-and-unlock,
 * design.md "Seal_Page"; R15.6–R15.8, R19.1). One component renders the three
 * terminal failure tags of the SealState union:
 *
 * - `cannot_lock`: this device cannot lock with a passkey.
 * - `cancelled`: the prompt was closed or timed out.
 * - `failed`: one body per SealFailureKind.
 *
 * No screen states or implies the letter was sealed (R15.6–R15.8): none of
 * them carries the sealed title, the opening date or the go-to-letter copy. Every
 * reader string comes from the copy file (R19.1); there are no literals here.
 *
 * `onRetry` moves the flow back to the write step (the RETRY event). The
 * `onFallbackStart` starts the backup-key fallback from cannot_lock. Without
 * it the fallback control is rendered disabled.
 */

/**
 * Name the series behind a missing_then failure. The recall subject is
 * preferred (it reads as a phrase, e.g. "a gallon of regular gasoline"); if the
 * metric has none, the catalogue display name is used, and if the id is in
 * neither the id itself is shown. The number itself is never invented or
 * estimated — only the series is named (data-integrity.md).
 */
export function seriesName(metricId: string): string {
  const subject = RECALL_SUBJECTS[metricId];
  if (subject !== undefined) return subject;

  const entry = CATALOGUE.find((series) => series.metric.id === metricId);
  if (entry !== undefined) return entry.metric.display_name;

  return metricId;
}

export interface SealFailureProps {
  /** A terminal failure state: cannot_lock, cancelled or failed. */
  state: Extract<SealState, { tag: "cannot_lock" | "cancelled" | "failed" }>;
  /** Called by the "Try again" button; the parent dispatches RETRY. */
  onRetry: () => void;
  /**
   * Starts the backup-key fallback (cannot_lock only). Without it the control
   * is rendered disabled.
   */
  onFallbackStart?: () => void;
}

function failedBody(state: Extract<SealState, { tag: "failed" }>): string {
  switch (state.kind) {
    case "clock":
      return REAL_COPY.clockBody;
    case "busy":
      return REAL_COPY.busyBody;
    case "missing_then":
      return LIVE_COPY.missingThenBody.replace(
        "{name}",
        seriesName(state.metricId ?? ""),
      );
    case "network":
      return LIVE_COPY.failedBody;
    case "server":
      return LIVE_COPY.failedServerBody;
    case "too_early":
      return REAL_COPY.tooEarly;
    case "invalid_date":
      return REAL_COPY.invalidDate;
  }
}

export function SealFailure({
  state,
  onRetry,
  onFallbackStart,
}: SealFailureProps) {
  if (state.tag === "cannot_lock") {
    return (
      <div className={styles.panel} data-live-failure="cannot_lock">
        <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>{LIVE_COPY.cannotLockTitle}</h1>
        <p className={styles.intro}>{LIVE_COPY.cannotLockBody}</p>
        <p className={styles.intro}>{LIVE_COPY.cannotLockNext1}</p>
        <p className={styles.intro}>{LIVE_COPY.cannotLockNext2}</p>
        {state.passkeyCreated ? (
          <p className={styles.intro}>{REAL_COPY.passkeyDeleteNote}</p>
        ) : null}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            disabled={onFallbackStart === undefined}
            onClick={onFallbackStart}
          >
            {LIVE_COPY.fallbackButton}
          </button>
        </div>
      </div>
    );
  }

  if (state.tag === "cancelled") {
    return (
      <div className={styles.panel} data-live-failure="cancelled">
        <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>{LIVE_COPY.cancelledTitle}</h1>
        <p className={styles.intro}>{LIVE_COPY.cancelledBody}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={onRetry}>
            {LIVE_COPY.tryAgain}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.panel} data-live-failure={`failed-${state.kind}`}>
      <p className={styles.intro}>{failedBody(state)}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={onRetry}>
          {LIVE_COPY.tryAgain}
        </button>
      </div>
    </div>
  );
}
