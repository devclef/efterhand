import { describe, expect, it } from "vitest";
import { concatBytes, sameBytes, toArrayBufferView, zero } from "./bytes";

describe("toArrayBufferView", () => {
  it("copies the bytes into a fresh ArrayBuffer", () => {
    const src = new Uint8Array([1, 2, 3, 250]);
    const out = toArrayBufferView(src);
    expect(Array.from(out)).toEqual([1, 2, 3, 250]);
    expect(out.buffer).toBeInstanceOf(ArrayBuffer);
    expect(out.buffer).not.toBe(src.buffer);
    expect(out.byteOffset).toBe(0);
    expect(out.buffer.byteLength).toBe(4);
  });

  it("does not alias the source", () => {
    const src = new Uint8Array([9, 8, 7]);
    const out = toArrayBufferView(src);
    src[0] = 0;
    out[1] = 0;
    expect(Array.from(out)).toEqual([9, 0, 7]);
    expect(Array.from(src)).toEqual([0, 8, 7]);
  });

  it("copies only the view's window of a larger buffer", () => {
    const backing = new Uint8Array([10, 11, 12, 13, 14]);
    const window = backing.subarray(1, 4);
    const out = toArrayBufferView(window);
    expect(Array.from(out)).toEqual([11, 12, 13]);
    expect(out.buffer.byteLength).toBe(3);
  });

  it("handles an empty array", () => {
    const out = toArrayBufferView(new Uint8Array(0));
    expect(out.length).toBe(0);
    expect(out.buffer).toBeInstanceOf(ArrayBuffer);
  });
});

describe("concatBytes", () => {
  it("returns an empty array for no parts", () => {
    const out = concatBytes();
    expect(out.length).toBe(0);
    expect(out.buffer).toBeInstanceOf(ArrayBuffer);
  });

  it("returns empty for empty parts", () => {
    expect(concatBytes(new Uint8Array(0), new Uint8Array(0)).length).toBe(0);
  });

  it("copies a single part without aliasing it", () => {
    const a = new Uint8Array([1, 2, 3]);
    const out = concatBytes(a);
    expect(Array.from(out)).toEqual([1, 2, 3]);
    expect(out.buffer).not.toBe(a.buffer);
    a[0] = 99;
    expect(out[0]).toBe(1);
  });

  it("joins several parts in order", () => {
    const out = concatBytes(
      new Uint8Array([0x01]),
      new Uint8Array(0),
      new Uint8Array([0x02, 0x03]),
      new Uint8Array([0xff]),
    );
    expect(Array.from(out)).toEqual([0x01, 0x02, 0x03, 0xff]);
  });

  it("joins letterId and an ASCII factor name (known answer)", () => {
    const out = concatBytes(new Uint8Array([0xab, 0xcd]), new TextEncoder().encode("backup"));
    expect(Array.from(out)).toEqual([0xab, 0xcd, 0x62, 0x61, 0x63, 0x6b, 0x75, 0x70]);
  });

  it("does not mutate its inputs", () => {
    const a = new Uint8Array([5, 6]);
    const b = new Uint8Array([7]);
    concatBytes(a, b);
    expect(Array.from(a)).toEqual([5, 6]);
    expect(Array.from(b)).toEqual([7]);
  });
});

describe("zero", () => {
  it("fills every byte with 0", () => {
    const bytes = new Uint8Array([1, 255, 128, 7]);
    zero(bytes);
    expect(Array.from(bytes)).toEqual([0, 0, 0, 0]);
  });

  it("zeroes only the view's window", () => {
    const backing = new Uint8Array([1, 2, 3, 4]);
    zero(backing.subarray(1, 3));
    expect(Array.from(backing)).toEqual([1, 0, 0, 4]);
  });

  it("accepts an empty array", () => {
    expect(() => zero(new Uint8Array(0))).not.toThrow();
  });
});

describe("sameBytes", () => {
  it("is true for equal arrays", () => {
    expect(sameBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
  });

  it("is true for two empty arrays", () => {
    expect(sameBytes(new Uint8Array(0), new Uint8Array(0))).toBe(true);
  });

  it("is false when any byte differs", () => {
    expect(sameBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))).toBe(false);
    expect(sameBytes(new Uint8Array([0, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(false);
  });

  it("is false for different lengths", () => {
    expect(sameBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3]))).toBe(false);
    expect(sameBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2]))).toBe(false);
    expect(sameBytes(new Uint8Array(0), new Uint8Array([0]))).toBe(false);
  });
});
