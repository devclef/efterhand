"use client";

// A letter's seal that is drawn only once it comes into view, so a long list
// does not draw every seal at once. Its box has its size from the start.

import { useEffect, useRef, useState } from "react";

import { Wax } from "@/components/wax/Wax";
import type { WaxColour } from "@/lib/seal-format";

import { whenInView } from "./when-in-view";
import styles from "./YourLetters.module.css";

export interface WaxInViewProps {
  hash: string;
  wax: WaxColour;
  /** Width and height in CSS pixels. */
  size: number;
}

/** Decoration: the letter's name is always beside it. */
export function WaxInView({ hash, wax, size }: WaxInViewProps) {
  const box = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    if (box.current === null) return;
    return whenInView(box.current, () => setSeen(true));
  }, []);

  return (
    <span ref={box} className={styles.waxBox} style={{ width: size, height: size }}>
      {seen ? <Wax hash={hash} wax={wax} state="sealed" size={size} alt="" /> : null}
    </span>
  );
}
