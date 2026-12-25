// Turns drawn wax into a PNG data URL, for the sharing picture
// (src/app/opengraph-image.tsx). next/og draws <img> from PNG but not from a
// canvas, so the pixels from render.ts are packed here. Server-only: it uses
// node:zlib, and no page imports it.

import { deflateSync } from "node:zlib";

import type { WaxPixels } from "./render";

/** The red wax on Home: its hash in the spec's wax/assets.json. */
export const HOME_RED_HASH =
  "d2f93c6fb955d5962b5377ea7c57667e543897fcc6857ee74da0eb4ffa0d4ed5";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** An 8-bit RGBA PNG of the pixels, with no filter on any row. */
export function waxPng({ size, data }: WaxPixels): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  const rowBytes = size * 4;
  const raw = Buffer.alloc((rowBytes + 1) * size);
  for (let y = 0; y < size; y++) {
    raw.set(data.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array(0)),
  ]);
}

export function waxPngDataUrl(pixels: WaxPixels): string {
  return `data:image/png;base64,${waxPng(pixels).toString("base64")}`;
}
