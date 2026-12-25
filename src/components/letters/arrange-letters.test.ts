import { afterEach, describe, expect, it, vi } from "vitest";

import { arrangeLetters, type ArrangeableLetter } from "./arrange-letters";

const NOW = "2027-06-15T12:00:00.000Z";

function letter(
  letterId: string,
  opensAt: string,
  sealedAt = "2026-06-15T12:00:00.000Z",
): ArrangeableLetter {
  return { letterId, opensAt, sealedAt };
}

/** The arrangement as IDs, with a star on each ready letter in the grid. */
function shape(letters: ArrangeableLetter[], now = NOW) {
  const { featured, grid } = arrangeLetters(now, letters);
  return {
    featured: featured?.letterId ?? null,
    grid: grid.map((item) => item.letter.letterId + (item.ready ? "*" : "")),
  };
}

const MIXED = [
  letter("sealed-late", "2031-05-03T00:00:00.000Z"),
  letter("ready-old", "2027-01-01T00:00:00.000Z"),
  letter("sealed-soon", "2027-06-16T00:00:00.000Z"),
  letter("ready-new", "2027-06-15T00:00:00.000Z"),
  letter("ready-mid", "2027-03-01T00:00:00.000Z"),
];

const MIXED_SHAPE = {
  featured: "ready-new",
  grid: ["ready-mid*", "ready-old*", "sealed-soon", "sealed-late"],
};

afterEach(() => {
  vi.useRealTimers();
});

describe("arrangeLetters", () => {
  it("features the latest ready letter, then other ready ones, then sealed ones soonest first", () => {
    expect(shape(MIXED)).toEqual(MIXED_SHAPE);
  });

  it("treats a letter as ready exactly at its opening time, and not 1 ms before", () => {
    const only = [letter("a", NOW)];
    expect(shape(only)).toEqual({ featured: "a", grid: [] });
    expect(shape(only, "2027-06-15T11:59:59.999Z")).toEqual({ featured: null, grid: ["a"] });
    expect(shape(only, "2027-06-15T12:00:00.001Z")).toEqual({ featured: "a", grid: [] });
  });

  it("features nothing when no letter is ready", () => {
    expect(
      shape([
        letter("later", "2029-01-01T00:00:00.000Z"),
        letter("sooner", "2028-01-01T00:00:00.000Z"),
      ]),
    ).toEqual({ featured: null, grid: ["sooner", "later"] });
  });

  it("handles only ready letters, and no letters", () => {
    expect(
      shape([
        letter("older", "2027-01-01T00:00:00.000Z"),
        letter("newer", "2027-02-01T00:00:00.000Z"),
      ]),
    ).toEqual({ featured: "newer", grid: ["older*"] });
    expect(shape([])).toEqual({ featured: null, grid: [] });
  });

  it.each(["2020-01-01T00:00:00.000Z", "2040-01-01T00:00:00.000Z"])(
    "ignores a device clock that says %s",
    (deviceNow) => {
      vi.useFakeTimers({ now: new Date(deviceNow) });
      expect(shape(MIXED)).toEqual(MIXED_SHAPE);
    },
  );

  it("settles equal opening times the same way for any input order", () => {
    for (const opensAt of ["2027-06-01T00:00:00.000Z", "2028-06-01T00:00:00.000Z"]) {
      const a = letter("a", opensAt, "2026-01-01T00:00:00.000Z");
      const b = letter("b", opensAt, "2026-01-01T00:00:00.000Z");
      const c = letter("c", opensAt, "2026-02-01T00:00:00.000Z");
      const first = shape([a, b, c]);
      expect(shape([c, b, a])).toEqual(first);
      expect(shape([b, a, c])).toEqual(first);
      const order = [first.featured, ...first.grid].filter((id) => id !== null);
      expect(order.map((id) => id.replace("*", ""))).toEqual(["c", "a", "b"]);
    }
  });

  it("does not change its input", () => {
    const input = Object.freeze([...MIXED]) as ArrangeableLetter[];
    shape(input);
    expect(input).toEqual(MIXED);
  });
});
