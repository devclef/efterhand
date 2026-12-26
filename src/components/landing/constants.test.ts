// Landing hero, Constants table
//
// Pins the landing constants to design.md "Constants".

import { describe, expect, it } from "vitest";

import * as C from "./constants";

describe("landing constants", () => {
  it("holds the design values", () => {
    expect(C.PHONE_BELOW_PX).toBe(600);
    expect(C.LANDING_GHOST_PHONE_MAX_PX).toBe(190);
    expect(C.DEAD_SPACE_MAX_PX).toBe(64);
    expect(C.TOUCH_TARGET_MIN_PX).toBe(44);
    expect(C.LANDING_WIDE_MIN_PX).toBe(1920);
  });

  it("holds the landing seal hash, which belongs to no letter", () => {
    expect(C.LANDING_SEAL_HASH).toBe(
      "f7023f7534d9709bba90be98d8df835c724e7013d40202a0cb02db103a46b2a8",
    );
  });
});
