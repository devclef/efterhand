import { describe, expect, it } from "vitest";

import { KEYBOARD_INSET, keyboardInset, trackKeyboard } from "./above-keyboard";

function phone() {
  const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
  return { innerHeight: 844, visualViewport: viewport };
}

function pageRoot() {
  const values = new Map<string, string>();
  return {
    values,
    style: {
      setProperty: (name: string, value: string | null) => void values.set(name, value ?? ""),
      removeProperty: (name: string) => {
        const old = values.get(name) ?? "";
        values.delete(name);
        return old;
      },
    },
  };
}

describe("keyboardInset", () => {
  const inset = (height: number, offsetTop = 0, scale = 1) =>
    keyboardInset({ ...phone(), visualViewport: Object.assign(new EventTarget(), { height, offsetTop, scale }) });

  it("is what the keyboard covers", () => {
    expect(inset(508)).toBe(336);
  });

  it("shrinks as the view moves down over the page, and is never negative", () => {
    expect(inset(508, 100)).toBe(236);
    expect(inset(508, 336)).toBe(0);
    expect(inset(508, 400)).toBe(0);
  });

  it("is 0 with no keyboard, for a browser toolbar, for zoom and with no visual viewport", () => {
    expect(inset(844)).toBe(0);
    expect(inset(780)).toBe(0);
    expect(inset(422, 0, 2)).toBe(0);
    expect(keyboardInset({ innerHeight: 844 })).toBe(0);
  });
});

describe("trackKeyboard", () => {
  it("follows the keyboard, then stops and cleans up", () => {
    const host = phone();
    const root = pageRoot();
    const stop = trackKeyboard(root, host);
    expect(root.values.get(KEYBOARD_INSET)).toBe("0px");

    host.visualViewport.height = 508;
    host.visualViewport.dispatchEvent(new Event("resize"));
    expect(root.values.get(KEYBOARD_INSET)).toBe("336px");

    host.visualViewport.offsetTop = 100;
    host.visualViewport.dispatchEvent(new Event("scroll"));
    expect(root.values.get(KEYBOARD_INSET)).toBe("236px");

    stop();
    expect(root.values.size).toBe(0);
    host.visualViewport.dispatchEvent(new Event("resize"));
    host.visualViewport.dispatchEvent(new Event("scroll"));
    expect(root.values.size).toBe(0);
  });

  it("does nothing without a visual viewport", () => {
    const root = pageRoot();
    trackKeyboard(root, { innerHeight: 844, visualViewport: null })();
    expect(root.values.size).toBe(0);
  });
});
