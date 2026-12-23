// Render tests for the Testify_Context: it shows the seal line only. The CSS
// tests check that it is short lines, not a card, below 600 px.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { REVEAL_COPY } from "@/components/reveal/copy";
import { TestifyContext } from "./TestifyContext";

function render(): string {
  return renderToStaticMarkup(createElement(TestifyContext));
}

const css = readFileSync(resolve(__dirname, "intro.module.css"), "utf8");
// The Testify_Context rules are the last block of the file; PersonaIntro's own
// phone rule comes first, so split from the Testify_Context comment.
const testifyCss = css.slice(css.indexOf("/* The Testify_Context"));
const desktopRules = testifyCss.split("@media (max-width: 599.98px)")[0];
const phoneRules = testifyCss.split("@media (max-width: 599.98px)")[1] ?? "";

describe("TestifyContext: content", () => {
  it("shows only the seal-verified statement", () => {
    const html = render();
    expect(html).toContain("data-testify-context");
    expect(html).toContain(REVEAL_COPY.sealIntact);
  });

  it("shows no persona notice, no A letter from line and no dates", () => {
    const html = render();
    expect(html).not.toContain("fictional");
    expect(html).not.toContain("A letter from");
    expect(html).not.toContain("Written as of");
    expect(html).not.toContain("Opens ");
  });
});

describe("TestifyContext: width rules", () => {
  it("is not a card at any width: no background or padding on the block", () => {
    expect(desktopRules).toMatch(/\.testify \{[^}]*color: var\(--text\)/);
    expect(desktopRules).not.toMatch(/\.testify \{[^}]*background/);
    expect(phoneRules).toMatch(/\.testify \{[^}]*max-width: none/);
    expect(phoneRules).not.toMatch(/\.testify \{[^}]*background/);
    expect(phoneRules).not.toMatch(/\.testify \{[^}]*padding/);
  });

  it("sets the phone lines at 0.9375 rem below 600 px", () => {
    expect(phoneRules).toMatch(/\.testifyNotice,[\s\S]*font-size: 0\.9375rem/);
  });

  it("fixes no height and clips nothing at phone widths, so the block reflows with its text", () => {
    // A fixed height or a clip would move the text under the Ghost or hide it,
    // and a fixed height would make the page scroll differently at 360 x 640
    // and 390 x 844. The phone rules size the lines and nothing else.
    // The height check skips line-height, which is a line spacing, not a box height.
    expect(phoneRules).not.toMatch(/(?<![\w-])height\s*:/);
    expect(phoneRules).not.toMatch(/min-height\s*:/);
    expect(phoneRules).not.toMatch(/overflow\s*:\s*hidden/);
    expect(phoneRules).not.toMatch(/position\s*:\s*(absolute|fixed)/);
  });

  it("does not reuse the Persona_Intro ink-on-paper classes, so the phone ink rule cannot reach it", () => {
    const source = readFileSync(resolve(__dirname, "TestifyContext.tsx"), "utf8");
    expect(source).not.toContain("styles.testifyNotice");
    expect(source).not.toMatch(/styles\.(notice|meta|line|dates)\b/);
  });
});

// The notice moves off the Step_Indicator row only by a top margin.
describe("TestifyContext: notice margin (spec 07 F3.1)", () => {
  it("gives the notice a 6 px top margin only at 600 px and wider, and only the notice", () => {
    expect(desktopRules).toMatch(
      /@media \(min-width: 600px\) \{\s*\.testifyNotice \{\s*margin-top: 0\.375rem;\s*\}\s*\}/,
    );
    expect(desktopRules).not.toMatch(/\.testify(From|Seal|Dates)\s*\{[^}]*margin-top/);
  });

  it("adds no top margin to the notice in the phone rules, so the 390 x 844 layout is unchanged", () => {
    expect(phoneRules).not.toMatch(/\.testifyNotice\s*\{[^}]*margin-top/);
  });
});

// The question, its answer control and the control to go on lie
// inside the First_Viewport at 1440x900. That is a measured property
// (read by layout-check at scrollY 0). These
// tests guard the CSS and markup levers that set it: the notice keeps its one
// 6 px top margin, and no other Testify line or the block itself gains box
// space at 600 px and wider.
describe("TestifyContext: First_Viewport fit at 1440x900 (spec 13 F3.2)", () => {
  it("keeps the Testify block free of padding and minimum height at 600 px and wider", () => {
    const block = desktopRules.match(/\.testify \{([^}]*)\}/)?.[1] ?? "";
    expect(block).not.toMatch(/padding/);
    expect(block).not.toMatch(/min-height/);
    expect(block).not.toMatch(/(?<![\w-])height\s*:/);
  });

  it("adds no box space to the question-side lines at 600 px and wider", () => {
    for (const cls of [
      "testifyFrom",
      "testifySeal",
      "testifyDates",
    ]) {
      const body =
        desktopRules.match(new RegExp(`\\.${cls} \\{([^}]*)\\}`))?.[1] ?? "";
      expect(body).not.toMatch(/margin-top|padding|min-height/);
    }
  });

  it("leaves the 390 x 844 phone rules with no top margin on any Testify line", () => {
    expect(phoneRules).not.toMatch(
      /\.testify(Notice|From|Seal|Dates)\s*\{[^}]*margin-top/,
    );
  });
});
