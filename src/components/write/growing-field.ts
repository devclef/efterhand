// A field takes the height of its text, so the page scrolls and never the field
// (spec 22, design.md "Letter"). The letter and the questions use it. The functions take fake elements in
// tests. The hook at the end puts them on the page.

import { useEffect, useLayoutEffect, type RefObject } from "react";

/** The space kept between the last line and the bottom bar. */
export const CLEAR_OF_BAR_PX = 16;

export interface FieldLike {
  readonly scrollHeight: number;
  style: Pick<CSSStyleDeclaration, "height">;
}

export interface HolderLike {
  getBoundingClientRect(): Pick<DOMRect, "height">;
  style: Pick<CSSStyleDeclaration, "minHeight">;
}

/**
 * Sets the field to the height of its text. `auto` lets it shrink too. The
 * holder keeps its height meanwhile: a page that got shorter for a moment
 * would lose its scroll position.
 */
export function fitToText(field: FieldLike, holder: HolderLike): void {
  holder.style.minHeight = `${holder.getBoundingClientRect().height}px`;
  field.style.height = "auto";
  field.style.height = `${field.scrollHeight}px`;
  holder.style.minHeight = "";
}

export interface WidthHost {
  ResizeObserver: new (callback: () => void) => {
    observe(target: Element): void;
    disconnect(): void;
  };
  fonts: Pick<EventTarget, "addEventListener" | "removeEventListener">;
}

/**
 * Calls `fit` when the text may wrap differently: `column` got another width,
 * also from a scrollbar, or a font arrived. Give it a column whose height does
 * not follow the field, or the observer would answer itself. Returns the way
 * to stop.
 */
export function watchWrapping(
  column: Element & { readonly clientWidth: number },
  host: WidthHost,
  fit: () => void,
): () => void {
  let width = column.clientWidth;
  const observer = new host.ResizeObserver(() => {
    if (column.clientWidth === width) return;
    width = column.clientWidth;
    fit();
  });
  observer.observe(column);
  host.fonts.addEventListener("loadingdone", fit);
  return () => {
    observer.disconnect();
    host.fonts.removeEventListener("loadingdone", fit);
  };
}

interface Boxed {
  getBoundingClientRect(): Pick<DOMRect, "top" | "bottom">;
}

/** Scrolls the page up when the bottom of `element` is behind the bar. */
export function keepAboveBar(
  element: Boxed,
  bar: Boxed,
  page: { scrollBy(options: ScrollToOptions): void },
): void {
  const room = bar.getBoundingClientRect().top - element.getBoundingClientRect().bottom;
  if (room < 0) page.scrollBy({ top: CLEAR_OF_BAR_PX - room, behavior: "instant" });
}

/**
 * Whether the writer is typing at the end. The browser scrolls to the caret
 * before the field has grown, so there the new last line needs help.
 */
export function isTypingAtEnd(
  field: { readonly selectionEnd: number; readonly value: string },
  focused: unknown,
): boolean {
  return field === focused && field.selectionEnd === field.value.length;
}

export interface GrowingFieldRefs {
  field: RefObject<HTMLTextAreaElement | null>;
  /** Around the field. */
  holder: RefObject<HTMLElement | null>;
  /** As wide as the field, with a height of its own. */
  column: RefObject<HTMLElement | null>;
  /** What is stuck to the bottom of the window. Only a long text needs it. */
  bar?: RefObject<HTMLElement | null>;
}

export function useGrowingField(
  { field, holder, column, bar }: GrowingFieldRefs,
  text: string,
): void {
  // Before the browser paints, so a new line is never seen cut off.
  useLayoutEffect(() => {
    if (!field.current || !holder.current) return;
    fitToText(field.current, holder.current);
    if (bar?.current && isTypingAtEnd(field.current, document.activeElement)) {
      keepAboveBar(field.current, bar.current, window);
    }
  }, [field, holder, bar, text]);

  useEffect(() => {
    if (!column.current) return;
    return watchWrapping(column.current, { ResizeObserver, fonts: document.fonts }, () => {
      if (field.current && holder.current) fitToText(field.current, holder.current);
    });
  }, [field, holder, column]);
}
