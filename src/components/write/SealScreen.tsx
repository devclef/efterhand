"use client";

// The last screen of writing a letter: the opening date, the wax and the keys
// (spec 22, design.md "Seal"). The parent owns every choice and the sealing
// flow. Nothing here makes a passkey: a press calls the parent, straight from
// the release, the key press or the click.

import { useEffect, useId, useRef, useState, type PointerEvent, type RefObject } from "react";

import { usePressEnvelope } from "@/components/live/press/usePressEnvelope";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { Tick } from "@/components/shell/Tick";
import { formatCalendarDate } from "@/components/ui/letter-date";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";

import { WRITE_COPY } from "./copy";
import { OpeningPicker, type OpeningPickerProps } from "./OpeningPicker";
import styles from "./SealScreen.module.css";
import type { Leaving } from "./use-leaving";
import { useReducedMotion } from "./use-reduced-motion";
import { WaxPicker } from "./WaxPicker";

/** Width of the picture. The wax itself fills about 85% of it. */
const WAX_SIZE = 256;

/** The backup key, or none. Without one the wax waits for `none-understood`. */
export type BackupPlan = "key" | "none" | "none-understood";

export type SealStage =
  /** Nothing has started. */
  | { kind: "ready" }
  /** A passkey prompt is open. */
  | { kind: "waiting" }
  | { kind: "sealing" }
  /** The server has stored the letter. Only then is there a hash to give. */
  | { kind: "stored"; envelopeHash: string };

export interface SealScreenProps {
  stage: SealStage;
  /** False until a press can start a prompt. */
  loaded: boolean;
  opensOn: string;
  nowMs: number;
  zone: OpeningPickerProps["zone"];
  onOpensOnChange: (opensOn: string) => void;
  wax: WaxColour;
  onWaxChange: (wax: WaxColour) => void;
  backup: BackupPlan;
  onBackupChange: (backup: BackupPlan) => void;
  existingPasskey: boolean;
  onExistingPasskeyChange: (existing: boolean) => void;
  /** The press, with a passkey still to make. Start the prompt in it. */
  onCreatePress: () => void;
  /** The press, with a passkey the writer has. Start the prompt in it. */
  onExistingPress: () => void;
  onBack: () => void;
  /** On from the stored letter. */
  onContinue: () => void;
  leaving: Leaving;
}

export function SealScreen({
  stage,
  loaded,
  opensOn,
  nowMs,
  zone,
  onOpensOnChange,
  wax,
  onWaxChange,
  backup,
  onBackupChange,
  existingPasskey,
  onExistingPasskeyChange,
  onCreatePress,
  onExistingPress,
  onBack,
  onContinue,
  leaving,
}: SealScreenProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [dateUnfinished, setDateUnfinished] = useState(false);
  /** A finger or button is down on the wax. */
  const [held, setHeld] = useState(false);
  /** Presses that could not start anything. Each one is answered aloud. */
  const [refused, setRefused] = useState(0);
  const instant = useReducedMotion();

  const ready = stage.kind === "ready";
  const stored = stage.kind === "stored";
  const busy = !ready && !stored;

  /** Why the wax can't be pressed yet, or "". */
  let reason = "";
  if (ready) {
    if (dateUnfinished) reason = WRITE_COPY.dateFirst;
    else if (backup === "none") reason = WRITE_COPY.understandFirst;
    else if (!loaded) reason = WRITE_COPY.sealLoading;
  }
  const blocked = busy || reason !== "";

  const press = usePressEnvelope({
    mode: "write",
    disabled: blocked,
    instant,
    onCreatePress: existingPasskey ? onExistingPress : onCreatePress,
    // Only for the hook's `setting` mode, which this screen does not use.
    onConfirmPress: () => {},
    onAttempt: () => {
      if (reason) setRefused((count) => count + 1);
    },
  });
  // The hook writes `--press-progress` here, so the picture sinks and not just
  // the button over it.
  const holder: RefObject<HTMLElement | null> = press.elementRef;
  const { reset } = press;

  useEffect(() => {
    // A finished press takes no other until it is reset.
    if (ready || stored) reset();
  }, [ready, stored, reset]);

  useEffect(() => {
    if (!held) return;
    const letGo = () => setHeld(false);
    window.addEventListener("pointerup", letGo);
    window.addEventListener("pointercancel", letGo);
    return () => {
      window.removeEventListener("pointerup", letGo);
      window.removeEventListener("pointercancel", letGo);
    };
  }, [held]);

  // Coming from Confirm, the button that had the focus is gone. The wax takes
  // it, as if it had been pressed here, and it says what is going on.
  const [cameBusy] = useState(busy);
  useEffect(() => {
    if (cameBusy) button.current?.focus();
  }, [cameBusy]);

  // The pressed button leaves the page, so the focus goes to the news.
  useEffect(() => {
    if (stored) heading.current?.focus();
  }, [stored]);

  function pointerDown(event: PointerEvent<HTMLElement>) {
    if (!blocked && !instant) setHeld(true);
    press.handlers.onPointerDown(event);
  }

  const words = {
    ready: held ? WRITE_COPY.keepHolding : WRITE_COPY.holdToSeal,
    waiting: WRITE_COPY.waitingForDevice,
    sealing: WRITE_COPY.sealing,
    stored: WRITE_COPY.sealIsYours,
  }[stage.kind];

  // The full hold already presses the wax, so the writer sees when to let go.
  const pressed = busy || (held && press.stage === "full");

  return (
    <Page
      screen="seal"
      layout="phone"
      fits
      header={
        ready ? (
          <Header
            wordmark={leaving.wordmark}
            action={{ label: WRITE_COPY.back, onClick: onBack }}
          />
        ) : (
          <Header wordmark={leaving.wordmark} />
        )
      }
    >
      <h1
        ref={heading}
        className={stored ? styles.sealedUntil : styles.hidden}
        data-step-heading=""
        tabIndex={-1}
      >
        {stored ? (
          <>
            <span className={styles.until}>{WRITE_COPY.sealedUntil}</span>{" "}
            <span className={styles.date}>{formatCalendarDate(opensOn)}</span>
          </>
        ) : (
          WRITE_COPY.sealHeading
        )}
      </h1>
      {stored ? (
        <p className={styles.nobody}>{WRITE_COPY.nobodyBefore}</p>
      ) : (
        <fieldset disabled={busy} className={styles.choices}>
          <OpeningPicker
            opensOn={opensOn}
            nowMs={nowMs}
            zone={zone}
            onChange={onOpensOnChange}
            onUnfinished={setDateUnfinished}
          />
        </fieldset>
      )}
      <span ref={holder} className={`${styles.seal} ${stored ? styles.stored : ""}`}>
        {stored ? null : (
          // It lies over the wax. The wax stays when the button goes, so the
          // pattern can fade in. tools/qa reads a busy wax off the button.
          <button
            ref={button}
            type="button"
            className={styles.press}
            data-press=""
            data-wax={busy ? "pressed" : undefined}
            aria-label={busy ? words : WRITE_COPY.holdToSeal}
            aria-describedby={reason ? `${id}-reason` : undefined}
            aria-disabled={blocked}
            onPointerDown={pointerDown}
            onClick={press.handlers.onClick}
            onContextMenu={press.handlers.onContextMenu}
          />
        )}
        <Wax
          hash={stored ? stage.envelopeHash : null}
          wax={wax}
          state={stored ? "sealed" : pressed ? "pressed" : "blank"}
          size={WAX_SIZE}
          alt=""
        />
      </span>
      {/* Not atomic: only what changed is read. */}
      <div role="status" aria-atomic="false">
        <p className={styles.words}>{words}</p>
        <p className={styles.hidden}>
          {/* The space makes the same words new, so they are read again. */}
          {reason && refused > 0 ? reason + (refused % 2 ? "" : "\u00a0") : ""}
        </p>
      </div>
      {reason ? (
        <p id={`${id}-reason`} className={styles.reason}>
          {reason}
        </p>
      ) : null}
      {stored ? (
        <div className={styles.end}>
          <Button variant="filled" onClick={onContinue}>
            {WRITE_COPY.continueOn}
          </Button>
        </div>
      ) : (
        <fieldset disabled={busy} className={styles.choices}>
          <div className={styles.swatches}>
            <WaxPicker wax={wax} onChange={onWaxChange} />
          </div>
          <Tick
            name="backup"
            label={WRITE_COPY.backupToo}
            checked={backup === "key"}
            onChange={(event) => onBackupChange(event.target.checked ? "key" : "none")}
          />
          {backup === "key" ? null : (
            <Tick
              name="no-backup-understood"
              label={WRITE_COPY.noBackupUnderstood}
              checked={backup === "none-understood"}
              onChange={(event) => onBackupChange(event.target.checked ? "none-understood" : "none")}
            />
          )}
          <div className={styles.passkey}>
            <TextButton
              data-existing-passkey=""
              onClick={() => onExistingPasskeyChange(!existingPasskey)}
            >
              {existingPasskey ? WRITE_COPY.newPasskey : WRITE_COPY.existingPasskey}
            </TextButton>
          </div>
        </fieldset>
      )}
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
