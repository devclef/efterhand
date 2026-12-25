import { describe, expect, it } from "vitest";

import { envelopeLook } from "./envelope-look";

describe("envelopeLook", () => {
  it("reads the sealing instant and the wax of a format 3 header", () => {
    expect(
      envelopeLook({ formatVersion: 3, sealedAt: "2026-10-30T14:02:11.000Z", wax: "blue" }),
    ).toEqual({ sealedAt: "2026-10-30T14:02:11.000Z", wax: "blue" });
  });

  it("gives no wax for a format 1 or 2 header", () => {
    expect(envelopeLook({ formatVersion: 1, sealedAt: "2026-10-30T14:02:11.000Z" })).toEqual({
      sealedAt: "2026-10-30T14:02:11.000Z",
      wax: null,
    });
  });

  it("ignores values that are not a date or one of the six colours", () => {
    expect(envelopeLook({ sealedAt: "soon", wax: "purple" })).toEqual({
      sealedAt: undefined,
      wax: null,
    });
    expect(envelopeLook({ sealedAt: 5, wax: 1 })).toEqual({ sealedAt: undefined, wax: null });
  });

  it("reads nothing from something that is not an object", () => {
    for (const value of [null, undefined, "x", 3, true]) {
      expect(envelopeLook(value)).toEqual({ sealedAt: undefined, wax: null });
    }
  });
});
