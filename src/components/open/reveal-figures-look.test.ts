import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The Reveal shows its numbers with the new-look table (#138). The old receipts and the
// rules that toned them down on this page are gone from it.
const css = readFileSync(join(__dirname, "Reveal.module.css"), "utf8");
const source = readFileSync(join(__dirname, "Reveal.tsx"), "utf8");

function block(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
}

describe("the figures inside the Reveal", () => {
  it("use the new table, not the old receipts", () => {
    expect(source).toContain('from "./RevealFigures"');
    expect(source).not.toContain("FiguresThenNow");
    expect(source).not.toContain("SelfReportedOnly");
  });

  it("keep no rule for the old receipts", () => {
    expect(css).not.toMatch(/--accent/);
    expect(css).not.toMatch(/\.figures details/);
    expect(css).not.toMatch(/data-role="(then|now)"/);
  });

  it("span the whole width under the letter on a wide screen", () => {
    const wide = css.slice(css.indexOf("@media (min-width: 900px)"));
    expect(wide).toMatch(/\.figures \{\s*grid-column: 1 \/ -1;/);
    expect(block(".figures")).toMatch(/min-width:\s*0;/);
  });
});
