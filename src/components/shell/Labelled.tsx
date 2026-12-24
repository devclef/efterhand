// What Field and TextArea share: the label above, and the hint and error text
// below, tied to the control by id.

import type { ReactNode } from "react";

import styles from "./Labelled.module.css";

export interface LabelledProps {
  label: ReactNode;
  /** Keeps the label for screen readers only. */
  hideLabel?: boolean;
  hint?: ReactNode;
  /** Says what to do in words. It has no colour of its own. */
  error?: ReactNode;
}

/** The control's attributes that tie it to its texts. */
export function controlProps(
  id: string,
  { hint, error }: Pick<LabelledProps, "hint" | "error">,
  describedBy?: string,
) {
  const ids = [describedBy, hint ? `${id}-hint` : "", error ? `${id}-error` : ""];
  return {
    id,
    "aria-describedby": ids.filter(Boolean).join(" ") || undefined,
    "aria-invalid": error ? (true as const) : undefined,
  };
}

export function Labelled({
  id,
  label,
  hideLabel = false,
  hint,
  error,
  children,
}: LabelledProps & { id: string; children: ReactNode }) {
  return (
    <div className={styles.group}>
      <label htmlFor={id} className={hideLabel ? styles.hidden : styles.label}>
        {label}
      </label>
      {children}
      {hint ? (
        <div id={`${id}-hint`} className={styles.hint}>
          {hint}
        </div>
      ) : null}
      {error ? (
        <div id={`${id}-error`} className={styles.error}>
          {error}
        </div>
      ) : null}
    </div>
  );
}
