// Runs a writing screen without a DOM, for the tests that press its controls.
// The repo has no DOM test environment, so React's hooks are small stand-ins
// while a screen runs, and the handlers are read from the elements it returns.
//
// A test file mocks "react" and "react-dom" with `fakeReact` and `fakeReactDom`.
// Nothing here may import either at run time: the mocks load this file.

import type * as ReactModule from "react";
import type { ReactElement, ReactNode } from "react";

interface Slot {
  value?: unknown;
  deps?: readonly unknown[];
  effect?: () => void | (() => void);
  cleanup?: void | (() => void);
  due?: boolean;
}

const fake = { slots: null as Slot[] | null, at: 0, render: () => {} };

export function fakeReact(actual: typeof ReactModule): typeof ReactModule {
  const next = (slots: Slot[], first: () => unknown) => (slots[fake.at++] ??= { value: first() });
  const effectLike = (real: typeof actual.useEffect): typeof actual.useEffect => (effect, deps) => {
    if (!fake.slots) return real(effect, deps);
    const slot = next(fake.slots, () => undefined);
    slot.due = !deps || !slot.deps?.every((dep, i) => Object.is(dep, deps[i]));
    if (slot.due) Object.assign(slot, { effect, deps });
  };
  const memo = (slots: Slot[], make: () => unknown, deps: readonly unknown[]) => {
    const slot = next(slots, () => undefined);
    if (!slot.deps?.every((dep, i) => Object.is(dep, deps[i]))) Object.assign(slot, { value: make(), deps });
    return slot.value;
  };
  return {
    ...actual,
    useId: () => (fake.slots ? "id" : actual.useId()),
    useRef: (first: unknown) =>
      fake.slots ? next(fake.slots, () => ({ current: first })).value : actual.useRef(first),
    useState: (first: unknown) => {
      if (!fake.slots) return actual.useState(first);
      const slot = next(fake.slots, () => (typeof first === "function" ? first() : first));
      const set = (change: unknown) => {
        const value = typeof change === "function" ? change(slot.value) : change;
        if (Object.is(slot.value, value)) return;
        slot.value = value;
        fake.render();
      };
      return [slot.value, set];
    },
    useReducer: (reduce: (state: unknown, action: unknown) => unknown, first: unknown, init?: (arg: unknown) => unknown) => {
      if (!fake.slots) return actual.useReducer(reduce as never, first as never, init as never);
      const slot = next(fake.slots, () => (init ? init(first) : first));
      const dispatch = (action: unknown) => {
        const value = reduce(slot.value, action);
        if (Object.is(slot.value, value)) return;
        slot.value = value;
        fake.render();
      };
      return [slot.value, dispatch];
    },
    useMemo: (make: () => unknown, deps: readonly unknown[]) =>
      fake.slots ? memo(fake.slots, make, deps) : actual.useMemo(make, deps),
    useCallback: (call: never, deps: readonly unknown[]) =>
      fake.slots ? memo(fake.slots, () => call, deps) : actual.useCallback(call, deps),
    useEffect: effectLike(actual.useEffect),
    useLayoutEffect: effectLike(actual.useLayoutEffect),
  } as typeof ReactModule;
}

export const fakeReactDom = (actual: object) => ({
  ...actual,
  flushSync: (change: () => void) => change(),
});

export type Props = Record<string, unknown>;
export type Element = ReactElement<Props>;

const isElement = (value: unknown): value is Element =>
  typeof value === "object" && value !== null && "type" in value && "props" in value;

export interface RunningScreen {
  /** Draws it again, for a parent whose state changed. */
  render(): void;
  /** The props of the first element that matches. Throws without one. */
  find(what: string, match: (element: Element) => boolean): Props;
  has(match: (element: Element) => boolean): boolean;
  /** Presses the control with this text or this accessible name. */
  press(label: string): void;
  /** Types a whole value into the field with this name. */
  fill(name: string, value: string): void;
  /** What took focus last: a field's name, or a control's accessible name or text. */
  focused(): unknown;
  /** The height a script gave the field with this name, or undefined. */
  heightOf(name: string): string | undefined;
  unmount(): void;
}

/**
 * Runs `screen`, which calls its component as a function. `parts` are the
 * components without hooks to look inside as well.
 */
export function runScreen(
  screen: () => ReactNode,
  parts: readonly ((props: never) => ReactNode)[],
): RunningScreen {
  const slots: Slot[] = [];
  let elements: Element[] = [];
  let letGo: (() => void)[] = [];
  const heights = new Map<unknown, { height?: string }>();
  let focused: unknown = null;
  let rendering = false;
  let again = false;

  /** Every element in `value`: in children, and in props such as `bottomBar`. */
  function elementsIn(value: unknown): Element[] {
    if (Array.isArray(value)) return value.flatMap(elementsIn);
    if (!isElement(value)) return [];
    const part = parts.find((one) => one === (value.type as unknown));
    if (part) return elementsIn(part(value.props as never));
    return [value, ...Object.values(value.props).flatMap(elementsIn)];
  }

  function attach({ props }: Element) {
    const node = {
      style: {
        setProperty(name: string, value: string) {
          (this as Record<string, unknown>)[name] = value;
        },
      } as { height?: string },
      scrollHeight: 40,
      clientWidth: 300,
      focus: () => void (focused = props.name ?? props["aria-label"] ?? props.children),
      getBoundingClientRect: () => ({ top: 0, bottom: 40, height: 40 }),
    };
    if (props.name) heights.set(props.name, node.style);
    const { ref } = props;
    if (typeof ref === "function") {
      ref(node);
      letGo.push(() => ref(null));
    } else if (ref) {
      (ref as { current: unknown }).current ??= node;
    }
  }

  function render() {
    // A screen may set state while it renders: then it renders once more.
    again = true;
    if (rendering) return;
    while (again) {
      again = false;
      rendering = true;
      fake.slots = slots;
      fake.at = 0;
      elements = elementsIn(screen());
      fake.slots = null;
      rendering = false;
    }
    for (const release of letGo) release();
    letGo = [];
    elements.forEach(attach);
    const due = slots.filter((slot) => slot.due);
    for (const slot of due) slot.cleanup?.();
    for (const slot of due) {
      slot.due = false;
      slot.cleanup = slot.effect?.();
    }
  }
  fake.render = render;
  render();

  const find: RunningScreen["find"] = (what, match) => {
    const element = elements.find(match);
    if (!element) throw new Error(`the screen has no ${what}`);
    return element.props;
  };
  return {
    render,
    find,
    has: (match) => elements.some(match),
    press(label) {
      const { onClick } = find(
        label,
        ({ props }) => !!props.onClick && (props["aria-label"] ?? props.children) === label,
      );
      (onClick as () => void)();
    },
    fill(name, value) {
      const { onChange } = find(name, ({ props }) => props.name === name);
      (onChange as (event: object) => void)({ target: { value } });
    },
    focused: () => focused,
    heightOf: (name) => heights.get(name)?.height,
    unmount: () => slots.forEach((slot) => slot.cleanup?.()),
  };
}
