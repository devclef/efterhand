"use client";

import Link from "next/link";
import paper from "@/components/ui/paper.module.css";
import { UI_COPY } from "@/components/ui/copy";
import { REVEAL_COPY } from "./copy";
import { LIVE_COPY } from "@/components/live/copy";
import styles from "./reveal.module.css";

/**
 * The error view for every Opening_Flow failure state (design.md Error
 * Handling). It renders distinct copy per `kind`, which says what happened and
 * what the reader can do next. It renders NO sealed payload field: a
 * failed open carries no contents, and even a `tampered`/`verificationFailed`
 * open must show nothing from the letter (data-integrity.md: "Nothing from it
 * is shown").
 *
 * The kinds map one to one onto a copy string:
 *   letterNotFound     -> the link matches no letter (404).
 *   unreachable        -> network, 5xx or malformed response.
 *   verificationFailed -> the sealed hash did not match.
 *   wrongKey           -> the key did not open the letter.
 *   tampered           -> the decrypted contents did not match their seal.
 *   unsupportedFormat  -> a `format_version` this build can't read.
 *   invalidPayload     -> the envelope or the decrypted contents are malformed.
 *   invalidInput       -> something the opening needs is missing or incomplete.
 *
 * Retry vs back:
 *   - `unreachable` is transient, so it offers "Try again" (dispatches `START`,
 *     which the reducer accepts in the `unreachable` state) alongside the links.
 *   - every other kind is terminal in the reducer, so a retry button would do
 *     nothing. The copy names the next step instead (most often a page reload),
 *     and only the links to the home page and /seal are shown.
 *
 * Every string comes from copy.ts here or the live and ui copy; no inline
 * literal lives in this component (R15.1).
 */

/** The error kinds this view can render, one per copy string. */
export type FlowErrorKind =
  | "letterNotFound"
  | "unreachable"
  | "verificationFailed"
  | "wrongKey"
  | "tampered"
  | "unsupportedFormat"
  | "invalidPayload"
  | "invalidInput";

/** The message shown for each kind. */
const MESSAGE: Record<FlowErrorKind, string> = {
  letterNotFound: LIVE_COPY.letterNotFound,
  unreachable: REVEAL_COPY.unreachable,
  verificationFailed: REVEAL_COPY.verificationFailed,
  wrongKey: REVEAL_COPY.wrongKey,
  tampered: REVEAL_COPY.tampered,
  unsupportedFormat: REVEAL_COPY.unsupportedFormat,
  invalidPayload: REVEAL_COPY.invalidPayload,
  invalidInput: REVEAL_COPY.invalidInput,
};

export type FlowErrorProps = {
  /** Which failure to render. */
  kind: FlowErrorKind;
  /**
   * Dispatches `START` to retry. Only read for the `unreachable` kind; the
   * retry control is not rendered for terminal kinds.
   */
  onRetry: () => void;
};

export function FlowError({ kind, onRetry }: FlowErrorProps) {
  const canRetry = kind === "unreachable";

  return (
    <section className={`${paper.paper} ${styles.error}`} data-paper="">
      <p>{MESSAGE[kind]}</p>
      {canRetry ? (
        <button type="button" className={styles.button} onClick={onRetry}>
          {REVEAL_COPY.retry}
        </button>
      ) : null}
      <p>
        <Link href="/">{UI_COPY.branded.homeLink}</Link>
      </p>
      <p>
        <Link href="/seal">{UI_COPY.branded.sealLink}</Link>
      </p>
    </section>
  );
}
