// Unit tests for the shelf body schema, `shelfAllowed` and `shelfHash`.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { encodeBase64url, parseEnvelope } from "@/lib/seal-format";
import {
  SHELF_NAME_CIPHERTEXT,
  SHELF_NAME_NONCE,
  SHELF_TOKEN,
  sealedEnvelope,
  shelfBody,
} from "@/lib/letter-store/shelf.test-data";

import { shelfAllowed, shelfBodySchema, shelfHash } from "./shelf";

const ID = encodeBase64url(new Uint8Array(16).fill(3));

describe("shelfBodySchema", () => {
  it("decodes a valid shelf to its exact bytes", () => {
    const result = shelfBodySchema.safeParse(shelfBody());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.token).toEqual(SHELF_TOKEN);
    expect(result.data.nameNonce).toEqual(SHELF_NAME_NONCE);
    expect(result.data.nameCiphertext).toEqual(SHELF_NAME_CIPHERTEXT);
  });

  it.each([
    ["token", 31],
    ["token", 33],
    ["nameNonce", 11],
    ["nameNonce", 13],
    ["nameCiphertext", 271],
    ["nameCiphertext", 273],
  ])("refuses %s of %i bytes", (field, bytes) => {
    const body = shelfBody({ [field]: encodeBase64url(new Uint8Array(bytes)) });
    const result = shelfBodySchema.safeParse(body);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues[0].path).toEqual([field]);
  });

  it.each([
    ["padding", `${encodeBase64url(SHELF_TOKEN)}=`],
    ["standard base64 characters", encodeBase64url(SHELF_TOKEN).replace(/^./, "+")],
    ["non-zero trailing bits", `${encodeBase64url(SHELF_TOKEN).slice(0, -1)}B`],
    ["a number", 42],
  ])("refuses a token with %s", (_label, token) => {
    expect(shelfBodySchema.safeParse(shelfBody({ token })).success).toBe(false);
  });

  it("refuses a missing field and an unknown key", () => {
    const noToken = shelfBody();
    delete noToken.token;
    expect(shelfBodySchema.safeParse(noToken).success).toBe(false);
    expect(shelfBodySchema.safeParse(shelfBody({ name: "x" })).success).toBe(false);
  });

  it("never echoes the submitted value in an issue message", () => {
    const marked = "SHELF-MARK-91ad";
    const result = shelfBodySchema.safeParse(shelfBody({ token: marked }));
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(JSON.stringify(result.error.issues)).not.toContain(marked);
  });
});

describe("shelfAllowed", () => {
  const times = {
    letterId: ID,
    sealedAt: "2026-12-24T12:00:00.000Z",
    opensAt: "2027-04-01T00:00:00.000Z",
  };

  function header(formatVersion: 1 | 2 | 3, factors: "backup" | "passkey" | "both") {
    const parsed = parseEnvelope(sealedEnvelope({ ...times, formatVersion, factors }));
    if (!parsed.ok) throw new Error("test envelope did not parse");
    return parsed.value;
  }

  it("allows format 3 with a passkey wrap, with or without a backup wrap", () => {
    expect(shelfAllowed(header(3, "passkey"))).toBe(true);
    expect(shelfAllowed(header(3, "both"))).toBe(true);
  });

  it("refuses format 3 sealed with the backup key only", () => {
    expect(shelfAllowed(header(3, "backup"))).toBe(false);
  });

  it.each([1, 2] as const)("refuses format %i even with a passkey wrap", (v) => {
    expect(shelfAllowed(header(v, "both"))).toBe(false);
  });
});

describe("shelfHash", () => {
  it("is SHA-256 of the token bytes, 32 bytes long", () => {
    const expected = createHash("sha256").update(SHELF_TOKEN).digest();
    expect(shelfHash(SHELF_TOKEN)).toEqual(expected);
    expect(shelfHash(SHELF_TOKEN)).toHaveLength(32);
  });

  it("matches the known SHA-256 of 32 zero bytes", () => {
    expect(shelfHash(new Uint8Array(32)).toString("hex")).toBe(
      "66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925",
    );
  });
});
