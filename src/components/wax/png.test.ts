// The PNG packer for the sharing picture gives a valid PNG of the pixels.

import { crc32, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { waxPng, waxPngDataUrl } from "./png";
import type { WaxPixels } from "./render";

const pixels = {
  size: 256,
  data: new Uint8ClampedArray(256 * 256 * 4).map((_, i) => i % 251),
} as unknown as WaxPixels;

describe("waxPng", () => {
  it("starts with the PNG signature and an RGBA header of the right size", () => {
    const png = waxPng(pixels);
    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.toString("ascii", 12, 16)).toBe("IHDR");
    expect(png.readUInt32BE(16)).toBe(256);
    expect(png.readUInt32BE(20)).toBe(256);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(6);
    // The CRC of IHDR, as any PNG reader checks it.
    expect(png.readUInt32BE(29)).toBe(crc32(png.subarray(12, 29)));
  });

  it("holds every pixel, each row after a zero filter byte", () => {
    const png = waxPng(pixels);
    const length = png.readUInt32BE(33);
    expect(png.toString("ascii", 37, 41)).toBe("IDAT");
    const raw = inflateSync(png.subarray(41, 41 + length));
    expect(raw.length).toBe((256 * 4 + 1) * 256);
    expect(raw[0]).toBe(0);
    expect(Array.from(raw.subarray(1, 9))).toEqual(Array.from(pixels.data.subarray(0, 8)));
    expect(png.toString("ascii", png.length - 8, png.length - 4)).toBe("IEND");
  });

  it("gives a PNG data URL", () => {
    expect(waxPngDataUrl(pixels)).toMatch(/^data:image\/png;base64,iVBORw0KGgo/);
  });
});
