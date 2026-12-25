"use client";

/**
 * Unlock (spec 22, design.md "Screens > Unlock", mockups/unlock.png). The key
 * step of the letter page, in the new look.
 *
 * The letter's own wax, "Ready to open", the sealing date, and the ways in the
 * released envelope accepts, read from `unlock`:
 * - a passkey and a backup wrap: the passkey button, and "Use the backup key",
 *   which opens the key field in place;
 * - a passkey wrap only: the passkey button;
 * - a backup wrap only: the key field, open from the start (R17.10).
 *
 * The buttons stay disabled until the crypto module has loaded (R17.2). The
 * passkey notices go into a `role="status"` region; the key notices show under
 * the key field. A key notice is also copied, visually hidden, into the same
 * always-present status region, so a screen reader announces it (WCAG 4.1.3).
 * Each key submit remounts that copy, so the same notice twice in a row is
 * announced again. The words come from OPEN_COPY and LIVE_COPY.
 *
 * The key field takes a typed or pasted key. It has no paste handler: the
 * pasted text goes to `controls.backup`, which parses it. A mistyped key sends
 * no request and keeps the text in the field (R17.10). The field has the
 * attributes that stop a phone or browser from altering a key. A `#k=` link
 * fills the field (the parent passes the key in as `keyText`) and waits for
 * the button.
 *
 * The typed key text is owned by the parent (`OpeningFlow`), not by this view.
 * The view unmounts while the letter is being checked, so keeping the text in
 * local state would lose a wrong key on the round trip back to `awaiting_key`.
 * Only whether the field is open is kept here, and it starts open whenever
 * there is key text or a key notice.
 *
 * Nothing here moves. The wax is shown sealed and whole.
 *
 * This file imports no crypto module. The key step only calls the controls the
 * effect runner passes in (`useOpeningFlow`), which owns the crypto load.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";

import { LETTERS_HREF } from "@/components/letters/routes";
import type { KeyNotice, UnlockInfo } from "@/components/reveal/opening-machine";
import { OPEN_COPY } from "@/components/open/copy";
import { useHeadingFocus } from "@/components/open/heading-focus";
import styles from "@/components/open/Unlock.module.css";
import { Button } from "@/components/shell/Button";
import { Field } from "@/components/shell/Field";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { KeepGroup } from "@/components/ui/KeepGroup";
import { browserTimeZone, formatLetterDate, letterZoneFor } from "@/components/ui/letter-date";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";
import type { UnlockControls } from "./unlock";
import { LIVE_COPY } from "./copy";

const WAX_SIZE = 228;

export type UnlockViewProps = {
  /** Which factors the released envelope accepts. */
  unlock: UnlockInfo;
  /** The notice for the last attempt, or null when there is none. */
  notice: KeyNotice | null;
  /** The controls the effect runner built for this flow. */
  controls: UnlockControls;
  /** The key text the reader has typed, kept by the parent across retries. */
  keyText: string;
  /** Called with the new text on every edit. */
  onKeyTextChange: (text: string) => void;
  /** The UTC instant the letter was sealed, when it is known. */
  sealedAt?: string;
  /** The letter's wax colour, or null for formats 1 and 2, which show red. */
  wax?: WaxColour | null;
  /** The envelope hash the letter's pattern is drawn from. */
  envelopeHash?: string | null;
  /** True while the key is being checked: "Checking the seal." shows. */
  checking?: boolean;
  /**
   * True when this screen replaces another one during the visit, such as
   * Still sealed when its countdown reaches zero: the heading then takes focus
   * as it mounts (`open/heading-focus.ts`).
   */
  focusOnMount?: boolean;
};

/** The notices about the key in the field. They show under the field. */
function keyNoticeText(notice: KeyNotice | null): string | null {
  switch (notice) {
    case "mistyped_key":
      return `${OPEN_COPY.keyLooksWrong} ${OPEN_COPY.checkAndTryAgain}`;
    case "wrong_backup":
      return LIVE_COPY.noticeWrongBackup;
    default:
      return null;
  }
}

/**
 * The text for a passkey notice. `wrong_domain` names the header `rpId`, which
 * is the only domain the passkey can be used on (R17.5). The others are fixed.
 */
function passkeyNoticeText(notice: KeyNotice | null, rpId: string): string | null {
  switch (notice) {
    case "cancelled":
      return LIVE_COPY.noticeCancelled;
    case "no_prf":
      return LIVE_COPY.noticeNoPrf;
    case "failed":
      return LIVE_COPY.noticeFailed;
    case "wrong_domain":
      return LIVE_COPY.noticeWrongDomain.replace("{domain}", rpId);
    case "wrong_passkey":
      return LIVE_COPY.noticeWrongPasskey;
    default:
      return null;
  }
}

/** The line under the heading, with the sealing date when it is known. */
function leadText(sealedAt: string | undefined): string {
  if (sealedAt === undefined || Number.isNaN(Date.parse(sealedAt))) {
    return OPEN_COPY.unlockLead;
  }
  const zone = letterZoneFor("live", sealedAt, browserTimeZone());
  return OPEN_COPY.sealedLead.replace("{date}", formatLetterDate(sealedAt, zone));
}

export function UnlockView({
  unlock,
  notice,
  controls,
  keyText,
  onKeyTextChange,
  sealedAt,
  wax = null,
  envelopeHash = null,
  checking = false,
  focusOnMount = false,
}: UnlockViewProps) {
  const heading = useHeadingFocus<HTMLHeadingElement>(focusOnMount);
  const hasPasskey = unlock.passkey !== null;
  const hasBackup = unlock.backup;
  const keyNotice = keyNoticeText(notice);

  // A backup-only letter has the field open from the start. A `#k=` key, a
  // typed key or a key notice opens it too.
  const [fieldOpen, setFieldOpen] = useState(
    () => !hasPasskey || keyText !== "" || keyNotice !== null,
  );
  const showField = hasBackup && (fieldOpen || !hasPasskey);

  // After "Use the backup key", the field takes focus without scrolling.
  const field = useRef<HTMLInputElement>(null);
  const [focusField, setFocusField] = useState(false);
  useEffect(() => {
    if (!focusField) return;
    field.current?.focus({ preventScroll: true });
    setFocusField(false);
  }, [focusField]);

  const openField = () => {
    setFieldOpen(true);
    setFocusField(true);
  };

  // Counts key submits. The hidden copy of a key notice is keyed by it, so a
  // repeated notice is new text in the live region and is announced again.
  const [attempt, setAttempt] = useState(0);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    // The form only submits the key. The page itself does not reload.
    event.preventDefault();
    setAttempt((n) => n + 1);
    controls.backup(keyText);
  };

  const disabled = !controls.ready || checking;
  const status = checking
    ? OPEN_COPY.checking
    : controls.ready
      ? passkeyNoticeText(notice, unlock.passkey?.rpId ?? "")
      : LIVE_COPY.unlockPreparing;

  return (
    <Page
      screen="unlock"
      layout="phone"
      fits
      header={
        <Header
          wordmark={{ label: OPEN_COPY.wordmark, href: "/" }}
          links={[{ label: OPEN_COPY.yourLetters, href: LETTERS_HREF }]}
          navLabel={OPEN_COPY.navLabel}
        />
      }
    >
      <div className={styles.body}>
        <div className={styles.wax}>
          <Wax
            hash={envelopeHash}
            wax={wax ?? "red"}
            state="sealed"
            size={WAX_SIZE}
            alt={OPEN_COPY.waxAlt}
          />
        </div>
        <h1 ref={heading} id="unlock-title" tabIndex={-1} className={styles.heading}>
          {OPEN_COPY.readyToOpen}
        </h1>
        <p className={styles.lead}>{leadText(sealedAt)}</p>
      </div>

      <div className={styles.actions}>
        {hasPasskey ? (
          <Button variant="filled" disabled={disabled} onClick={controls.passkey}>
            {OPEN_COPY.unlockPasskey}
          </Button>
        ) : null}

        {hasBackup && !showField ? (
          <Button variant="outlined" disabled={checking} onClick={openField}>
            {OPEN_COPY.useBackupKey}
          </Button>
        ) : null}

        {showField ? (
          <form className={styles.form} onSubmit={onSubmit}>
            <KeepGroup as="div" className={styles.group}>
              <Field
                ref={field}
                id="unlock-backup-key"
                name="backup-key"
                type="text"
                label={OPEN_COPY.backupLabel}
                error={keyNotice ?? undefined}
                value={keyText}
                onChange={(event) => onKeyTextChange(event.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
              <Button
                variant={hasPasskey ? "outlined" : "filled"}
                type="submit"
                disabled={disabled}
              >
                {OPEN_COPY.unlockWithKey}
              </Button>
            </KeepGroup>
          </form>
        ) : null}

        {/* Always in the page, so a screen reader hears what lands in it. With
            no visible text it is hidden without display:none. */}
        <div
          role="status"
          aria-live="polite"
          className={status ? styles.status : styles.statusQuiet}
        >
          {status}
          {showField && keyNotice !== null && !checking ? (
            <span key={attempt} className={styles.srOnly} data-key-notice="">
              {keyNotice}
            </span>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
