// The box to tick (spec 22, design.md "Controls"). The label wraps the box, so
// the whole row ticks it.

import type { ComponentProps, ReactNode } from "react";

import styles from "./Tick.module.css";

export type TickProps = Omit<
  ComponentProps<"input">,
  "className" | "style" | "children" | "type"
> & { label: ReactNode };

export function Tick({ label, ...input }: TickProps) {
  return (
    <label className={styles.row}>
      <input {...input} type="checkbox" className={styles.box} />
      <span className={styles.text}>{label}</span>
    </label>
  );
}
