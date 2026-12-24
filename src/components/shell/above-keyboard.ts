// Keeps the bottom bar above the on-screen keyboard (spec 22, design.md
// "Letter").
//
// `useKeepInVisualViewport` scrolls a focused text field into view, so it does
// not fit a bar that stays put. This reuses its test for an open keyboard.
// Browsers that shrink the page for the keyboard (`interactiveWidget` in the
// root layout) need no help: the inset is 0 there. iOS Safari lays the keyboard
// over the page instead.

import { useEffect, type RefObject } from "react";

import { isKeyboardOpen, type VisualViewportBox } from "@/components/ui/use-keep-in-visual-viewport";

/** Set on the page root. Page.module.css lifts the bar by it. */
export const KEYBOARD_INSET = "--page-keyboard";

export interface KeyboardHost {
  innerHeight: number;
  visualViewport?: (VisualViewportBox & Pick<EventTarget, "addEventListener" | "removeEventListener">) | null;
}

export interface InsetRoot {
  style: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty">;
}

/** How many pixels at the bottom of the window the keyboard covers. */
export function keyboardInset(host: KeyboardHost): number {
  const viewport = host.visualViewport;
  if (!viewport) return 0;
  const { height, offsetTop, scale } = viewport;
  if (!isKeyboardOpen({ innerHeight: host.innerHeight, height, scale })) return 0;
  return Math.max(0, Math.round(host.innerHeight - offsetTop - height));
}

/** Keeps the inset on `root` up to date. Returns the way to stop. */
export function trackKeyboard(root: InsetRoot, host: KeyboardHost): () => void {
  const viewport = host.visualViewport;
  if (!viewport) return () => {};
  const update = () => root.style.setProperty(KEYBOARD_INSET, `${keyboardInset(host)}px`);
  update();
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  return () => {
    viewport.removeEventListener("resize", update);
    viewport.removeEventListener("scroll", update);
    root.style.removeProperty(KEYBOARD_INSET);
  };
}

/** For an element inside `Page`: its page root gets the inset. */
export function useAboveKeyboard(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>('[data-look="22"]');
    return root ? trackKeyboard(root, window) : undefined;
  }, [ref]);
}
