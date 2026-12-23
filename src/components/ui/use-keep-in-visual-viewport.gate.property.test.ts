// Feature: 16-remember-first, Property 1: The Keep_Hook scrolls only for a Text_Field while Keyboard_Open
// Text_Field while Keyboard_Open. Validates requirements 1.4, 1.5 and 1.13.
// Generated viewports, elements and boxes drive the pure `keepInVisualViewport`
// with a stubbed window; the node test environment has no DOM.

import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";

import {
  KEYBOARD_THRESHOLD_PX,
  SCALE_TOLERANCE,
  isKeyboardOpen,
  isTextField,
  keepInVisualViewport,
  type FieldElement,
  type FieldLike,
  type ViewportHost,
} from "./use-keep-in-visual-viewport";

type Rect = { top: number; bottom: number };

const rectArb: fc.Arbitrary<Rect> = fc
  .record({ top: fc.integer({ min: -600, max: 1600 }), height: fc.integer({ min: 1, max: 900 }) })
  .map(({ top, height }) => ({ top, bottom: top + height }));

const viewportArb = fc.record({
  innerHeight: fc.integer({ min: 300, max: 1200 }),
  height: fc.integer({ min: 100, max: 1200 }),
  offsetTop: fc.integer({ min: 0, max: 300 }),
  scale: fc.constantFrom(1, 1 + SCALE_TOLERANCE / 2, 1.5, 2),
});

/** Element shapes covering textarea, text-like inputs, non-text inputs and ARIA roles. */
const fieldShapeArb = fc.constantFrom<{ tagName: string; type?: string; role?: string }>(
  { tagName: "TEXTAREA" },
  { tagName: "INPUT", type: "text" },
  { tagName: "INPUT", type: "EMAIL" },
  { tagName: "INPUT", type: "tel" },
  { tagName: "INPUT", type: "number" },
  { tagName: "INPUT" },
  { tagName: "INPUT", type: "checkbox" },
  { tagName: "INPUT", type: "radio" },
  { tagName: "INPUT", type: "range" },
  { tagName: "BUTTON" },
  { tagName: "DIV" },
  { tagName: "INPUT", type: "text", role: "button" },
  { tagName: "INPUT", type: "text", role: "slider" },
  { tagName: "TEXTAREA", role: "button" },
);

function fieldFrom(shape: { tagName: string; type?: string; role?: string }, box: Rect): FieldElement {
  const like: FieldLike = {
    tagName: shape.tagName,
    type: shape.type,
    getAttribute: (name: string) => (name === "role" ? (shape.role ?? null) : null),
  };
  return { ...like, getBoundingClientRect: () => box };
}

function hostFrom(v: { innerHeight: number; height: number; offsetTop: number; scale: number }) {
  const scrollBy = vi.fn();
  const host: ViewportHost = {
    innerHeight: v.innerHeight,
    visualViewport: { offsetTop: v.offsetTop, height: v.height, scale: v.scale },
    scrollBy,
  };
  return { host, scrollBy };
}

describe("Keep_Hook gate (Property 1)", () => {
  it("scrolls only when the keyboard is open and the focused element is a Text_Field", async () => {
    await fc.assert(
      fc.property(viewportArb, fieldShapeArb, rectArb, rectArb, fc.boolean(), (v, shape, group, field, calm) => {
        const { host, scrollBy } = hostFrom(v);
        const el = fieldFrom(shape, field);
        const delta = keepInVisualViewport({ getBoundingClientRect: () => group }, el, host, calm);

        const open = isKeyboardOpen({ innerHeight: v.innerHeight, height: v.height, scale: v.scale });
        const text = isTextField(el);
        if (!open || !text) {
          expect(delta).toBe(0);
          expect(scrollBy).not.toHaveBeenCalled();
        } else {
          expect(scrollBy.mock.calls.length).toBe(delta === 0 ? 0 : 1);
        }
      }),
    );
  });

  it("scrolls for an out-of-band Text_Field whenever the keyboard is open", async () => {
    await fc.assert(
      fc.property(viewportArb, fieldShapeArb, rectArb, rectArb, (v, shape, group, field) => {
        fc.pre(isKeyboardOpen({ innerHeight: v.innerHeight, height: v.height, scale: v.scale }));
        fc.pre(isTextField(fieldFrom(shape, field)));
        const band = { top: v.offsetTop + 56, bottom: v.offsetTop + v.height - 8 };
        const bandHeight = band.bottom - band.top;
        // The kept box is the group when it fits; otherwise the field itself.
        const kept = group.bottom - group.top <= bandHeight ? group : field;
        // A kept box taller than the band can only align its top edge, so it
        // moves unless its top is already there.
        const moves =
          kept.bottom - kept.top > bandHeight
            ? kept.top !== band.top
            : kept.top < band.top || kept.bottom > band.bottom;
        const { host, scrollBy } = hostFrom(v);
        keepInVisualViewport({ getBoundingClientRect: () => group }, fieldFrom(shape, field), host, true);
        expect(scrollBy.mock.calls.length > 0).toBe(moves);
      }),
    );
  });

  it("leaves a field taller than the band alone once its top is on the band's top", () => {
    // The band runs from 56 to 292. Both boxes are taller than it.
    const { host, scrollBy } = hostFrom({ innerHeight: 800, height: 300, offsetTop: 0, scale: 1 });
    const group = { getBoundingClientRect: () => ({ top: 0, bottom: 600 }) };
    const field = (top: number) => fieldFrom({ tagName: "TEXTAREA" }, { top, bottom: top + 400 });
    expect(keepInVisualViewport(group, field(56), host, true)).toBe(0);
    expect(scrollBy).not.toHaveBeenCalled();
    expect(keepInVisualViewport(group, field(57), host, true)).toBe(1);
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it("the keyboard threshold is a real gate: a shortfall below it never opens the keyboard", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: KEYBOARD_THRESHOLD_PX - 1 }),
        fc.integer({ min: 100, max: 1200 }),
        (shortfall, height) => {
          expect(isKeyboardOpen({ innerHeight: height + shortfall, height, scale: 1 })).toBe(false);
        },
      ),
    );
  });
});
