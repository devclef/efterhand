// The Keep step's presses, run end to end: open the card, tick, untick, finish.
// The repo has no DOM test environment, so React's hooks are a small stand-in
// that keeps state between renders, and handlers are called from the element
// tree. SealedView and KeepConfirm each keep their own hook slots.

import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Slots = unknown[];

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], next: 0, effects: [] as (() => void)[] }));

vi.mock("react", async (importOriginal) => {
  const slot = <T>(init: () => T): { value: T } => {
    const i = hooks.next++;
    hooks.slots[i] ??= { value: init() };
    return hooks.slots[i] as { value: T };
  };
  type Cleanup = void | (() => void);
  return {
    ...(await importOriginal<typeof import("react")>()),
    useId: () => "id",
    useRef: <T>(value: T) => slot(() => ({ current: value })).value,
    useState: <T>(init: T | (() => T)) => {
      const s = slot(() => (typeof init === "function" ? (init as () => T)() : init));
      return [s.value, (value: T) => void (s.value = value)];
    },
    useReducer: <S, E>(reducer: (state: S, event: E) => S, init: S) => {
      const s = slot(() => init);
      return [s.value, (event: E) => void (s.value = reducer(s.value, event))];
    },
    useEffect: (effect: () => Cleanup, deps: readonly unknown[]) => {
      const s = slot(() => ({ deps: null as readonly unknown[] | null, cleanup: undefined as Cleanup }));
      if (s.value.deps?.every((dep, i) => Object.is(dep, deps[i]))) return;
      hooks.effects.push(() => {
        s.value.cleanup?.();
        s.value = { deps, cleanup: effect() };
      });
    },
  };
});

import { SealedView } from "../SealedView";
import { KeepConfirm, type KeepConfirmProps } from "./KeepConfirm";

type Props = Record<string, unknown> & { children?: ReactNode };

/** Every element in a tree, without calling its components. */
function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return (node as ReactNode[]).flatMap(elements);
  if (node === null || typeof node !== "object" || !("props" in node)) return [];
  const element = node as ReactElement<Props>;
  return [element, ...elements(element.props.children)];
}

const OPENS_AT = "2027-06-02T12:00:00.000Z";

describe("the Keep step with a held backup key", () => {
  let win: EventTarget;
  let viewSlots: Slots;
  let confirmSlots: Slots;
  const focus = vi.fn();

  function run(slots: Slots, component: () => ReactNode): ReactElement<Props>[] {
    hooks.slots = slots;
    hooks.next = 0;
    hooks.effects = [];
    const found = elements(component());
    // The finished line is the only element here that takes a focus ref.
    for (const element of found) {
      if (element.props["data-live-keep-finished"]) {
        (element.props.ref as { current: unknown }).current = { focus };
      }
    }
    for (const effect of hooks.effects) effect();
    return found;
  }

  /** Renders the view, then KeepConfirm, and returns every element of both. */
  function render(): ReactElement<Props>[] {
    const view = run(viewSlots, () =>
      SealedView({
        state: {
          tag: "sealed",
          letterId: "abc123letterid00",
          sealedAt: "2026-11-02T12:00:00.000Z",
          opensAt: OPENS_AT,
          offsetMs: 0,
          factors: "both",
          envelopeHash: "0".repeat(64),
          onShelf: true,
        },
        appOrigin: "https://letters.example",
        nowMs: () => Date.parse(OPENS_AT),
        getBackupKeyText: () => "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A",
      }),
    );
    const props = view.find((e) => e.type === KeepConfirm)!.props as unknown as KeepConfirmProps;
    return [...view, ...run(confirmSlots, () => KeepConfirm(props))];
  }

  const find = (attribute: string) => render().find((e) => e.props[attribute] !== undefined);
  const press = (attribute: string) => (find(attribute)!.props.onClick as () => void)();
  const tick = (checked: boolean) =>
    (find("data-live-keep-confirm")!.props.onChange as (e: unknown) => void)({
      target: { checked },
    });

  /** Whether the browser would ask before the page is left. */
  function asks(): boolean {
    render();
    const event = new Event("beforeunload", { cancelable: true });
    win.dispatchEvent(event);
    return event.defaultPrevented;
  }

  beforeEach(() => {
    win = new EventTarget();
    viewSlots = [];
    confirmSlots = [];
    focus.mockClear();
    vi.stubGlobal("window", win);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks from the first render until the box is ticked, and again after unticking", () => {
    expect(asks()).toBe(true);
    press("data-live-backup-offer");
    expect(find("data-live-backup-offer")).toBeUndefined();
    expect(asks()).toBe(true);
    tick(true);
    expect(asks()).toBe(false);
    expect(find("data-live-goto")).toBeDefined();
    tick(false);
    expect(asks()).toBe(true);
    expect(find("data-live-goto")).toBeUndefined();
  });

  it("finishes only after the tick, then moves focus to the finished line once", () => {
    press("data-live-keep-finish");
    press("data-live-backup-offer");
    press("data-live-keep-finish");
    expect(find("data-live-keep-finished")).toBeUndefined();
    tick(true);
    render();
    expect(focus).not.toHaveBeenCalled();
    press("data-live-keep-finish");
    expect(find("data-live-keep-finished")).toBeDefined();
    render();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(find("data-live-keep-finish")).toBeUndefined();
    expect(asks()).toBe(false);
  });
});
