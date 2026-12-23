// Feature: 06-lock-and-unlock, Property 14: Seal times follow the offset formula
// (design.md, Correctness Properties; R15.5).

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import { computeSealTimes } from "./clock";

const MS_RANGE = { min: 0, max: 4_102_444_800_000 }; // up to 2100-01-01 UTC

const isMillisecondZ = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value);

// Feature: 06-lock-and-unlock, Property 14: Seal times follow the offset formula
describe("Property 14: seal times follow the offset formula", () => {
  it("sets sealedAt = clock reading + (serverNow - arrival)", async () => {
    await fc.assert(
      fc.property(
        fc.integer(MS_RANGE),
        fc.integer(MS_RANGE),
        fc.integer({ min: 0, max: 3_600_000 }),
        (serverNowMs, arrivedMs, laterDeltaMs) => {
          const serverNow = new Date(serverNowMs).toISOString();
          const nowMs = arrivedMs + laterDeltaMs;

          const times = computeSealTimes({ serverNow, arrivedMs, nowMs });

          const expectedOffset = serverNowMs - arrivedMs;
          const expectedSealed = nowMs + expectedOffset;
          expect(times.offsetMs).toBe(expectedOffset);
          expect(times.sealedAt).toBe(new Date(expectedSealed).toISOString());
          expect(isMillisecondZ(times.sealedAt)).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("gives the server's time and the offset for a clock 500 ms behind", () => {
    const times = computeSealTimes({
      serverNow: "2026-11-02T10:00:00.000Z",
      arrivedMs: Date.parse("2026-11-02T09:59:59.500Z"),
      nowMs: Date.parse("2026-11-02T09:59:59.500Z"),
    });
    expect(times.sealedAt).toBe("2026-11-02T10:00:00.000Z");
    expect(times.offsetMs).toBe(500);
  });
});
