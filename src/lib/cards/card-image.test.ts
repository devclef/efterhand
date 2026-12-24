// The saved picture of both cards. The layout is arithmetic, so it runs here with
// a stand-in for text widths. The painter runs against a canvas that records what
// it is asked to draw.

import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WaxRequest } from "@/components/wax/render";
import { BRAND } from "@/lib/brand";
import { formatFingerprint } from "@/lib/seal-format";

import {
  CARD_PADDING,
  CARD_SCALE,
  CARD_WIDTH,
  cardImageFileName,
  layoutCard,
  paintCard,
  saveCardImage,
  wrapText,
  type Box,
  type CardContent,
  type CardImageEnv,
  type CardLayout,
  type Measure,
} from "./card-image";
import { encodeQr } from "./qr/encode";
import { readBack } from "./qr/test-support";
import { DEFAULT_QUIET_ZONE, qrPath } from "./qr-svg";

const LINK = "https://letters.example/l/k7q2m9x4p1";
const HASH = "0123456789abcdef".repeat(4);
const KEY_LINES = ["3ABC DEFG HJKM", "NPQR STVW XYZ0 12A"];
const KEY_URL = `${LINK}#k=${KEY_LINES.join("").replace(/ /g, "")}`;

/** Wider than Geist, so a real card has more room than these. */
const measure: Measure = (text, style) =>
  [...text].length * style.size * (0.62 + style.tracking);

function letterCard(more: Partial<CardContent> = {}): CardContent {
  return {
    title: "Letter card",
    opens: "Opens 30 October 2026",
    qr: qrPath(encodeQr(LINK, "M")),
    hint: "Scan the code on or after that date. This card holds no key, so it is safe to keep anywhere.",
    link: LINK,
    fingerprint: { label: "Fingerprint at sealing", text: formatFingerprint(HASH) as string },
    wax: { hash: HASH, colour: "green" },
    ...more,
  };
}

function keyCard(more: Partial<CardContent> = {}): CardContent {
  return {
    title: "Backup key card",
    opens: "Opens the letter on its own after 30 October 2026",
    qr: qrPath(encodeQr(KEY_URL, "M")),
    keyLines: KEY_LINES,
    hint: "Keep it like a house key. Anyone who holds this card can open the letter.",
    link: LINK,
    ...more,
  };
}

const textOf = (layout: CardLayout) => layout.lines.map(({ text }) => text);

function boxesOf({ lines, qr, wax }: CardLayout): Box[] {
  return [...lines, qr, ...(wax ? [wax] : [])];
}

const apart = (a: Box, b: Box) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x ||
  a.y + a.height <= b.y + 1e-6 || b.y + b.height <= a.y + 1e-6;

function expectTidy(layout: CardLayout): void {
  const boxes = boxesOf(layout);
  for (const [i, box] of boxes.entries()) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(CARD_PADDING);
    expect(box.x + box.width).toBeLessThanOrEqual(CARD_WIDTH - CARD_PADDING + 1e-6);
    expect(box.y + box.height).toBeLessThanOrEqual(layout.height - CARD_PADDING + 1e-6);
    for (const other of boxes.slice(i + 1)) expect(apart(box, other)).toBe(true);
  }
}

describe("wrapText", () => {
  const width = (text: string) => text.length;

  it("breaks at spaces, and inside a word that is too wide alone", () => {
    expect(wrapText("one two three", 7, width)).toEqual(["one two", "three"]);
    expect(wrapText("go abcdefghij", 4, width)).toEqual(["go", "abcd", "efgh", "ij"]);
    expect(wrapText("", 4, width)).toEqual([]);
  });
});

describe("layoutCard", () => {
  it.each([
    ["letter card", letterCard()],
    ["backup key card", keyCard()],
  ])("keeps everything on the %s inside it and apart", (_name, content) => {
    expectTidy(layoutCard(content, measure));
  });

  it("wraps long links without losing a character", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 90 }), (length) => {
        const link = `https://${"a".repeat(length)}.example/l/${"b".repeat(22)}`;
        const layout = layoutCard(letterCard({ link, qr: qrPath(encodeQr(link, "M")) }), measure);
        expectTidy(layout);
        expect(textOf(layout).join("")).toContain(link);
      }),
      { numRuns: 40 },
    );
  });

  it("has the letter card's words in the order of the page, and no key", () => {
    const content = letterCard();
    const text = textOf(layoutCard(content, measure)).join(" ");
    expect(text).toBe(
      [content.title, content.opens, content.hint, LINK, content.fingerprint?.label, content.fingerprint?.text].join(" "),
    );
    expect(text).not.toContain("#k=");
  });

  it("has the key between the code and the hint, on its own two lines", () => {
    const content = keyCard();
    const layout = layoutCard(content, measure);
    expect(textOf(layout).join(" ")).toBe(
      [content.title, content.opens, ...KEY_LINES, content.hint, LINK].join(" "),
    );
    const first = layout.lines.find(({ text }) => text === KEY_LINES[0]);
    expect(first?.y).toBeGreaterThanOrEqual(layout.qr.y + layout.qr.height);
    expect(layout.wax).toBeNull();
  });

  // The Reveal shows formatFingerprint(hash) as it is.
  it("draws the same 16 groups the Reveal shows for the same hash", () => {
    const hex = fc.constantFrom(..."0123456789abcdef");
    fc.assert(
      fc.property(fc.array(hex, { minLength: 64, maxLength: 64 }), (characters) => {
        const text = formatFingerprint(characters.join("")) as string;
        const content = letterCard({ fingerprint: { label: "Fingerprint at sealing", text } });
        const lines = textOf(layoutCard(content, measure));
        const drawn = lines.slice(lines.indexOf("Fingerprint at sealing") + 1).join(" ");
        expect(drawn).toBe(text);
        expect(drawn.split(" ")).toHaveLength(16);
      }),
      { numRuns: 100 },
    );
  });

  it.each([LINK, KEY_URL, `https://${"a".repeat(60)}.example/l/${"b".repeat(22)}`])(
    "puts every square of the code on whole pixels, with its white border: %s",
    (url) => {
      const { size } = encodeQr(url, "M");
      const { qr } = layoutCard(letterCard({ qr: qrPath(encodeQr(url, "M")) }), measure);
      for (const value of [qr.x, qr.y, qr.module]) expect(value * CARD_SCALE).toSatisfy(Number.isInteger);
      expect(qr.module * CARD_SCALE).toBeGreaterThanOrEqual(4);
      expect(qr.width).toBe((size + 2 * DEFAULT_QUIET_ZONE) * qr.module);
    },
  );

  it("uses 16 px or more and the two weights", () => {
    for (const content of [letterCard(), keyCard()]) {
      for (const { style } of layoutCard(content, measure).lines) {
        expect(style.size).toBeGreaterThanOrEqual(16);
        expect([400, 500]).toContain(style.weight);
      }
    }
  });
});

/** A canvas that records its calls, and what each was drawn with. */
function fakeCanvas(blob: Blob | null = new Blob(["png"])) {
  const texts: Array<{ text: string; font: string; colour: string }> = [];
  const ctx = {
    font: "",
    letterSpacing: "",
    fillStyle: "",
    measureText: (text: string) => ({ width: text.length * 8 }),
    setTransform: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fill: vi.fn(),
    fillText(text: string) {
      texts.push({ text, font: this.font, colour: this.fillStyle });
    },
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx as typeof ctx | null,
    toBlob: vi.fn<(done: (made: Blob | null) => void, type: string) => void>((done) => done(blob)),
  };
  return { canvas, ctx, texts };
}

class FakePath {
  constructor(readonly d: string) {}
}

beforeEach(() => vi.stubGlobal("Path2D", FakePath));
afterEach(() => vi.unstubAllGlobals());

function pathOf({ ctx }: ReturnType<typeof fakeCanvas>): string {
  expect(ctx.fill).toHaveBeenCalledTimes(1);
  return (ctx.fill.mock.calls[0] as unknown as [FakePath])[0].d;
}

/** Reads the painted path back as a scanner would. */
function scan(d: string, side: number): string {
  const size = side - 2 * DEFAULT_QUIET_ZONE;
  const grid = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < Number(w); i++) {
      grid[Number(y) - DEFAULT_QUIET_ZONE][Number(x) - DEFAULT_QUIET_ZONE + i] = true;
    }
  }
  return readBack(grid);
}

describe("paintCard", () => {
  it("paints a white card first, then literal dark colours in the page's font", () => {
    const fake = fakeCanvas();
    const layout = layoutCard(letterCard(), measure);
    paintCard(fake.ctx as unknown as CanvasRenderingContext2D, layout, "geist_x, Arial", null);
    expect(fake.ctx.fillRect).toHaveBeenCalledWith(0, 0, layout.width, layout.height);
    expect(fake.texts.map(({ text }) => text)).toEqual(textOf(layout));
    for (const { font, colour } of fake.texts) {
      expect(font).toMatch(/^(400|500) \d+px geist_x, Arial$/);
      expect(["#17181a", "#55585e"]).toContain(colour);
    }
    expect(fake.ctx.drawImage).not.toHaveBeenCalled();
  });
});

/** `saveCardImage` with fakes for the browser. The card is the last canvas made. */
function setUp(more: Partial<CardImageEnv> = {}, blob?: Blob | null) {
  const canvases: ReturnType<typeof fakeCanvas>[] = [];
  const requests: WaxRequest[] = [];
  const env = {
    newCanvas: () => {
      const fake = fakeCanvas(blob);
      canvases.push(fake);
      return fake.canvas as unknown as HTMLCanvasElement;
    },
    loadFont: async (): Promise<unknown> => [],
    loadRenderer: async () => ({
      renderWax: async (request: WaxRequest) => {
        requests.push(request);
        return { size: 256 as const, data: new Uint8ClampedArray(4) };
      },
      paintWax: vi.fn(),
    }),
    loadPicture: vi.fn(async (src: string) => ({ src }) as unknown as CanvasImageSource),
    saveBlob: vi.fn(),
    ...more,
  };
  return { env, canvases, requests, card: () => canvases[canvases.length - 1] };
}

describe("saveCardImage", () => {
  it("saves the letter card with its own link, wax hash and colour", async () => {
    const run = setUp();
    const content = letterCard();
    await saveCardImage(content, "a.png", '"geist_x", "geist_x Fallback"', run.env);

    expect(run.requests).toEqual([{ hash: HASH, wax: "green", state: "sealed", size: 88 }]);
    const { ctx, canvas, texts } = run.card();
    expect(ctx.drawImage.mock.calls[0][0]).toBe(run.canvases[0].canvas);
    expect(run.canvases).toHaveLength(2);
    expect(scan(pathOf(run.card()), content.qr.side)).toBe(LINK);
    expect(texts.map(({ text }) => text)).toContain("Opens 30 October 2026");
    expect(canvas.width).toBe(CARD_WIDTH * CARD_SCALE);
    expect(canvas.toBlob.mock.calls[0][1]).toBe("image/png");
    expect(run.env.saveBlob).toHaveBeenCalledWith(expect.any(Blob), "a.png");
    expect(run.env.loadPicture).not.toHaveBeenCalled();
  });

  it("saves the backup key card with its key and no wax", async () => {
    const run = setUp();
    const content = keyCard();
    await saveCardImage(content, "b.png", "geist_x", run.env);
    expect(run.requests).toEqual([]);
    expect(run.card().ctx.drawImage).not.toHaveBeenCalled();
    expect(scan(pathOf(run.card()), content.qr.side)).toBe(KEY_URL);
    expect(run.card().texts.map(({ text }) => text)).toEqual(expect.arrayContaining(KEY_LINES));
  });

  it("waits for both weights of the page's own font before it draws", async () => {
    let arrive = () => {};
    const loadFont = vi.fn((font: string) =>
      font.startsWith("400") ? Promise.resolve() : new Promise<void>((done) => (arrive = done)),
    );
    const run = setUp({ loadFont });
    const saving = saveCardImage(keyCard(), "b.png", '"geist_x", "geist_x Fallback"', run.env);
    await new Promise((done) => setTimeout(done, 0));
    expect(loadFont.mock.calls).toEqual([['400 16px "geist_x"'], ['500 16px "geist_x"']]);
    expect(run.canvases).toHaveLength(0);
    arrive();
    await saving;
    expect(run.env.saveBlob).toHaveBeenCalledTimes(1);
  });

  it("still saves when the font does not load", async () => {
    const run = setUp({ loadFont: () => Promise.reject(new Error("no font")) });
    await saveCardImage(keyCard(), "b.png", "geist_x", run.env);
    expect(run.env.saveBlob).toHaveBeenCalledTimes(1);
  });

  it("uses the ready-made wax in the same colour when drawing fails", async () => {
    const run = setUp({ loadRenderer: () => Promise.reject(new Error("offline")) });
    await saveCardImage(letterCard(), "a.png", "geist_x", run.env);
    expect(run.env.loadPicture).toHaveBeenCalledWith("/wax/green-pressed.webp");
    expect(run.card().ctx.drawImage.mock.calls[0][0]).toEqual({ src: "/wax/green-pressed.webp" });
  });

  it("rejects without the key in the error, and saves nothing, when there is no picture", async () => {
    const run = setUp({}, null);
    const error = await saveCardImage(keyCard(), "b.png", "geist_x", run.env).catch((e: unknown) => e);
    expect(String(error)).toBe("Error: no picture");
    expect(run.env.saveBlob).not.toHaveBeenCalled();
  });

  it("clicks a download link in the page, then takes the URL back", async () => {
    vi.useFakeTimers();
    try {
      const anchor = { style: {}, click: vi.fn(), remove: vi.fn(), href: "", download: "" };
      const revoke = vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
      vi.stubGlobal("document", {
        fonts: { load: async () => [] },
        createElement: (tag: string) => (tag === "a" ? anchor : fakeCanvas().canvas),
        body: { appendChild: vi.fn() },
      });
      await saveCardImage(keyCard(), "b.png", "geist_x");
      expect(anchor).toMatchObject({ href: "blob:x", download: "b.png" });
      expect(anchor.click).toHaveBeenCalledTimes(1);
      expect(anchor.remove).toHaveBeenCalledTimes(1);
      vi.runAllTimers();
      expect(revoke).toHaveBeenCalledWith("blob:x");
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });
});

describe("cardImageFileName", () => {
  it("is the brand slug, the card and a file-safe letter id", () => {
    expect(cardImageFileName("letter-card", "abc-123/../x")).toBe(`${BRAND.fileSlug}-letter-card-abc-123x.png`);
    expect(cardImageFileName("backup-key-card", "abc")).toBe(`${BRAND.fileSlug}-backup-key-card-abc.png`);
  });
});
