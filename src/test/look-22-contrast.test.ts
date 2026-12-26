import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Spec 22: the tokens on :root and body meet WCAG 2.2 AA.
// Text needs 4.5:1 (SC 1.4.3). A field outline needs 3:1 (SC 1.4.11).
// The colours are read from globals.css, so a change there is checked here.

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

/** Strip CSS comments so a rule in a comment never counts. */
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Custom properties of the rule whose selector is exactly `:root, body`. */
function look22Tokens(): Map<string, string> {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of cssCode.matchAll(re)) {
    if (m[1].replace(/\s+/g, " ").trim() !== ":root, body") continue;
    const out = new Map<string, string>();
    for (const part of m[2].split(";")) {
      const i = part.indexOf(":");
      if (i < 0) continue;
      out.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
    }
    return out;
  }
  throw new Error("No `:root, body` rule in src/app/globals.css");
}

/** Parse #rgb or #rrggbb into 0-255 channels. */
function parseHex(value: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (!m) throw new Error(`Not a hex colour: ${value}`);
  const hex =
    m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}

/** WCAG 2.2 relative luminance. */
function luminance(value: string): number {
  const [r, g, b] = parseHex(value).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.2 contrast ratio, (L1 + 0.05) / (L2 + 0.05) with L1 the lighter. */
function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe("WCAG formula", () => {
  it("gives 21:1 for black on white and 1:1 for a colour on itself", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#fff", "#ffffff")).toBeCloseTo(1, 5);
  });

  it("gives the known 4.54:1 for #767676 on white", () => {
    expect(contrast("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });
});

describe(":root and body token contrast", () => {
  const tokens = look22Tokens();
  const token = (name: string): string => {
    const v = tokens.get(name);
    if (!v) throw new Error(`Missing ${name} in :root, body`);
    return v;
  };

  const cases: Array<[string, string, number]> = [
    ["--ink", "--bg", 4.5],
    ["--ink", "--panel", 4.5],
    ["--muted", "--bg", 4.5],
    ["--muted", "--panel", 4.5],
    ["--field-line", "--bg", 3],
    ["--field-line", "--panel", 3],
  ];

  it.each(cases)("%s on %s is at least %s:1", (fg, bg, min) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(min);
  });
});
