// Brand_Copy describes any letter
//
// Pins the hero for phone widths. The stacking rule in landing.module.css
// keeps the Hero_Sentence above the Landing_Ghost body at 360x640, and the
// copy the hero and the ritual render still comes from BRAND_COPY.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BRAND_COPY } from "@/components/brand/copy";

import { LandingHero } from "./LandingHero";
import { RitualSection } from "./RitualSection";

const here = __dirname;

/** The escapes React applies to text nodes in static markup. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}
const css = readFileSync(resolve(here, "landing.module.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The text of the phone block (max-width 599.98px) in landing.module.css. */
function phoneBlock(): string {
  const start = css.indexOf("@media (max-width: 599.98px) {\n");
  expect(start).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("\n}\n", start) + 3);
}

describe("LandingHero copy from BRAND_COPY", () => {
  it("renders the exact hero sentence inside the sentence block", () => {
    const html = renderToStaticMarkup(<LandingHero />);
    const sentence = html.match(
      /<p [^>]*data-block="sentence"[^>]*>([^<]*)<\/p>/,
    );
    expect(sentence).not.toBeNull();
    // renderToStaticMarkup escapes text, so compare against the escaped sentence.
    expect(sentence?.[1]).toBe(escapeHtml(BRAND_COPY.heroSentence));
  });
});

describe("RitualSection renders the four ritual step names from BRAND_COPY", () => {
  it("contains each step name in order", () => {
    const html = renderToStaticMarkup(<RitualSection />);
    expect(BRAND_COPY.ritualSteps).toHaveLength(4);
    let at = -1;
    for (const step of BRAND_COPY.ritualSteps) {
      const next = html.indexOf(step.name, at + 1);
      expect(
        next,
        `step name "${step.name}" should render after the previous one`,
      ).toBeGreaterThan(at);
      at = next;
    }
  });
});

/** The text of the 900 px and wider block in landing.module.css. */
function wideHeroBlock(): string {
  const start = css.indexOf("  .hero {\n    padding-top: 0;");
  expect(start).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("  .first {", start));
}

describe("landing hero flow at 900 px and wider", () => {
  it("keeps the hero in its single-column flow, with no grid", () => {
    const block = wideHeroBlock();
    expect(block).not.toMatch(/display: grid/);
    expect(block).not.toMatch(/grid-template-columns/);
  });

  it("hides the column envelope only when the landing Ghost holds it", () => {
    const block = wideHeroBlock();
    expect(block).toMatch(
      /:global\(body:has\(\[data-landing-ghost-holds\]\)\) \.hero > \[data-block="seal"\] \{\s*display: none;\s*\}/,
    );
  });

  it("keeps the phone order unchanged: no grid rule below 900 px", () => {
    const phone = css.slice(0, css.indexOf("@media (min-width: 900px)"));
    expect(phone).not.toMatch(/\.hero \{[^}]*display: grid/);
  });

  it("gives the hero a minimum height that clears the Ghost and the Soil", () => {
    const block = wideHeroBlock();
    expect(block).toMatch(
      /\.hero \{\s*padding-top: 0;\s*min-height: calc\(var\(--soil-top, 74vh\) \+ var\(--soil-band, 14vh\) - 5rem\);\s*\}/,
    );
  });

  it("keeps the phone hero free of that minimum height", () => {
    const phone = css.slice(0, css.indexOf("@media (min-width: 900px)"));
    expect(phone).not.toMatch(/\.hero \{[^}]*min-height/);
  });

  it("keeps the first sentence on one line at 900 px and wider", () => {
    expect(css).toMatch(/\.first \{\s*white-space: nowrap;\s*\}/);
  });
});

describe("landing hero stacking rule below 600 px", () => {
  it("puts the actions in order 1 so they follow the hero seal box", () => {
    expect(phoneBlock()).toMatch(/\.actions \{\s*order: 1;\s*\}/);
  });

  it("tightens the hero spacing and line height on phone widths", () => {
    const block = phoneBlock();
    expect(block).toMatch(/\.hero \{\s*gap: 1rem;\s*padding-top: 1rem;\s*\}/);
    expect(block).toMatch(/\.sentence \{\s*line-height: 1\.5;\s*\}/);
  });

  it("keeps the hero seal box at the envelope height, with no 71vh ghost reservation", () => {
    expect(phoneBlock()).not.toMatch(/71vh - 300px/);
    expect(css).toMatch(/\.sealFrame \{\s*width: min\(100%, 420px\);\s*\}/);
  });

  it("narrows the drawn Landing_Ghost placement through the Scene's --ghost-w", () => {
    expect(phoneBlock()).toMatch(
      /:global\(\[data-ghost-pit\]\) > div \{\s*--ghost-w: min\(20vh, 128px\);\s*\}/,
    );
  });
});
