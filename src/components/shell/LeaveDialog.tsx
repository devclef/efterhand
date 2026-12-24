"use client";

// Asks before the writer leaves a letter that is not sealed (spec 22,
// Requirement 4.7). The words come from the screen that uses it.

import { useId, useLayoutEffect, useReducer, useRef, useState } from "react";

import { Button } from "./Button";
import { createLeaveDialogControl, handleCancel, handleClose } from "./leave-dialog-control";
import styles from "./LeaveDialog.module.css";

export interface LeaveDialogProps {
  open: boolean;
  title: string;
  text: string;
  keepLabel: string;
  leaveLabel: string;
  /** The keep button and Escape. Set `open` to false in it. */
  onKeep: () => void;
  /** The leave button only. */
  onLeave: () => void;
}

export function LeaveDialog({
  open,
  title,
  text,
  keepLabel,
  leaveLabel,
  onKeep,
  onLeave,
}: LeaveDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const [control] = useState(createLeaveDialogControl);
  const [, renderAgain] = useReducer((count: number) => count + 1, 0);

  // After every render, so the dialog cannot drift from `open`.
  useLayoutEffect(() => {
    if (dialog.current) {
      control.sync(open, dialog.current, keep.current, () => document.activeElement as HTMLElement | null);
    }
  });

  // Taken off the page while open: focus still goes back.
  useLayoutEffect(() => {
    const element = dialog.current;
    return () => {
      if (element) control.sync(false, element, null, () => null);
    };
  }, [control]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={open ? `${id}-title` : undefined}
      aria-describedby={open ? `${id}-text` : undefined}
      className={styles.dialog}
      onCancel={(event) => handleCancel(event, onKeep)}
      onClose={(event) => {
        handleClose(open, event.currentTarget, onKeep);
        // Opens it again if the parent did not take the hint.
        renderAgain();
      }}
    >
      {/* Only while open: a screen has one `data-primary` of its own. */}
      {open ? (
        <>
          <h2 id={`${id}-title`} className={styles.title}>
            {title}
          </h2>
          <p id={`${id}-text`} className={styles.text}>
            {text}
          </p>
          <div className={styles.buttons}>
            <Button ref={keep} variant="filled" onClick={onKeep}>
              {keepLabel}
            </Button>
            <Button variant="outlined" onClick={onLeave}>
              {leaveLabel}
            </Button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
