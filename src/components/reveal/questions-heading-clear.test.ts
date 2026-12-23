// The receipts headings that take focus stay clear of the Top_Bar (issue #57).
//
// "Skip to the receipts" focuses the author's questions heading and scrolls it
// to the top of the viewport. Its scroll margin keeps it below the bar, with the
// same value the figures heading uses. The repo has no DOM test environment, so
// these tests read the source files. The layout check's N1 row measures the
// real position.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(here, file), "utf8");
/** CSS without comments, so a commented-out declaration can't satisfy a test. */
const readCss = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "");

const receiptsCss = readCss("receipts.module.css");
const revealCss = readCss("reveal.module.css");
const revealSource = read("Reveal.tsx");

const CLEAR_OF_TOPBAR = /scroll-margin-top:\s*calc\(var\(--topbar-clear\)\s*\+\s*0\.75rem\);/;

/** Top_Bar heights the ticket measured: 1440x900 and 390x844. */
const TOPBAR_HEIGHTS_PX = [68, 56];

/** The declarations of every rule whose selector is exactly `selector`, at any nesting. */
function blocksOf(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rule = new RegExp(`(?:^|[{};])\\s*${escaped}\\s*\\{([^}]*)\\}`, "g");
  return [...source.matchAll(rule)].map((match) => match[1]).join("\n");
}

function count(source: string, pattern: RegExp): number {
  return [...source.matchAll(pattern)].length;
}

describe("receipts headings clear the Top_Bar (issue #57)", () => {
  it("gives the author's questions heading the scroll margin, set once", () => {
    const body = blocksOf(receiptsCss, ".questionsHeading");
    expect(body).toMatch(CLEAR_OF_TOPBAR);
    expect(count(body, /scroll-margin/g)).toBe(1);
  });

  it("keeps the figures heading on the same scroll margin, set once", () => {
    const body = blocksOf(revealCss, ".figuresThenNow h2[data-figures-heading]");
    expect(body).toMatch(CLEAR_OF_TOPBAR);
    expect(count(body, /scroll-margin/g)).toBe(1);
  });

  it("keeps --topbar-clear at 96px, more than the bar at either size", () => {
    const match = /--topbar-clear:\s*(\d+)px;/.exec(blocksOf(revealCss, ".reveal"));
    const clear = Number(match?.[1]);
    expect(clear).toBe(96);
    for (const height of TOPBAR_HEIGHTS_PX) expect(clear).toBeGreaterThan(height);
  });

  it("puts the questionsHeading class on the heading the skip control focuses", () => {
    const tags = revealSource.match(/<h2\b[^>]*data-author-testimony-heading[^>]*>/g) ?? [];
    expect(tags).toHaveLength(1);
    expect(tags[0]).toContain("className={receiptsStyles.questionsHeading}");
    expect(revealSource).toMatch(/import receiptsStyles from "\.\/receipts\.module\.css";/);
  });
});
