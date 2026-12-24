import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { WAX_COLOURS, headerV3Schema } from "./header";
import {
  WAX_COLOURS as waxFromBarrel,
  headerV3Schema as headerV3FromBarrel,
} from "../index";

const here = dirname(fileURLToPath(import.meta.url));

function readGolden(name: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(join(here, "..", "__fixtures__", name), "utf8"),
  ) as Record<string, unknown>;
}

// The v1 golden header (one backup wrap) turned into a v3 header.
const goldenV1 = readGolden("golden-v1-envelope.json") as {
  wrappedDeks: Record<string, unknown>[];
} & Record<string, unknown>;

const validHeaderV3 = {
  ...goldenV1,
  formatVersion: 3,
  wax: "red",
};

// The same header with a passkey wrap and the three passkey fields. The bytes
// are clearly fake: only their lengths matter to the schema.
const validPasskeyHeaderV3 = {
  ...validHeaderV3,
  wax: "bone",
  wrappedDeks: [
    ...goldenV1.wrappedDeks,
    { factor: "passkey", nonce: "A".repeat(16), wrappedKey: "A".repeat(64) },
  ],
  rpId: "localhost",
  credentialId: "AAAA",
  prfSalt: "A".repeat(43),
};

function firstIssuePath(value: unknown): PropertyKey[] | undefined {
  const result = headerV3Schema.safeParse(value);
  return result.success ? undefined : result.error.issues[0].path;
}

describe("headerV3Schema", () => {
  it("has exactly the six wax colours, in the design's order", () => {
    expect(WAX_COLOURS).toEqual([
      "red",
      "blue",
      "green",
      "ochre",
      "grey",
      "bone",
    ]);
  });

  it("is exported from the seal-format barrel", () => {
    expect(headerV3FromBarrel).toBe(headerV3Schema);
    expect(waxFromBarrel).toBe(WAX_COLOURS);
  });

  it("accepts a v3 header with each wax colour", () => {
    for (const wax of WAX_COLOURS) {
      expect(headerV3Schema.safeParse({ ...validHeaderV3, wax }).success).toBe(
        true,
      );
    }
  });

  it("accepts a v3 header with a passkey wrap", () => {
    expect(headerV3Schema.safeParse(validPasskeyHeaderV3).success).toBe(true);
  });

  it("rejects a header without wax, and names its path", () => {
    const { wax, ...rest } = validHeaderV3;
    void wax;
    expect(firstIssuePath(rest)).toEqual(["wax"]);
  });

  it("rejects an unknown wax", () => {
    for (const bad of [
      "",
      "Red",
      "RED",
      " red",
      "gray",
      "purple",
      "gold",
      null,
      0,
      ["red"],
    ]) {
      expect(firstIssuePath({ ...validHeaderV3, wax: bad })).toEqual(["wax"]);
    }
  });

  it("rejects an extra key on the header (strict object)", () => {
    for (const extra of [{ name: "x" }, { colour: "red" }, { waxColour: "red" }]) {
      expect(headerV3Schema.safeParse({ ...validHeaderV3, ...extra }).success).toBe(
        false,
      );
    }
  });

  it("rejects an extra key on a wrap (strict object)", () => {
    const bad = {
      ...validHeaderV3,
      wrappedDeks: [{ ...goldenV1.wrappedDeks[0], extra: 1 }],
    };
    expect(headerV3Schema.safeParse(bad).success).toBe(false);
  });

  it("rejects formatVersion 1 and 2", () => {
    for (const v of [1, 2]) {
      expect(firstIssuePath({ ...validHeaderV3, formatVersion: v })).toEqual([
        "formatVersion",
      ]);
    }
  });

  it("keeps the passkey-field rule of version 2", () => {
    const { rpId, ...rest } = validPasskeyHeaderV3;
    void rpId;
    expect(firstIssuePath(rest)).toEqual(["rpId"]);
  });
});
