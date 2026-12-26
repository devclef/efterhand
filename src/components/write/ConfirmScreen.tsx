"use client";

// Between the two prompts of a first passkey (spec 22, design.md "Confirm
// passkey"). Nothing is sealed yet, so the wax has no pattern.

import { useEffect, useRef } from "react";

import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";

import styles from "./ConfirmScreen.module.css";
import { WRITE_COPY } from "./copy";
import type { Leaving } from "./use-leaving";

const WAX_SIZE = 224;

export interface ConfirmScreenProps {
  /** The colour picked on Seal. */
  wax: WaxColour;
  /** Start the prompt in it: it runs straight from the click. */
  onConfirm: () => void;
  leaving: Leaving;
}

export function ConfirmScreen({ wax, onConfirm, leaving }: ConfirmScreenProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  // The wax that had the focus is gone. This screen never opens a page.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <Page screen="confirm" layout="phone" fits header={<Header wordmark={leaving.wordmark} />}>
      <div className={styles.middle}>
        <Wax wax={wax} state="pressed" size={WAX_SIZE} alt="" />
        <h1 ref={heading} className={styles.heading} data-step-heading="" tabIndex={-1}>
          {WRITE_COPY.confirmHeading}
        </h1>
        <p className={styles.text}>{WRITE_COPY.confirmText}</p>
      </div>
      <div className={styles.end}>
        <Button variant="filled" onClick={onConfirm}>
          {WRITE_COPY.confirmPasskey}
        </Button>
        <p className={styles.text}>{WRITE_COPY.nothingSealedYet}</p>
      </div>
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
