// Feature: 09-demo-polish (B3.2), changed by issue #31
//
// Render tests for the ritual cards and their copy. Home no longer shows them;
// the files stay until the old look is deleted (spec 22, task 25). The
// hackathon sections (What we resurrected, Why I built it and the Coven strip)
// are gone: their files, copy keys and styles must not come back.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Home from "@/app/page";
import { BRAND_COPY } from "@/components/brand/copy";

import { LANDING_SECTION_COPY } from "./copy";
import { RitualSection } from "./RitualSection";

const here = fileURLToPath(new URL(".", import.meta.url));

const BANNED = [
  "cross-examine",
  "caught",
  "wrong",
  "misremembered",
  "rose-tinted",
];

/** Decodes the apostrophe React escapes in server markup. */
function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element).replace(/&#x27;/g, "'");
}

describe("RitualSection", () => {
  it("renders four cards with number, name and line from Brand_Copy", () => {
    const html = render(<RitualSection />);
    expect(html.match(/<li class="[^"]*ritualCard/g)?.length).toBe(4);
    BRAND_COPY.ritualSteps.forEach((step, index) => {
      expect(html).toContain(step.name);
      expect(html).toContain(step.line);
      expect(html).toContain(`>${index + 1}<`);
    });
  });

  it("has no arch, gravestone, moon, bat, cobweb or arrow", () => {
    const html = render(<RitualSection />).toLowerCase();
    for (const prop of ["arch", "gravestone", "moon", "bat", "cobweb", "arrow", "→"]) {
      expect(html).not.toContain(prop);
    }
  });

  it("holds no banned word and no exclamation mark", () => {
    const text = render(<RitualSection />).toLowerCase();
    for (const word of BANNED) expect(text).not.toContain(word);
    expect(text).not.toContain("!");
  });
});

describe("the hackathon sections are removed (issue #31)", () => {
  const html = render(<Home />);

  it("has no ResurrectionSection or CovenStrip file", () => {
    expect(existsSync(join(here, "ResurrectionSection.tsx"))).toBe(false);
    expect(existsSync(join(here, "CovenStrip.tsx"))).toBe(false);
  });

  it("keeps only the ritual copy in LANDING_SECTION_COPY", () => {
    expect(Object.keys(LANDING_SECTION_COPY)).toEqual(["ritualTitle", "ritualSteps"]);
  });

  it("renders no resurrection, maker or coven heading on the home page", () => {
    expect(html).not.toContain('id="resurrected-title"');
    expect(html).not.toContain('id="coven-title"');
    expect(html).not.toContain("What we resurrected");
    expect(html).not.toContain("Why I built it");
    expect(html).not.toMatch(/coven/i);
  });

  it("renders no first-person passage on the home page, except in the example", () => {
    // A writer asks and answers in their own voice (tone.md). These two lines are
    // final in spec 23, and each is let through once.
    const example = ["Why am I taking this job?", "To find out if I can lead a team."];
    let text = html.replace(/<[^>]+>/g, " ");
    for (const line of example) {
      expect(text.split(line)).toHaveLength(2);
      text = text.replace(line, " ");
    }
    expect(text).not.toMatch(/\b(I|My|me)\b/);
  });

  it("has no maker or coven styles left in landing.module.css", () => {
    const css = readFileSync(join(here, "landing.module.css"), "utf8");
    expect(css).not.toMatch(/\.maker|\.coven/);
  });

  it("renders no seal mapping table on the home page (16.15.3)", () => {
    expect(html).not.toContain("<table");
    for (const row of BRAND_COPY.sealMapping) {
      expect(html).not.toContain(`<td>${row.seal}</td>`);
    }
  });
});
