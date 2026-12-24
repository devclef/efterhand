import { describe, expect, it, vi } from "vitest";

import { onEscape, pressNext } from "./letter-screen-control";

describe("pressNext", () => {
  it.each([
    ["an empty letter", "", false],
    ["a blank letter", " \n", false],
    ["a letter over the limit", "a".repeat(5001), false],
    ["a letter at the limit", "🌲".repeat(5000), true],
    ["a short letter", "Hello", true],
  ])("with %s", (_, text, valid) => {
    const onNext = vi.fn();
    const onProblem = vi.fn();
    pressNext(text, { onNext, onProblem });
    expect(onNext).toHaveBeenCalledTimes(valid ? 1 : 0);
    expect(onProblem).toHaveBeenCalledTimes(valid ? 0 : 1);
  });
});

describe("onEscape", () => {
  const press = (key: string, isComposing = false) =>
    Object.assign(new Event("keydown"), { key, isComposing });

  it("closes on Escape only, and not while composing", () => {
    const target = new EventTarget();
    const close = vi.fn();
    const stop = onEscape(target, close);
    target.dispatchEvent(press("a"));
    target.dispatchEvent(press("Escape", true));
    expect(close).not.toHaveBeenCalled();
    target.dispatchEvent(press("Escape"));
    expect(close).toHaveBeenCalledTimes(1);
    stop();
    target.dispatchEvent(press("Escape"));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
