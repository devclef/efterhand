// Unit tests for the draft rules: the draft lifetime and `draftIsFresh`.

import { describe, expect, it } from "vitest";
import {
  DRAFT_CAP,
  DRAFT_LIFETIME_MS,
  PREPARE_ID_ATTEMPTS,
  PREPARE_LOCK_KEY,
  draftIsFresh,
} from "./draft-rules";
import { SEAL_LOCK_KEY } from "./seal-lock";

const base = new Date("2026-11-01T12:00:00.000Z").getTime();
const at = (ms: number) => new Date(base + ms);

describe("draft rule constants", () => {
  it("keeps a draft for 10 minutes", () => {
    expect(DRAFT_LIFETIME_MS).toBe(600_000);
  });

  it("keeps the cap and attempt values", () => {
    expect(DRAFT_CAP).toBe(1_000);
    expect(PREPARE_ID_ATTEMPTS).toBe(3);
  });

  it("uses a prepare lock key that differs from the seal lock key", () => {
    expect(PREPARE_LOCK_KEY).toBe(70601);
    expect(SEAL_LOCK_KEY).toBe(70602);
    expect(PREPARE_LOCK_KEY).not.toBe(SEAL_LOCK_KEY);
  });
});

describe("draftIsFresh", () => {
  it("is true at age 0", () => {
    expect(draftIsFresh(at(0), at(0))).toBe(true);
  });

  it("is true 1 ms before the lifetime ends", () => {
    expect(draftIsFresh(at(0), at(DRAFT_LIFETIME_MS - 1))).toBe(true);
  });

  it("is false at exactly the lifetime (strict bound)", () => {
    expect(draftIsFresh(at(0), at(DRAFT_LIFETIME_MS))).toBe(false);
  });

  it("is false long after the lifetime", () => {
    expect(draftIsFresh(at(0), at(DRAFT_LIFETIME_MS * 10))).toBe(false);
  });

  it("is false when the draft was created after now", () => {
    expect(draftIsFresh(at(1), at(0))).toBe(false);
  });
});
