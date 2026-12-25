"use client";

/**
 * The error screen for every Opening_Flow failure state, in the new look
 * (spec 22, design.md "No letter here": "Errors in opening keep today's texts
 * and get this layout"). It says what happened and what the reader can do next.
 * It renders NO sealed payload field and no key: a failed open carries no
 * contents, and even a `tampered`/`verificationFailed` open must show nothing
 * from the letter (data-integrity.md).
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
 * The one filled button:
 *   - `unreachable` is transient, so it is "Try again" (dispatches `START`,
 *     which the reducer accepts in the `unreachable` state).
 *   - every other kind is terminal in the reducer, so a retry button would do
 *     nothing. The message names the next step (most often a page reload), and
 *     the button goes to the home page.
 * The link to /seal is the second way on for every kind.
 *
 * `OpeningFlow` imports this module statically, so it can show when the network
 * is down. Every string comes from a copy module (R15.1).
 */

import { LETTERS_HREF } from "@/components/letters/routes";
import { LIVE_COPY } from "@/components/live/copy";
import { OPEN_COPY } from "@/components/open/copy";
import styles from "@/components/open/FlowError.module.css";
import { useHeadingFocus } from "@/components/open/heading-focus";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { UI_COPY } from "@/components/ui/copy";
import { REVEAL_COPY } from "./copy";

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

/** The heading for each kind. Every failed check or key shares one. */
function headingFor(kind: FlowErrorKind): string {
  if (kind === "letterNotFound") return OPEN_COPY.notFoundHeading;
  if (kind === "unreachable") return OPEN_COPY.unreachableHeading;
  return OPEN_COPY.notOpenedHeading;
}

export type FlowErrorProps = {
  /** Which failure to render. */
  kind: FlowErrorKind;
  /**
   * Dispatches `START` to retry. Only read for the `unreachable` kind; the
   * retry control is not rendered for terminal kinds.
   */
  onRetry: () => void;
  /**
   * True when this screen replaces another one during the visit: the heading
   * then takes focus as it mounts (`open/heading-focus.ts`).
   */
  focusOnMount?: boolean;
};

export function FlowError({ kind, onRetry, focusOnMount = false }: FlowErrorProps) {
  const heading = useHeadingFocus<HTMLHeadingElement>(focusOnMount);

  return (
    <Page
      screen="not-found"
      layout="phone"
      header={
        <Header
          wordmark={{ label: OPEN_COPY.wordmark, href: "/" }}
          links={[{ label: OPEN_COPY.yourLetters, href: LETTERS_HREF }]}
          navLabel={OPEN_COPY.navLabel}
        />
      }
    >
      <div className={styles.message}>
        <h1 ref={heading} tabIndex={-1} className={styles.heading}>
          {headingFor(kind)}
        </h1>
        <p className={styles.body} role="alert">
          {MESSAGE[kind]}
        </p>
      </div>
      <div className={styles.actions}>
        {kind === "unreachable" ? (
          <Button variant="filled" onClick={onRetry}>
            {REVEAL_COPY.retry}
          </Button>
        ) : (
          <Button variant="filled" href="/">
            {UI_COPY.branded.homeLink}
          </Button>
        )}
        <TextButton href="/seal">{UI_COPY.branded.sealLink}</TextButton>
      </div>
    </Page>
  );
}
