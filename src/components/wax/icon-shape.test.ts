// public/icon.svg is the red pressed wax from icon-shape.ts (issue #140):
// a solid shape that reads at 16 px, with no ghost and no fine detail.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  ICON_DIP,
  ICON_DIP_CIRCLE,
  ICON_OUTLINE,
  ICON_VIEWBOX,
  ICON_WAX,
} from "./icon-shape";

const svg = readFileSync(join(process.cwd(), "public/icon.svg"), "utf8");

describe("public/icon.svg", () => {
  it("uses the shared box, outline and dip", () => {
    expect(svg).toContain(`viewBox="${ICON_VIEWBOX}"`);
    expect(svg).toContain(`d="${ICON_OUTLINE}"`);
    const { cx, cy, r } = ICON_DIP_CIRCLE;
    expect(svg).toContain(`<circle cx="${cx}" cy="${cy}" r="${r}"`);
  });

  it("is red wax: #a3202c with a darker dip, and no other colour", () => {
    expect(ICON_WAX).toBe("#a3202c");
    expect(svg).toContain(`fill="${ICON_WAX}"`);
    expect(svg).toContain(`fill="${ICON_DIP}"`);
    const colours = new Set(svg.match(/#[0-9a-f]{3,8}\b/gi));
    expect([...colours].sort()).toEqual([ICON_DIP, ICON_WAX].sort());
  });

  it("is two solid shapes: no strokes, text, pictures or gradients", () => {
    expect(svg.match(/<(path|circle)\b/g)).toHaveLength(2);
    expect(svg).not.toMatch(/stroke|<text|<image|Gradient|<filter/i);
  });

  it("has no ghost and none of the old colours", () => {
    expect(svg).not.toMatch(/ghost|ellipse/i);
    expect(svg).not.toMatch(/#8f46ff|#0b0912|#ffffff/i);
  });
});
