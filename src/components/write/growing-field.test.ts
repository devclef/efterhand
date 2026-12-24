import { describe, expect, it, vi } from "vitest";

import {
  CLEAR_OF_BAR_PX,
  fitToText,
  isTypingAtEnd,
  keepAboveBar,
  watchWrapping,
} from "./growing-field";

/** A field in its holder, on a page that is as tall as they are. */
function fakePage(textHeight: number) {
  const page = { textHeight, shortest: Infinity };
  const px = (value: string) => (value.endsWith("px") ? parseFloat(value) : 0);
  const fieldStyle = { height: "" };
  const holderStyle = { minHeight: "" };
  const height = () => Math.max(px(fieldStyle.height), px(holderStyle.minHeight));
  const field = {
    style: fieldStyle,
    // As in a browser: never less than the field's own height.
    get scrollHeight() {
      page.shortest = Math.min(page.shortest, height());
      return Math.max(page.textHeight, px(fieldStyle.height));
    },
  };
  const holder = { style: holderStyle, getBoundingClientRect: () => ({ height: height() }) };
  return { page, field, holder };
}

describe("fitToText", () => {
  it("gives the field the height of its text, on first render and as it grows", () => {
    const { page, field, holder } = fakePage(138);
    fitToText(field, holder);
    expect(field.style.height).toBe("138px");
    page.textHeight = 460;
    fitToText(field, holder);
    expect(field.style.height).toBe("460px");
  });

  it("shrinks when text goes", () => {
    const { page, field, holder } = fakePage(460);
    fitToText(field, holder);
    page.textHeight = 138;
    fitToText(field, holder);
    expect(field.style.height).toBe("138px");
  });

  it("never makes the page shorter while it measures, and lets go after", () => {
    const { page, field, holder } = fakePage(460);
    fitToText(field, holder);
    page.shortest = Infinity;
    fitToText(field, holder);
    expect(page.shortest).toBe(460);
    expect(holder.style.minHeight).toBe("");
  });
});

describe("watchWrapping", () => {
  function setUp() {
    const column = { clientWidth: 900 };
    const observed: unknown[] = [];
    const disconnect = vi.fn();
    let resized = () => {};
    class ResizeObserver {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe(target: unknown) {
        observed.push(target);
      }
      disconnect = disconnect;
    }
    const fonts = new EventTarget();
    const fit = vi.fn();
    const stop = watchWrapping(column as unknown as HTMLElement, { ResizeObserver, fonts }, fit);
    return { column, observed, disconnect, resized: () => resized(), fonts, fit, stop };
  }

  it("fits again on a new width only", () => {
    const { column, observed, resized, fit } = setUp();
    expect(observed).toEqual([column]);
    resized();
    expect(fit).not.toHaveBeenCalled();
    column.clientWidth = 342;
    resized();
    resized();
    expect(fit).toHaveBeenCalledTimes(1);
  });

  it("fits again when a font arrives, and stops", () => {
    const { fonts, fit, stop, disconnect } = setUp();
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(fit).toHaveBeenCalledTimes(1);
    stop();
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(fit).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledOnce();
  });
});

describe("keepAboveBar", () => {
  const box = (top: number, bottom: number) => ({ getBoundingClientRect: () => ({ top, bottom }) });

  it.each([
    [700, []],
    [742, []],
    [776, [{ top: 34 + CLEAR_OF_BAR_PX, behavior: "instant" }]],
  ])("with the last line ending at %i and the bar at 742", (bottom, scrolls) => {
    const scrollBy = vi.fn();
    keepAboveBar(box(0, bottom), box(742, 844), { scrollBy });
    expect(scrollBy.mock.calls.flat()).toEqual(scrolls);
  });
});

describe("isTypingAtEnd", () => {
  it("needs focus and the caret after the last character", () => {
    const field = { value: "Hello", selectionEnd: 5 };
    expect(isTypingAtEnd(field, field)).toBe(true);
    expect(isTypingAtEnd(field, null)).toBe(false);
    const inside = { ...field, selectionEnd: 2 };
    expect(isTypingAtEnd(inside, inside)).toBe(false);
  });
});
