// What "Nothing was sealed" says and offers for each cause (spec 22, design.md
// "Nothing was sealed"). Pure module: no React.

import { RECALL_SUBJECTS } from "@/components/live/recall-subjects";
import type { SealState } from "@/components/live/seal-machine";
import { CATALOGUE } from "@/lib/figures/catalogue";

import { WRITE_COPY } from "./copy";

/** The seal states that show "Nothing was sealed". */
export type FailureState = Extract<SealState, { tag: "cannot_lock" | "cancelled" | "failed" }>;

export function isFailure(state: SealState): state is FailureState {
  return state.tag === "cannot_lock" || state.tag === "cancelled" || state.tag === "failed";
}

/** What a button does. `retry` goes back to Seal. No action opens a prompt. */
export type FailureAction = "retry" | "backup-key" | "new-passkey" | "numbers";

export interface FailureButton {
  label: string;
  action: FailureAction;
}

export interface FailureView {
  /** The value of `data-live-failure`, which tools/qa reads. */
  cause: string;
  text: string;
  /** A second paragraph, about a passkey the device may have kept. */
  note?: string;
  /** The filled button. */
  main: FailureButton;
  /** The text button. */
  other?: FailureButton;
}

const TRY_AGAIN: FailureButton = { label: WRITE_COPY.tryAgain, action: "retry" };
/** The date is picked on Seal, so this goes there too. */
const ANOTHER_DATE: FailureButton = { label: WRITE_COPY.anotherDate, action: "retry" };

/**
 * The name of the series behind a missing figure: its recall subject, which
 * reads as a phrase, else its name in the catalogue, else its id. Only the
 * series is named. No value is shown or made up (data-integrity.md).
 */
export function seriesName(metricId: string): string {
  return (
    RECALL_SUBJECTS[metricId] ??
    CATALOGUE.find(({ metric }) => metric.id === metricId)?.metric.display_name ??
    metricId
  );
}

export function failureView(state: FailureState): FailureView {
  switch (state.tag) {
    case "cannot_lock":
      return {
        cause: "cannot_lock",
        text: WRITE_COPY.failedCannotLock,
        ...(state.passkeyCreated ? { note: WRITE_COPY.failedPasskeyNote } : {}),
        main: { label: WRITE_COPY.sealWithBackupKey, action: "backup-key" },
        other: TRY_AGAIN,
      };
    case "cancelled":
      return state.askedForExisting
        ? {
            cause: "cancelled",
            text: WRITE_COPY.failedNoPasskey,
            main: { label: WRITE_COPY.makeNewPasskey, action: "new-passkey" },
            other: TRY_AGAIN,
          }
        : {
            cause: "cancelled",
            text: WRITE_COPY.failedCancelled,
            main: TRY_AGAIN,
            other: { label: WRITE_COPY.sealWithBackupKeyInstead, action: "backup-key" },
          };
    case "failed":
      return { cause: `failed-${state.kind}`, ...failed(state) };
  }
}

function failed(
  state: Extract<FailureState, { tag: "failed" }>,
): Pick<FailureView, "text" | "main"> {
  switch (state.kind) {
    case "network":
    case "server":
      return { text: WRITE_COPY.failedNetwork, main: TRY_AGAIN };
    case "busy":
      return { text: WRITE_COPY.failedBusy, main: TRY_AGAIN };
    case "clock":
      return { text: WRITE_COPY.failedClock, main: TRY_AGAIN };
    case "too_early":
      return { text: WRITE_COPY.failedTooEarly, main: ANOTHER_DATE };
    // Not in the table of design.md: the date, or the request with it, was refused.
    case "invalid_date":
      return { text: WRITE_COPY.failedInvalidDate, main: ANOTHER_DATE };
    case "missing_then":
      return {
        text: WRITE_COPY.failedMissingFigure.replace("{name}", () => seriesName(state.metricId ?? "")),
        main: { label: WRITE_COPY.changeNumbers, action: "numbers" },
      };
  }
}
