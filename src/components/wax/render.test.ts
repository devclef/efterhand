import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MOTIFS, params, WAX_COLOURS, WAX_STATES, type Motif } from "./params";
import {
  paintWax,
  renderWax,
  renderWaxSplit,
  renderWaxSync,
  waxKey,
  workingSize,
  type WaxPixels,
  type WaxRequest,
} from "./render";

const hashes = Object.keys(
  JSON.parse(
    readFileSync(
      join(process.cwd(), ".kiro/specs/22-one-of-a-kind/wax/params.json"),
      "utf8",
    ),
  ) as object,
);
const [HASH, OTHER] = hashes;
const SMALL = 100;
const LARGE = 300;

const sealed = (over: Partial<WaxRequest> = {}): WaxRequest => ({
  hash: HASH, wax: "red", state: "sealed", size: SMALL, ...over,
});
const bytes = (request: WaxRequest) => Buffer.from(renderWaxSync(request).data);
const same = (a: WaxPixels, b: WaxPixels) =>
  Buffer.from(a.data).equals(Buffer.from(b.data));
const alphaAt = ({ size, data }: WaxPixels, x: number, y: number) =>
  data[4 * (y * size + x) + 3];

describe("workingSize", () => {
  it("is 512 above 160 CSS px and 256 up to it", () => {
    expect([1, 160, 161, 600].map(workingSize)).toEqual([256, 256, 512, 512]);
  });
});

describe("the same request gives the same bytes", () => {
  it.each([SMALL, LARGE])("twice, without the cache, at %d px", (size) => {
    const first = renderWaxSync(sealed({ size }));
    const second = renderWaxSync(sealed({ size }));
    expect(second.data).not.toBe(first.data);
    expect(same(first, second)).toBe(true);
  });

  it.each([SMALL, LARGE])("split over frames or in one go, at %d px", async (size) => {
    const split = await renderWaxSplit(sealed({ size }));
    expect(same(split, renderWaxSync(sealed({ size })))).toBe(true);
  });

  it("whatever the clock says", async () => {
    // A clock that jumps an hour at every look: each slice is a single step.
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => (now += 3_600_000));
    try {
      const split = await renderWaxSplit(sealed());
      expect(clock.mock.calls.length).toBeGreaterThan(50);
      expect(same(split, renderWaxSync(sealed()))).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });
});

describe("what changes the picture", () => {
  it("draws every hash differently", () => {
    const drawn = new Set(hashes.map((hash) => bytes(sealed({ hash })).toString("latin1")));
    expect(drawn.size).toBe(hashes.length);
  });

  it("draws each state differently", () => {
    const [blank, pressed, full] = WAX_STATES.map((state) => bytes(sealed({ state })));
    expect(blank.equals(pressed)).toBe(false);
    expect(pressed.equals(full)).toBe(false);
    expect(blank.equals(full)).toBe(false);
  });

  it("draws all six colours, each with its own bytes", () => {
    const drawn = new Set(WAX_COLOURS.map((wax) => bytes(sealed({ wax })).toString("latin1")));
    expect(drawn.size).toBe(6);
  });

  it.each(MOTIFS)("raises a %s inside the recess", (motif: Motif) => {
    const hash = hashes.find((h) => params(h)!.motif === motif)!;
    const full = renderWaxSync(sealed({ hash }));
    const plain = renderWaxSync(sealed({ hash, state: "pressed" }));
    // Count changed pixels between the centre mark and the beads.
    let changed = 0;
    for (let y = 0; y < full.size; y++) {
      for (let x = 0; x < full.size; x++) {
        const r = Math.hypot(x - 127.5, y - 127.5) * 4;
        const i = 4 * (y * full.size + x);
        if (r > 60 && r < 230 && Math.abs(full.data[i] - plain.data[i]) > 8) changed++;
      }
    }
    expect(changed).toBeGreaterThan(1000);
  });
});

describe("without a valid hash", () => {
  const invalid = [undefined, null, "", HASH.toUpperCase(), HASH.slice(1), "g".repeat(64)];

  it.each(invalid)("sealed is the pressed state: %s", (hash) => {
    const pressed = bytes(sealed({ hash: undefined, state: "pressed" }));
    expect(bytes(sealed({ hash })).equals(pressed)).toBe(true);
  });

  it("blank and pressed still draw, each in its own way", () => {
    const blank = renderWaxSync(sealed({ hash: null, state: "blank" }));
    const pressed = renderWaxSync(sealed({ hash: null, state: "pressed" }));
    expect(alphaAt(blank, 128, 128)).toBe(255);
    expect(same(blank, pressed)).toBe(false);
  });
});

describe("the edge", () => {
  it.each([SMALL, LARGE])("has clear corners and a solid middle at %d px", (size) => {
    for (const state of WAX_STATES) {
      const picture = renderWaxSync(sealed({ size, state }));
      const last = picture.size - 1;
      const middle = picture.size / 2;
      expect(picture.data).toHaveLength(4 * picture.size ** 2);
      for (const [x, y] of [[0, 0], [last, 0], [0, last], [last, last]]) {
        expect(alphaAt(picture, x, y)).toBe(0);
      }
      expect(alphaAt(picture, middle, middle)).toBe(255);
    }
  });

  it("has the same shape and light at both sizes", () => {
    const small = renderWaxSync(sealed());
    const large = renderWaxSync(sealed({ size: LARGE }));
    let difference = 0;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        for (let c = 0; c < 4; c++) {
          const at = (dx: number, dy: number) =>
            large.data[4 * ((2 * y + dy) * 512 + 2 * x + dx) + c];
          const mean = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
          difference += Math.abs(mean - small.data[4 * (y * 256 + x) + c]);
        }
      }
    }
    // Out of 255, averaged over every channel of every pixel.
    expect(difference / (4 * 256 * 256)).toBeLessThan(3);
  });
});

describe("the cache", () => {
  it("has one key per hash, wax, drawn state and working size", () => {
    const keys = [
      sealed(), sealed({ hash: OTHER }), sealed({ wax: "blue" }),
      sealed({ state: "pressed" }), sealed({ size: LARGE }), sealed({ hash: null }),
    ].map(waxKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(waxKey(sealed({ size: 40 }))).toBe(waxKey(sealed({ size: 160 })));
    expect(waxKey(sealed({ hash: "nope" }))).toBe(waxKey(sealed({ hash: null, state: "pressed" })));
  });

  it("shares one render between requests made at the same time", async () => {
    const [a, b, other] = await Promise.all([
      renderWax(sealed()),
      renderWax(sealed({ size: 50 })),
      renderWax(sealed({ wax: "bone" })),
    ]);
    expect(b).toBe(a);
    expect(other).not.toBe(a);
    expect(same(a, renderWaxSync(sealed()))).toBe(true);
    expect(await renderWax(sealed())).toBe(a);
  });

  it("lets the picture used longest ago go when it is full", async () => {
    const large = (i: number) => sealed({ hash: hashes[i], size: LARGE, state: "pressed" });
    const kept = await renderWax(large(0));
    const dropped = await renderWax(large(1));
    // 16 large pictures fit. Using the first again makes the second the oldest.
    for (let i = 2; i < 16; i++) await renderWax(large(i));
    expect(await renderWax(large(0))).toBe(kept);
    await renderWax(large(16));
    expect(await renderWax(large(0))).toBe(kept);
    expect(await renderWax(large(1))).not.toBe(dropped);
  });
});

describe("in a browser", () => {
  let frames = 0;
  beforeEach(() => {
    frames = 0;
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("requestAnimationFrame", (draw: () => void) => {
      frames++;
      setTimeout(draw, 0);
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("waits for an animation frame before it starts", async () => {
    await renderWaxSplit(sealed());
    expect(frames).toBeGreaterThan(0);
  });

  it("does not wait for frames in a hidden tab, where none come", async () => {
    vi.stubGlobal("document", { hidden: true });
    await renderWaxSplit(sealed());
    expect(frames).toBe(0);
  });

  it("puts the pixels on the canvas at the working size", () => {
    const putImageData = vi.fn();
    class FakeImageData {
      constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
    }
    vi.stubGlobal("ImageData", FakeImageData);
    const canvas = { width: 0, height: 0, getContext: () => ({ putImageData }) };
    const pixels = renderWaxSync(sealed());
    paintWax(canvas as unknown as HTMLCanvasElement, pixels);
    expect([canvas.width, canvas.height]).toEqual([256, 256]);
    expect(putImageData).toHaveBeenCalledWith(new FakeImageData(pixels.data, 256, 256), 0, 0);
  });
});

describe("render.ts source", () => {
  it("uses no randomness but its seeded generator, and no date", () => {
    const source = readFileSync(join(process.cwd(), "src/components/wax/render.ts"), "utf8");
    expect(source).not.toMatch(/Math\s*(?:\.|\?\.|\[)\s*["'`]?random/);
    expect(source).not.toMatch(/\b(?:getRandomValues|crypto|Date|Temporal)\b/);
  });
});
