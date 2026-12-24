"use client";

import { useRef, useState } from "react";

import { saveCardImage, type CardContent } from "./card-image";

/** Saves a card as an image from its button, one at a time, and says if it failed. */
export function useSaveImage(content: CardContent, fileName: string) {
  const busy = useRef(false);
  const [failed, setFailed] = useState(false);

  async function save(card: Element | null): Promise<void> {
    if (busy.current || card === null) return;
    busy.current = true;
    // Taken away first, so a second failure is announced again.
    setFailed(false);
    try {
      await saveCardImage(content, fileName, getComputedStyle(card).fontFamily);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }

  return { failed, save };
}
