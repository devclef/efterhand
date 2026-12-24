// Landing hero: its text, its call to action and what it must not hold
//
// Render tests for LandingHero. Checks the one Accent button, its href and its label.

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LandingHero } from "./LandingHero";
import { LANDING_COPY } from "./copy";

function markup(): string {
  return renderToStaticMarkup(<LandingHero />);
}

/** The number of elements that carry the shared primary button class. */
function primaryCount(html: string): number {
  return (html.match(/class="[^"]*primary[^"]*"/g) ?? []).length;
}

describe("LandingHero text", () => {
  it("renders the tagline as h1 and the sentence, with no eyebrow (issue #4)", () => {
    const html = markup();
    expect(html).not.toContain("The wax seal, resurrected.");
    expect(html).not.toContain('data-block="eyebrow"');
    expect(html).toMatch(/<h1[^>]*><span[^>]*data-hero-first=""[^>]*>Memory drifts with\u00a0time\.<\/span> A sealed <span[^>]*>letter\u00a0doesn&#x27;t\.<\/span><\/h1>/);
    expect(html).toContain("Seal what you believe now");
  });

  it("wraps the first sentence in its own span with the joined last two words", () => {
    const html = markup();
    const first = html.match(/<span ([^>]*data-hero-first[^>]*)>([^<]*)<\/span>/);
    expect(first).not.toBeNull();
    expect(first?.[2]).toBe("Memory drifts with\u00a0time.");
    expect(first?.[2]).not.toContain("with time.");
  });
});

describe("LandingHero call to action", () => {
  it("renders exactly one shared primary button, a link to /seal", () => {
    const html = markup();
    expect(primaryCount(html)).toBe(1);
    expect(html).not.toMatch(/class="[^"]*accent[^"]*"/);
    const link = html.match(/<a ([^>]*data-cta="primary"[^>]*)>([^<]*)<\/a>/);
    expect(link?.[1]).toContain('href="/seal"');
    expect(link?.[1]).toMatch(/class="[^"]*primary[^"]*cta[^"]*"/);
    expect(link?.[2]).toBe(LANDING_COPY.primaryCta);
  });

  it("renders no separate quiet link to /seal", () => {
    const html = markup();
    expect(html.split('href="/seal"').length - 1).toBe(1);
    expect(html).not.toContain("data-real-seal");
  });

  it("renders no secondary call to action", () => {
    const html = markup();
    expect(html).not.toContain('data-cta="secondary"');
    expect(html).not.toContain("/demo/live");
  });
});

describe("LandingHero blocks and reserved ghost box", () => {
  it("carries data-block on every content block", () => {
    const html = markup();
    for (const block of ["headline", "sentence", "actions", "seal"]) {
      expect(html).toContain(`data-block="${block}"`);
    }
  });

  it("places the hero seal box after the call to action", () => {
    const html = markup();
    expect(html.indexOf('data-block="actions"')).toBeLessThan(
      html.indexOf('data-block="seal"'),
    );
    expect(html).toContain("data-landing-seal");
  });
});
