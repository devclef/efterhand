import { describe, expect, it, vi } from "vitest";

import { STEP_START, startStep } from "./step-start";

describe("startStep", () => {
  it("focuses the start of the step without a scroll, then goes to the top at once", () => {
    const calls: unknown[] = [];
    const start = { focus: (options: unknown) => calls.push(["focus", options]) };
    const querySelector = vi.fn(() => start);
    startStep({ querySelector } as never, { scrollTo: ((to: unknown) => calls.push(["scroll", to])) as never });
    expect(querySelector).toHaveBeenCalledWith(STEP_START);
    expect(calls).toEqual([
      ["focus", { preventScroll: true }],
      ["scroll", { top: 0, behavior: "instant" }],
    ]);
  });

  it("still goes to the top when the step has no start", () => {
    const scrollTo = vi.fn();
    startStep({ querySelector: () => null } as never, { scrollTo });
    startStep(null, { scrollTo });
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });
});
