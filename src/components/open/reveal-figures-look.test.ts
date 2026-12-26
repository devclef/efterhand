import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The old receipts sit inside the new-look Reveal until #138. These rules keep them inside
// the layout gate's S22-N4, S22-N5 and S22-N7 on that page.
const css = readFileSync(join(__dirname, "Reveal.module.css"), "utf8");

function block(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
}

describe("the figures inside the Reveal", () => {
  it("turn the old orange accent into the ink colour", () => {
    expect(block(".figures")).toMatch(/--accent:\s*var\(--ink\);/);
  });

  it("give the Source control a 44 px target", () => {
    expect(block(".figures details > summary")).toMatch(/min-height:\s*44px;/);
  });

  it("lay out nothing of a closed Source", () => {
    expect(block(".figures details:not([open]) > :not(summary)")).toMatch(/display:\s*none;/);
  });

  it("give the then and now values the same line height", () => {
    const rule = block('.figures [data-role="then"],\n.figures [data-role="now"]');
    expect(rule).toMatch(/line-height:\s*1\.35;/);
  });
});
