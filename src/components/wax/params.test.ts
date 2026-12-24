import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { isEnvelopeHash, MOTIFS, params, type WaxParams } from "./params";

const vectors = JSON.parse(
  readFileSync(
    join(process.cwd(), ".kiro/specs/22-one-of-a-kind/wax/params.json"),
    "utf8",
  ),
) as Record<string, WaxParams>;
const entries = Object.entries(vectors);

const VALID = "0123456789abcdef".repeat(4);

describe("params: the reference test vectors", () => {
  it("has 24 vectors that cover all six motifs", () => {
    expect(entries).toHaveLength(24);
    expect(new Set(entries.map(([, p]) => p.motif))).toEqual(new Set(MOTIFS));
  });

  it.each(entries)("matches the reference for %s", (hash, expected) => {
    expect(params(hash)).toEqual(expected);
  });

  it("reads grain as an unsigned big-endian number", () => {
    const withGrain = (hex: string) => "0".repeat(44) + hex + "0".repeat(12);
    expect(params(withGrain("ffffffff"))?.grain).toBe(4294967295);
    expect(params(withGrain("80000001"))?.grain).toBe(2147483649);
    expect(params(withGrain("00000100"))?.grain).toBe(256);
  });
});

describe("params: an invalid hash", () => {
  const invalid: [string, unknown][] = [
    ["empty", ""],
    ["undefined", undefined],
    ["null", null],
    ["one character short", VALID.slice(1)],
    ["one character long", VALID + "0"],
    ["uppercase", VALID.toUpperCase()],
    ["one uppercase character", VALID.slice(0, -1) + "F"],
    ["not hex", VALID.slice(0, -1) + "g"],
    ["a 0x prefix", "0x" + VALID.slice(2)],
    ["a trailing newline", VALID + "\n"],
    ["a trailing newline in 64 characters", VALID.slice(1) + "\n"],
    ["an array holding a valid hash", [VALID]],
  ];

  it.each(invalid)("gives null, never a pattern: %s", (_, value) => {
    expect(isEnvelopeHash(value)).toBe(false);
    expect(params(value as string)).toBeNull();
  });

  it("accepts 64 lowercase hex characters", () => {
    expect(isEnvelopeHash(VALID)).toBe(true);
    expect(params(VALID)).not.toBeNull();
  });
});

describe("params.ts source", () => {
  it("uses no Math, no randomness, no clock and no imports", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/wax/params.ts"),
      "utf8",
    );
    // Math covers sin, cos and random, however they are reached.
    expect(source).not.toMatch(/\bMath\b/);
    expect(source).not.toMatch(/\b(?:a?(?:sin|cos|tan)h?|atan2)\b/);
    expect(source).not.toMatch(/\b(?:random|getRandomValues|crypto)\b/i);
    expect(source).not.toMatch(/\b(?:Date|performance|Temporal)\b/);
    expect(source).not.toMatch(/^\s*import\b|\brequire\(|\bimport\(/m);
  });
});
