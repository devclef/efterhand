"use client";

// The wax seal of a letter that has been opened (spec 22, design.md
// "Breaking"). One picture, shown twice, each time cut along the same crack.
//
// The parting is CSS only, so it also works without JavaScript. It runs once,
// because the two halves stay the same elements for as long as this is shown.

import { useMemo } from "react";

import styles from "./BrokenWax.module.css";
import { LEFT_CLIP, RIGHT_CLIP } from "./crack";
import type { View } from "./swap";
import { useWaxView, WaxView, type WaxProps } from "./Wax";
import waxStyles from "./Wax.module.css";

/** Broken wax was sealed, so there is no state to pick. */
export type BrokenWaxProps = Omit<WaxProps, "state">;

/** The same drawing on a second canvas: one canvas can only be in one place. */
export function copyCanvas(
  source: HTMLCanvasElement,
  newCanvas: () => HTMLCanvasElement = () => document.createElement("canvas"),
): HTMLCanvasElement | null {
  const copy = newCanvas();
  copy.width = source.width;
  copy.height = source.height;
  const context = copy.getContext("2d");
  context?.drawImage(source, 0, 0);
  return context && copy;
}

/**
 * What each half shows. The drawing takes over in a cut, because the parting is
 * the only motion here. Without a copy both halves keep the ready-made picture,
 * so they always match.
 */
export function halvesOf(view: View, copy: HTMLCanvasElement | null): [left: View, right: View] {
  const half = (canvas: HTMLCanvasElement | null): View => ({
    current: { ...view.current, canvas },
    previous: null,
    motion: null,
    turn: view.turn,
  });
  return [half(copy && view.current.canvas), half(copy)];
}

export function BrokenWax({ hash, wax, size, alt, shadow = true }: BrokenWaxProps) {
  const view = useWaxView({ hash, wax, state: "sealed", size });
  const { canvas } = view.current;
  const copy = useMemo(() => canvas && copyCanvas(canvas), [canvas]);
  const [left, right] = halvesOf(view, copy);

  return (
    <span
      className={shadow ? `${styles.broken} ${waxStyles.shadow}` : styles.broken}
      data-wax="broken"
      {...(alt ? { role: "img", "aria-label": alt } : {})}
    >
      <span className={`${styles.half} ${styles.left}`} aria-hidden="true">
        <span className={styles.clip} style={{ clipPath: LEFT_CLIP }}>
          <WaxView view={left} size={size} alt="" shadow={false} part />
        </span>
      </span>
      <span className={`${styles.half} ${styles.right}`} aria-hidden="true">
        <span className={styles.clip} style={{ clipPath: RIGHT_CLIP }}>
          <WaxView view={right} size={size} alt="" shadow={false} part />
        </span>
      </span>
    </span>
  );
}
