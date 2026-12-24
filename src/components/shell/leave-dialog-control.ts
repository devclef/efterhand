// Keeps the native dialog of LeaveDialog and its parent's `open` in step
// (spec 22, Requirement 4.7). It has no React in it, so it is tested with fake
// elements.

export interface DialogLike {
  readonly open: boolean;
  showModal(): void;
  close(): void;
}

export interface FocusLike {
  readonly isConnected: boolean;
  focus(options?: FocusOptions): void;
}

export interface LeaveDialogControl {
  /** Makes the dialog match `open`. Safe to call after every render. */
  sync(
    open: boolean,
    dialog: DialogLike,
    keepButton: FocusLike | null,
    focused: () => FocusLike | null,
  ): void;
}

export function createLeaveDialogControl(): LeaveDialogControl {
  let before: FocusLike | null = null;
  return {
    sync(open, dialog, keepButton, focused) {
      if (open) {
        if (dialog.open) return;
        // Still set when the browser closed the dialog and the parent kept it
        // open: the first element is the one to go back to.
        before ??= focused();
        dialog.showModal();
        keepButton?.focus();
        return;
      }
      if (dialog.open) dialog.close();
      const target = before;
      before = null;
      // The page stays where the writer had scrolled it.
      if (target?.isConnected) target.focus({ preventScroll: true });
    },
  };
}

/** Escape, or Back on Android. The parent closes the dialog, not the browser. */
export function handleCancel(event: { preventDefault(): void }, onKeep: () => void): void {
  event.preventDefault();
  onKeep();
}

/**
 * A browser may close the dialog without a `cancel` that can be stopped, for
 * example on a second Escape. That keeps writing too. The `close` event comes
 * late, so one from an earlier closing can arrive while the dialog is open
 * again: it is ignored.
 */
export function handleClose(open: boolean, dialog: Pick<DialogLike, "open">, onKeep: () => void): void {
  if (open && !dialog.open) onKeep();
}
