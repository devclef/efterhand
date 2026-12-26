// Both cards are set in Geist and nothing else, on screen, in print and in the
// saved picture. The old serif and Inter files are gone (issue 145), so a card
// that still named them would fall back to whatever the device has.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { saveCardImage, type CardContent, type CardImageEnv } from "./card-image";
import { encodeQr } from "./qr/encode";
import { qrPath } from "./qr-svg";

const CSS = readFileSync(join(__dirname, "card.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const OLD_FAMILY = /\b(serif|inter|garamond)\b/i;

/** The body of the top-level `@media print { ... }` block. */
function printBlock(css: string): string {
  const start = css.indexOf("@media print");
  expect(start).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error("unclosed @media print");
}

describe("card.module.css", () => {
  const families = [...CSS.matchAll(/font-family\s*:\s*([^;}]+)/g)].map(([, value]) => value.trim());

  it("sets every font-family to Geist", () => {
    expect(families.length).toBeGreaterThan(0);
    for (const family of families) expect(family).toBe("var(--font-geist)");
  });

  it("names no serif, Inter or Garamond family anywhere", () => {
    expect(CSS).not.toMatch(OLD_FAMILY);
    expect(CSS).not.toMatch(/--font-(?!geist\b)[\w-]+/);
  });

  it("keeps the family in print", () => {
    const print = printBlock(CSS);
    expect(print).not.toMatch(/font-family|font\s*:/);
  });
});

const LINK = "https://letters.example/l/k7q2m9x4p1";

const CARD: CardContent = {
  title: "Letter card",
  opens: "Opens 30 October 2026",
  qr: qrPath(encodeQr(LINK, "M")),
  hint: "Scan the code on or after that date.",
  link: LINK,
};

/** A canvas that records every font it is given. */
function fakeCanvas(fonts: string[]) {
  let font = "";
  const ctx = {
    get font() {
      return font;
    },
    set font(value: string) {
      font = value;
      fonts.push(value);
    },
    letterSpacing: "",
    fillStyle: "",
    textBaseline: "",
    measureText: (text: string) => ({ width: text.length * 8 }),
    setTransform: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
  };
  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toBlob: (done: (made: Blob | null) => void) => done(new Blob(["png"])),
  };
}

class FakePath {
  constructor(readonly d: string) {}
}

beforeEach(() => vi.stubGlobal("Path2D", FakePath));
afterEach(() => vi.unstubAllGlobals());

describe("saveCardImage fonts", () => {
  it("loads Geist at 400 and 500 only and paints with the family it is given", async () => {
    const fonts: string[] = [];
    const loadFont = vi.fn(async (font: string): Promise<unknown> => [font]);
    const env: CardImageEnv = {
      newCanvas: () => fakeCanvas(fonts) as unknown as HTMLCanvasElement,
      loadFont,
      loadRenderer: async () => {
        throw new Error("not used");
      },
      loadPicture: async () => ({}) as CanvasImageSource,
      saveBlob: vi.fn(),
    };

    const family = '"geist_x", "geist_x Fallback"';
    await saveCardImage(CARD, "a.png", family, env);

    expect(loadFont.mock.calls.map(([font]) => font).sort()).toEqual([
      '400 16px "geist_x"',
      '500 16px "geist_x"',
    ]);

    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) {
      expect(font).toMatch(/^(400|500) \d+px "geist_x", "geist_x Fallback"$/);
      expect(font).not.toMatch(OLD_FAMILY);
    }
  });
});
