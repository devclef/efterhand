// Tests for the leave-page guard. The repo has no DOM test environment, so
// `window` is a plain EventTarget and React's useEffect is a small stand-in
// that runs an effect when its deps change, as React does.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Cleanup = void | (() => void);

const harness = vi.hoisted(() => ({
  effect: null as null | (() => void | (() => void)),
  deps: undefined as readonly unknown[] | undefined,
  cleanup: undefined as void | (() => void),
}));

vi.mock("react", () => ({
  useEffect: (effect: () => Cleanup, deps?: readonly unknown[]) => {
    const same =
      harness.deps !== undefined &&
      deps !== undefined &&
      deps.length === harness.deps.length &&
      deps.every((dep, i) => Object.is(dep, harness.deps![i]));
    if (same) return;
    harness.cleanup?.();
    harness.effect = effect;
    harness.deps = deps;
    harness.cleanup = effect();
  },
}));

import {
  CLEARED_WRITE_DRAFT,
  DEFAULT_QUESTION,
  INITIAL_WRITE_DRAFT,
  emptySelfReportedRow,
  type SelfReportedField,
  type WriteDraft,
} from "../write-draft";
import { hasUnsavedWriting, installLeaveGuard, useLeaveGuard } from "./leave-guard";

/**
 * Fires a cancelable beforeunload. A plain Event's returnValue only mirrors
 * defaultPrevented, so the event gets a stored one, as a BeforeUnloadEvent has.
 */
function unload(target: EventTarget): { prevented: boolean; returnValue: unknown } {
  const event = new Event("beforeunload", { cancelable: true });
  Object.defineProperty(event, "returnValue", { value: "", writable: true });
  target.dispatchEvent(event);
  return { prevented: event.defaultPrevented, returnValue: event.returnValue };
}

const ASKED = { prevented: true, returnValue: true };
const NOT_ASKED = { prevented: false, returnValue: "" };

describe("installLeaveGuard", () => {
  it("prevents the event while installed and not after removal", () => {
    const target = new EventTarget();
    expect(unload(target)).toEqual(NOT_ASKED);
    const remove = installLeaveGuard(target);
    expect(unload(target)).toEqual(ASKED);
    remove();
    expect(unload(target)).toEqual(NOT_ASKED);
  });

  it("removes only its own guard", () => {
    const target = new EventTarget();
    const removeFirst = installLeaveGuard(target);
    const removeSecond = installLeaveGuard(target);
    removeFirst();
    expect(unload(target)).toEqual(ASKED);
    removeSecond();
    expect(unload(target)).toEqual(NOT_ASKED);
  });
});

describe("useLeaveGuard", () => {
  let win: EventTarget;

  /** One render of a component that uses the hook. */
  function useRender(active: boolean) {
    useLeaveGuard(active);
  }

  function unmount() {
    harness.cleanup?.();
    harness.cleanup = undefined;
  }

  beforeEach(() => {
    harness.effect = null;
    harness.deps = undefined;
    harness.cleanup = undefined;
    win = new EventTarget();
    vi.stubGlobal("window", win);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("guards the window only while active", () => {
    useRender(false);
    expect(unload(win)).toEqual(NOT_ASKED);
    useRender(true);
    expect(unload(win)).toEqual(ASKED);
    useRender(false);
    expect(unload(win)).toEqual(NOT_ASKED);
  });

  it("removes the guard on unmount", () => {
    useRender(true);
    unmount();
    expect(unload(win)).toEqual(NOT_ASKED);
  });

  it("holds one guard after Strict Mode runs the effect twice", () => {
    useRender(true);
    unmount();
    harness.cleanup = harness.effect!();
    expect(unload(win)).toEqual(ASKED);
    unmount();
    expect(unload(win)).toEqual(NOT_ASKED);
  });
});

describe("hasUnsavedWriting", () => {
  const draft = (over: Partial<WriteDraft>): WriteDraft => ({
    ...INITIAL_WRITE_DRAFT,
    ...over,
  });

  it("is false for the starting draft and the cleared draft", () => {
    expect(hasUnsavedWriting(INITIAL_WRITE_DRAFT)).toBe(false);
    expect(hasUnsavedWriting(CLEARED_WRITE_DRAFT)).toBe(false);
  });

  it("is true for letter text", () => {
    expect(hasUnsavedWriting(draft({ text: " Dear me " }))).toBe(true);
  });

  it("is true for an answer to any question", () => {
    expect(hasUnsavedWriting(draft({ answers: ["The move"] }))).toBe(true);
    expect(
      hasUnsavedWriting(
        draft({ questions: [DEFAULT_QUESTION, ""], answers: ["", "The move"] }),
      ),
    ).toBe(true);
  });

  it.each<SelfReportedField>(["name", "value", "unit", "region", "period"])(
    "is true for a self-reported %s",
    (field) => {
      const row = { ...emptySelfReportedRow(), [field]: "x" };
      expect(
        hasUnsavedWriting(draft({ selfReported: [emptySelfReportedRow(), row] })),
      ).toBe(true);
    },
  );

  it("is true for a question that differs from the starting one", () => {
    expect(hasUnsavedWriting(draft({ questions: ["What do I miss?"] }))).toBe(true);
    expect(
      hasUnsavedWriting(draft({ questions: [DEFAULT_QUESTION, "What do I miss?"] })),
    ).toBe(true);
  });

  it("is false for whitespace only", () => {
    const blank = " \n\t ";
    expect(
      hasUnsavedWriting(
        draft({
          text: blank,
          answers: [blank, blank],
          questions: [` ${DEFAULT_QUESTION} `, blank],
          selfReported: [
            { name: blank, value: blank, unit: blank, region: blank, period: blank },
          ],
        }),
      ),
    ).toBe(false);
  });

  it("is false for chosen figures and a backup choice alone", () => {
    expect(
      hasUnsavedWriting(
        draft({
          metricIds: ["metric-a"],
          backupChoice: "card",
          warningTicked: true,
          backupCardTicked: true,
        }),
      ),
    ).toBe(false);
  });
});
