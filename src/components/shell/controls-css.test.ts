// The stylesheet rules and colours of Button, TextButton, Field, TextArea and
// Tick. There is no DOM in the tests, so the rules are read from the files.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const NAMES = ["Button", "TextButton", "Labelled", "Field", "TextArea", "Tick"] as const;
type Name = (typeof NAMES)[number];
const sheets = Object.fromEntries(
  NAMES.map((name) => [name, read(`src/components/shell/${name}.module.css`)]),
) as Record<Name, string>;

/** The declarations of the rule with exactly this selector list. */
function rule(css: string, selector: string): Map<string, string> {
  for (const [, found, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (found?.replace(/\s+/g, " ").trim() !== selector) continue;
    return new Map(
      (body ?? "")
        .split(";")
        .filter((line) => line.includes(":"))
        .map((line) => {
          const at = line.indexOf(":");
          return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
        }),
    );
  }
  throw new Error(`no rule for ${selector}`);
}

const get = (name: Name, selector: string, property: string) =>
  rule(sheets[name], selector).get(property);

describe("sizes", () => {
  it("draws both buttons 54 px tall at least, radius 27 px, 18 px text, weight 500", () => {
    expect(Object.fromEntries(rule(sheets.Button, ".button"))).toMatchObject({
      "min-height": "54px",
      "border-radius": "27px",
      "font-size": "1.125rem",
      "font-weight": "500",
    });
    expect(get("Button", ".outlined", "border-color")).toBe("var(--muted)");
    expect(get("Button", ".outlined", "background")).toBe("none");
    expect(get("Button", ".button", "border")).toBe("1px solid transparent");
  });

  it("underlines the text button and makes it 44 px each way", () => {
    expect(Object.fromEntries(rule(sheets.TextButton, ".text"))).toMatchObject({
      "min-width": "44px",
      "min-height": "44px",
      "text-decoration-line": "underline",
    });
  });

  it("draws fields as in design.md", () => {
    expect(Object.fromEntries(rule(sheets.Labelled, ".control"))).toMatchObject({
      background: "var(--bg)",
      border: "1px solid var(--field-line)",
      "border-radius": "10px",
      padding: "12px 16px",
      "caret-color": "var(--caret)",
    });
    for (const [name, selector] of [["Field", ".field"], ["TextArea", ".area"]] as const) {
      expect(parseFloat(get(name, selector, "min-height") ?? "")).toBeGreaterThanOrEqual(44);
    }
  });

  it("draws a 24 px box in a row of at least 44 px", () => {
    expect(Object.fromEntries(rule(sheets.Tick, ".box"))).toMatchObject({
      width: "24px",
      height: "24px",
      "accent-color": "var(--ink)",
    });
    expect(get("Tick", ".row", "min-height")).toBe("44px");
  });
});

describe("states and text size", () => {
  it.each([
    ["Button", ".button"],
    ["TextButton", ".text"],
    ["Labelled", ".control"],
    ["Tick", ".box"],
  ] as const)("%s has the focus outline", (name, selector) => {
    expect(Object.fromEntries(rule(sheets[name], `${selector}:focus-visible`))).toEqual({
      outline: "2px solid var(--focus)",
      "outline-offset": "3px",
    });
  });

  it.each(NAMES)("%s never dims, never forces one line and never moves", (name) => {
    const css = sheets[name];
    const opacities = [...css.matchAll(/opacity:\s*([^;]+);/g)].map((m) => m[1]);
    expect(opacities.filter((value) => value !== "1")).toEqual([]);
    expect(css).not.toMatch(/nowrap|text-overflow|line-clamp/);
    // No transition at all, so reduced motion has nothing to switch off.
    expect(css).not.toMatch(/transition|animation|filter:/);
  });

  it.each(NAMES)("%s fixes a height only on the box and the hidden label", (name) => {
    const fixed = [...sheets[name].matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /(?:^|[\s;])(?:max-)?height:|overflow: hidden/.test(body ?? ""))
      .map(([, selector]) => selector?.trim());
    expect(fixed).toEqual(name === "Tick" ? [".box"] : name === "Labelled" ? [".hidden"] : []);
  });

  it.each(NAMES)("%s has no text under 16 px", (name) => {
    for (const [, size] of sheets[name].matchAll(/font-size:\s*([^;]+);/g)) {
      expect(size).toMatch(/^[\d.]+rem$/);
      expect(parseFloat(size ?? "")).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("colours", () => {
  const tokens = rule(read("src/app/globals.css"), '[data-look="22"]');

  /** Works out the hex value of `var(--token)`. */
  function hex(value: string | undefined): string {
    const found = tokens.get(/^var\((--[\w-]+)\)$/.exec(value ?? "")?.[1] ?? "");
    if (!found || !/^#[0-9a-f]{6}$/i.test(found)) throw new Error(`not a token: ${value}`);
    return found;
  }

  function luminance(colour: string): number {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
      const c = parseInt(colour.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a: string | undefined, b: string | undefined): number {
    const [dark = 0, light = 0] = [luminance(hex(a)), luminance(hex(b))].sort((x, y) => x - y);
    return (light + 0.05) / (dark + 0.05);
  }

  const SURFACES = ["var(--bg)", "var(--panel)"];

  it("uses new-look tokens only, and the caret colour only for the caret", () => {
    for (const css of Object.values(sheets)) {
      for (const [, token] of css.matchAll(/var\((--[\w-]+)/g)) {
        expect(tokens.has(token ?? ""), token).toBe(true);
      }
      expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
      expect(css.replace(/caret-color: var\(--caret\);/g, "")).not.toContain("--caret");
    }
  });

  it("keeps the filled button's text at 4.5:1, also when disabled", () => {
    expect(
      contrast(get("Button", ".filled", "color"), get("Button", ".filled", "background")),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(
        get("Button", ".button:disabled", "color"),
        get("Button", ".filled:disabled", "background"),
      ),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["Button", ".outlined"],
    ["Button", ".button:disabled"],
    ["TextButton", ".text"],
    ["TextButton", ".text:disabled"],
    ["Labelled", ".label, .hint"],
    ["Labelled", ".error"],
    ["Tick", ".text"],
    ["Tick", ".box:disabled + .text"],
  ] as const)("%s %s text is 4.5:1 on the page and on a panel", (name, selector) => {
    for (const surface of SURFACES) {
      expect(contrast(get(name, selector, "color"), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps text in a field at 4.5:1: typed, placeholder and disabled", () => {
    const fill = get("Labelled", ".control", "background");
    expect(contrast(get("Labelled", ".control", "color"), fill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(get("Labelled", ".control::placeholder", "color"), fill)).toBeGreaterThanOrEqual(4.5);
    const disabled = rule(sheets.Labelled, ".control:disabled");
    expect(contrast(disabled.get("color"), disabled.get("background"))).toBeGreaterThanOrEqual(4.5);
    expect(disabled.get("-webkit-text-fill-color")).toBe(disabled.get("color"));
  });

  it("keeps field, error and button borders at 3:1 on the page and on a panel", () => {
    const borders = [
      get("Labelled", ".control", "border")?.replace("1px solid ", ""),
      get("Labelled", '.control[aria-invalid="true"]', "border-color"),
      get("Button", ".outlined", "border-color"),
    ];
    for (const border of borders) {
      for (const surface of SURFACES) {
        expect(contrast(border, surface)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
