// Feature: spec 14 B1 (task 12.3)
//
// CSS source tests for the Top_Bar slot boxes. The box of each slot must not
// change with the Stage or with a running sequence (B1.2), the fixed slots are
// `flex: none`, and the reserved Skip slot is a fixed box (spec 15 R5.1). No
// disabled control is styled, since none is rendered.
// The browser check (layout-check) measures the real geometry. These tests read
// scene.module.css and check the rules.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const raw = readFileSync(resolve(here, "scene.module.css"), "utf8");
const css = raw.replace(/\/\*[\s\S]*?\*\//g, "");

type Rule = { selector: string; body: string };

/** Every rule in the file, at any nesting depth. Selectors are trimmed. */
function allRules(source: string): Rule[] {
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].trim(),
    body: m[2],
  }));
}

/** The declaration value of `prop` in `body`, or undefined. */
function declared(body: string, prop: string): string | undefined {
  const match = body.match(new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([^;]+);`));
  return match?.[1].trim();
}

/** The Top_Bar slot selectors: the bar, its brand, chip, controls and the Top_Bar icon and label. */
const SLOT_SELECTOR =
  /\.(topbar|brand|wordmark|wordmarkLink|chip|controls|control|controlIcon|controlLabel|notice|skipReserve)\b|data-topbar-slot/;

const rules = allRules(css);
const slotRules = rules.filter((r) => SLOT_SELECTOR.test(r.selector));

/** The top-level rule with exactly `selector`, outside any @media block. */
function topLevel(selector: string): Rule {
  const found = rules.find((r) => r.selector === selector);
  if (!found) throw new Error(`no rule for ${selector}`);
  return found;
}

/** Every rule inside each `@media (query)` block in the file. */
function mediaRules(query: string): Rule[] {
  const header = `@media (${query}) {`;
  const out: Rule[] = [];
  let from = css.indexOf(header);
  while (from >= 0) {
    const open = from + header.length - 1;
    let depth = 0;
    let end = open;
    for (; end < css.length; end++) {
      if (css[end] === "{") depth++;
      else if (css[end] === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    out.push(...allRules(css.slice(open + 1, end)));
    from = css.indexOf(header, end);
  }
  return out;
}

describe("Top_Bar controls and brand order (spec 14 B1)", () => {
  const base = topLevel(".controls");
  const narrow = mediaRules("max-width: 899.98px").filter((r) => r.selector === ".controls");
  const phone = mediaRules("max-width: 599.98px");

  it("gives .controls order: 2 and margin-left: auto in the base rules", () => {
    expect(declared(base.body, "order")).toBe("2");
    expect(declared(base.body, "margin-left")).toBe("auto");
  });

  it("gives .controls order: 2 and margin-left: auto in the below-900 px block", () => {
    expect(narrow.length).toBeGreaterThan(0);
    for (const rule of narrow) {
      expect(declared(rule.body, "order")).toBe("2");
      expect(declared(rule.body, "margin-left")).toBe("auto");
    }
  });

  it("gives .controls order: 2 and margin-left: auto in the below-600 px block", () => {
    // The block sets .controls in two rules; the cascade reads both, so join them.
    const body = phone
      .filter((r) => r.selector === ".controls")
      .map((r) => r.body)
      .join(";");
    expect(body.length).toBeGreaterThan(0);
    expect(declared(body, "order")).toBe("2");
    expect(declared(body, "margin-left")).toBe("auto");
  });

  it("gives .brand order: 1 below 600 px", () => {
    const brand = phone.filter((r) => r.selector === ".brand");
    expect(brand.length).toBeGreaterThan(0);
    for (const rule of brand) {
      expect(declared(rule.body, "order")).toBe("1");
    }
  });
});

describe("Top_Bar fixed slots are flex: none (spec 14 B1.2)", () => {
  it("gives the chip flex: none", () => {
    expect(declared(topLevel(".chip").body, "flex")).toBe("none");
  });

  it("gives the Calm, sound and Skip controls flex: none", () => {
    // The sound toggle and the Skip button both use .control, so one rule
    // covers all three.
    expect(declared(topLevel(".control").body, "flex")).toBe("none");
  });

  it("keeps flex: none on the control in the sub-600 px phone block", () => {
    // The phone block sets its own size for .control. It must not override
    // flex, so the fixed box holds at every width.
    const phoneControl = slotRules.filter((r) => r.selector === ".control");
    for (const rule of phoneControl) {
      const flex = declared(rule.body, "flex");
      if (flex !== undefined) expect(flex).toBe("none");
    }
  });

  it("gives the brand flex: none", () => {
    expect(declared(topLevel(".brand").body, "flex")).toBe("none");
  });

  it("gives the Top_Bar icon flex: none", () => {
    expect(declared(topLevel(".controlIcon").body, "flex")).toBe("none");
  });

  it("sets no flex-grow or flex on any slot other than the notice", () => {
    for (const rule of slotRules) {
      if (rule.selector === ".notice") continue;
      const flex = declared(rule.body, "flex");
      if (flex !== undefined) expect(flex, rule.selector).toBe("none");
      expect(declared(rule.body, "flex-grow"), rule.selector).toBeUndefined();
    }
  });
});

describe("the reserved Skip slot (spec 15 R5.1)", () => {
  const reserve = topLevel(".skipReserve");

  it("is a fixed, non-shrinking box", () => {
    expect(declared(reserve.body, "flex")).toBe("none");
    expect(declared(reserve.body, "width")).toBeDefined();
  });

  it("has no disabled-state rule, since no disabled control is shown", () => {
    expect(rules.some((r) => r.selector.includes(":disabled"))).toBe(false);
  });
});

describe("no Top_Bar slot rule changes its box by Stage or sequence (spec 14 B1.2)", () => {
  // A stage or a running sequence is named by a data attribute on the page or
  // the Ceremony region. A slot rule that selects on one of them would change
  // the box with the Stage or the sequence.
  const STAGE_OR_SEQUENCE =
    /data-ceremony|data-stage|data-sequence|data-persona-stage|data-skip|data-seal-state|hasActive/;

  it("finds the Top_Bar slot rules", () => {
    expect(slotRules.length).toBeGreaterThan(5);
  });

  it("has no slot rule that selects on a Stage or sequence attribute", () => {
    for (const rule of slotRules) {
      expect(rule.selector, rule.selector).not.toMatch(STAGE_OR_SEQUENCE);
    }
  });

  it("has no slot rule that sets a box property under a Stage-dependent selector", () => {
    // Any :has() on a slot must test the bar's own notice, not a Stage.
    const BOX =
      /(width|height|min-width|min-height|max-width|max-height|flex|flex-basis|padding|margin|display)\s*:/;
    for (const rule of slotRules) {
      if (!rule.selector.includes(":has(")) continue;
      expect(rule.selector, rule.selector).not.toMatch(STAGE_OR_SEQUENCE);
      // A notice-presence :has() may change the bar's height, which depends
      // on the page, not on the Stage.
      if (BOX.test(rule.body)) {
        expect(rule.selector).toContain('[data-topbar-slot="notice"]');
      }
    }
  });
});
