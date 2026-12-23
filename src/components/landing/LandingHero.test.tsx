// Landing hero: its text, its calls to action and what it must not hold
//
// Render tests for LandingHero with realSealing and Demo_2_On on and off.
// Checks the one Accent button, its href and its label.

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LandingHero } from "./LandingHero";
import { LANDING_COPY } from "./copy";

function markup(realSealing?: boolean, demo2On = false): string {
  return renderToStaticMarkup(
    <LandingHero demo2On={demo2On} realSealing={realSealing} />,
  );
}

/** The class attribute values of every element that carries the Accent class. */
function accentCount(html: string): number {
  return (html.match(/class="[^"]*accent[^"]*"/g) ?? []).length;
}

describe("LandingHero while REAL_SEALING is off", () => {
  it("renders no primary call to action, by default too", () => {
    for (const html of [markup(false), markup()]) {
      expect(html).not.toContain('data-cta="primary"');
      expect(html).not.toContain('href="/seal"');
      expect(accentCount(html)).toBe(0);
      expect(html).not.toContain(LANDING_COPY.primaryCta);
    }
  });

  it("still renders the eyebrow, the tagline as h1 and the sentence", () => {
    const html = markup(false);
    expect(html).toContain("The wax seal, resurrected.");
    expect(html).toMatch(/<h1[^>]*><span[^>]*data-hero-first=""[^>]*>Memory drifts with\u00a0time\.<\/span> A sealed <span[^>]*>letter\u00a0doesn&#x27;t\.<\/span><\/h1>/);
    expect(html).toContain("Seal what you believe now");
  });

  it("wraps the first sentence in its own span with the joined last two words", () => {
    const html = markup(false);
    const first = html.match(/<span ([^>]*data-hero-first[^>]*)>([^<]*)<\/span>/);
    expect(first).not.toBeNull();
    expect(first?.[2]).toBe("Memory drifts with\u00a0time.");
    expect(first?.[2]).not.toContain("with time.");
  });
});

describe("LandingHero while REAL_SEALING is on", () => {
  it("renders exactly one Accent button, to /seal", () => {
    const html = markup(true);
    expect(accentCount(html)).toBe(1);
    const link = html.match(/<a ([^>]*data-cta="primary"[^>]*)>([^<]*)<\/a>/);
    expect(link?.[1]).toContain('href="/seal"');
    expect(link?.[2]).toBe(LANDING_COPY.primaryCta);
  });

  it("renders no separate quiet link to /seal", () => {
    const html = markup(true);
    expect(html.split('href="/seal"').length - 1).toBe(1);
    expect(html).not.toContain("data-real-seal");
  });

  it("renders no secondary call to action while Demo_2_On is off", () => {
    const html = markup(true);
    expect(html).not.toContain('data-cta="secondary"');
    expect(html).not.toContain("/demo/live");
  });
});

describe("LandingHero secondary call to action while Demo_2_On", () => {
  // Pins the current wording. The Rehearsal_Line the spec names is not in
  // src/components/live yet, so the text is kept unchanged.
  it("renders the outlined link to /demo/live with the current wording", () => {
    const html = markup(true, true);
    const link = html.match(
      /<a ([^>]*)>Seal your own\. It opens 30 seconds after you seal it\.<\/a>/,
    );
    expect(link).not.toBeNull();
    expect(link?.[1]).toContain('href="/demo/live"');
    expect(link?.[1]).toContain('data-cta="secondary"');
  });
});

describe("LandingHero blocks and reserved ghost box", () => {
  it("carries data-block on every content block", () => {
    const html = markup(true);
    for (const block of ["eyebrow", "headline", "sentence", "actions", "seal"]) {
      expect(html).toContain(`data-block="${block}"`);
    }
  });

  it("places the hero seal box after the calls to action", () => {
    const html = markup(true);
    expect(html.indexOf('data-block="actions"')).toBeLessThan(
      html.indexOf('data-block="seal"'),
    );
    expect(html).toContain("data-landing-seal");
  });
});
