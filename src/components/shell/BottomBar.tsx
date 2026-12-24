"use client";

// Where the writer is, and the way on (spec 22, design.md "Letter"). Goes in
// the `bottomBar` slot of Page, which keeps it at the bottom of the window.

import { useRef, type ReactNode } from "react";

import { useAboveKeyboard } from "./above-keyboard";
import styles from "./BottomBar.module.css";

export interface BottomBarStep<Id extends string> {
  id: Id;
  label: string;
}

export interface BottomBarProps<Id extends string> {
  steps: readonly BottomBarStep<Id>[];
  /** The id of one of the steps. Another id does not compile. */
  current: NoInfer<Id>;
  /** The accessible name of the list of steps. */
  stepsLabel: string;
  /** The filled button, with a text button before it if the screen has one. */
  action: ReactNode;
}

export function BottomBar<const Id extends string>({
  steps,
  current,
  stepsLabel,
  action,
}: BottomBarProps<Id>) {
  const bar = useRef<HTMLDivElement>(null);
  useAboveKeyboard(bar);
  return (
    <div ref={bar} className={styles.bar}>
      <ol aria-label={stepsLabel} className={styles.steps}>
        {steps.map(({ id, label }) => (
          <li key={id} aria-current={id === current ? "step" : undefined} className={styles.step}>
            {label}
          </li>
        ))}
      </ol>
      <div className={styles.action}>{action}</div>
    </div>
  );
}
