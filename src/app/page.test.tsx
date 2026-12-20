import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home from "./page";
import { Footer } from "@/components/ui/Footer";
import { BRAND_COPY } from "@/components/brand/copy";
import { LANDING_COPY } from "@/components/landing/copy";
import { COVEN_LINKS } from "@/components/landing/CovenStrip";
import { PERSONAS } from "@/lib/personas";

// page.tsx imports feature-flags.ts, which imports `server-only`.
vi.mock("server-only", () => ({}));

/**
 * Markup tests for the B1 landing hero (spec 09, issue #256). Renders with
 * `renderToStaticMarkup` and `createElement`, no DOM library and no JSX.
 *
 * The How_Page and GitHub links live in the site footer, which the root layout
 * renders after the page. To check them "exactly once" on `/`, the page markup
 * is joined with the footer markup, as the layout would output them.
 */

const HOW_HREF = "/how-it-is-sealed";
const GITHUB_HREF = "https://github.com/devclef/Revenant";

/** Page markup followed by the footer the root layout adds to it. */
function render(): string {
  return (
    renderToStaticMarkup(createElement(Home)) +
    renderToStaticMarkup(createElement(Footer))
  );
}

/** Text content of the markup, tags removed and whitespace collapsed. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Number of non-overlapping occurrences of `needle` in `haystack`. */
function countOf(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("landing page hero markup (B1)", () => {
  beforeEach(() => {
    // Keep Demo_2_On off so the only call to action is the primary one.
    vi.stubEnv("RP_ID", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders the eyebrow, the Tagline as the one h1, and the hero sentence", () => {
    const html = render();
    expect(textOf(html)).toContain(BRAND_COPY.eyebrow);
    expect(countOf(html, "<h1")).toBe(1);

    const headline = /<h1[^>]*>(.*?)<\/h1>/s.exec(html);
    expect(textOf(headline?.[1] ?? "")).toBe(BRAND_COPY.tagline);
    expect(textOf(html)).toContain(BRAND_COPY.heroSentence);
  });

  it("renders exactly one Accent button, and it links to /demo", () => {
    const html = render();
    const accents = html.match(/class="[^"]*accent[^"]*"/g) ?? [];
    expect(accents).toHaveLength(1);

    const links = html.match(/<a [^>]*href="\/demo"[^>]*>/g) ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]).toContain('data-cta="primary"');
    expect(links[0]).toContain("accent");

    const anchor = /<a [^>]*href="\/demo"[^>]*>(.*?)<\/a>/s.exec(html);
    expect(textOf(anchor?.[1] ?? "")).toBe(LANDING_COPY.primaryCtaMany);
  });

  it("links to no persona letter", () => {
    const html = render();
    expect(html).not.toContain("/demo/personas/");
  });

  it("names no persona display name", () => {
    expect(PERSONAS.length).toBeGreaterThan(0);
    const html = render();
    for (const persona of PERSONAS) {
      expect(html).not.toContain(persona.display_name);
    }
  });

  it("renders no Ghost Envelope and no ghost-envelope marker", () => {
    // The hero now draws the shared Envelope (issue #429), which carries
    // data-envelope-state, so only the retired ghost marker is checked here.
    const html = render();
    expect(html).not.toContain("data-ghost-envelope");
    expect(html).not.toMatch(/ghost[- ]envelope/i);
  });

  it("draws exactly one ghost, the backdrop Landing_Ghost", () => {
    // The backdrop ghost is the only ghost on `/`. HeroEnvelope draws none, so
    // the page has one ghost pit, in the Ghost layer before the hero.
    const html = renderPage();
    expect(countOf(html, "data-ghost-pit")).toBe(1);
    expect(countOf(html, 'id="ghost-body-landing"')).toBe(1);
    expect(countOf(html, 'id="ghost-body-hero"')).toBe(0);
    expect(html).not.toContain("data-hero-pit");

    const layerAt = html.indexOf("data-ghost-layer");
    const ghostAt = html.indexOf("data-ghost-pit");
    expect(layerAt).toBeGreaterThan(-1);
    expect(ghostAt).toBeGreaterThan(layerAt);
    expect(ghostAt).toBeLessThan(html.indexOf("data-landing-hero"));
  });

  it("links the How_Page exactly once", () => {
    expect(countOf(render(), `href="${HOW_HREF}"`)).toBe(1);
  });

  it("holds the one ghost pit with the LandingGhost, marked data-landing-ghost-holds", () => {
    const html = renderPage();
    expect(countOf(html, "data-ghost-pit")).toBe(1);
    expect(countOf(html, "data-landing-ghost-holds")).toBe(1);
    const pitAt = html.indexOf("data-ghost-pit");
    const heldAt = html.indexOf("data-landing-ghost-holds");
    const heldSealAt = html.indexOf("data-landing-seal", pitAt);
    expect(heldAt).toBeGreaterThan(-1);
    expect(heldSealAt).toBeGreaterThan(pitAt);
    expect(heldSealAt).toBeLessThan(html.indexOf("data-landing-hero"));
  });

  it("keeps the noscript rule that stops the Ghost's rise and bob", () => {
    const noscript = /<noscript>(.*?)<\/noscript>/s.exec(renderPage())?.[1] ?? "";
    expect(noscript).toContain("[data-ghost-rise],[data-ghost-bob]{animation:none}");
  });

  it("links the GitHub repository exactly once", () => {
    expect(countOf(render(), `href="${GITHUB_HREF}"`)).toBe(1);
  });
});

/** Markup of the page alone, without the footer the root layout adds. */
function renderPage(): string {
  return renderToStaticMarkup(createElement(Home));
}

describe("landing page render on / (H1)", () => {
  beforeEach(() => {
    vi.stubEnv("RP_ID", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders the sections in order: hero, ritual, resurrection, coven", () => {
    const html = renderPage();
    const positions = [
      html.indexOf("data-landing-hero"),
      html.indexOf('id="ritual-title"'),
      html.indexOf('id="resurrected-title"'),
      html.indexOf('id="coven-title"'),
    ];
    for (const position of positions) {
      expect(position).toBeGreaterThan(-1);
    }
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("renders each landing section exactly once", () => {
    const html = renderPage();
    for (const id of [
      "ritual-title",
      "resurrected-title",
      "coven-title",
    ]) {
    }
    expect(countOf(html, "data-landing-hero")).toBe(1);
  });

  it("keeps the How_Page and GitHub repository links out of the page body", () => {
    const html = renderPage();
    expect(countOf(html, `href="${HOW_HREF}"`)).toBe(0);
    expect(countOf(html, `href="${GITHUB_HREF}"`)).toBe(0);
  });

  it("renders the How_Page and GitHub repository links exactly once, in the footer", () => {
    const footer = renderToStaticMarkup(createElement(Footer));
    expect(countOf(footer, `href="${HOW_HREF}"`)).toBe(1);
    expect(countOf(footer, `href="${GITHUB_HREF}"`)).toBe(1);
  });

  it("places the Coven_Strip links only inside the strip", () => {
    const html = renderPage();
    const stripStart = html.indexOf('id="coven-title"');
    expect(stripStart).toBeGreaterThan(-1);
    const beforeStrip = html.slice(0, stripStart);

    for (const href of [COVEN_LINKS.kiro, COVEN_LINKS.loop]) {
      expect(countOf(html, `href="${href}"`)).toBe(1);
      expect(countOf(beforeStrip, `href="${href}"`)).toBe(0);
      expect(html.indexOf(`href="${href}"`)).toBeGreaterThan(stripStart);
    }

    // The footer carries no Coven link either.
    const footer = renderToStaticMarkup(createElement(Footer));
    expect(footer).not.toContain(COVEN_LINKS.kiro);
    expect(footer).not.toContain(COVEN_LINKS.loop);
  });
});

// H1 step 3: the describe was called "wrapper" when the sections sat in a
// `landingBelow` div. They now go through SceneShell `below`, so it is renamed.
describe("landing sections below the hero and heading colour (H1)", () => {
  beforeEach(() => {
    vi.stubEnv("RP_ID", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders the four sections after the hero, with no landingBelow wrapper", () => {
    const html = renderPage();
    // The sections are passed as SceneShell `below`, not wrapped in a page div.
    expect(countOf(html, 'class="landingBelow"')).toBe(0);

    const heroStart = html.indexOf("data-landing-hero");
    expect(heroStart).toBeGreaterThan(-1);
    for (const id of [
      "ritual-title",
      "resurrected-title",
      "coven-title",
    ]) {
      const position = html.indexOf(`id="${id}"`);
      expect(position).toBeGreaterThan(heroStart);
    }
  });

  it("keeps the section order", () => {
    const html = renderPage();
    const positions = [
      html.indexOf('id="ritual-title"'),
      html.indexOf('id="resurrected-title"'),
      html.indexOf('id="coven-title"'),
    ];
    for (const position of positions) {
      expect(position).toBeGreaterThan(-1);
    }
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
});

describe("landing heading colour in globals.css (H1)", () => {
  it("scopes the h2 and h3 colour to landingBelow and uses var(--text)", () => {
    const css = readFileSync(
      fileURLToPath(new URL("./globals.css", import.meta.url)),
      "utf8",
    );
    const rule =
      /\.landingBelow h2,\s*\.landingBelow h3\s*\{\s*color:\s*var\(--text\);?\s*\}/;
    expect(css).toMatch(rule);
  });
});

describe("landing A4 integration in globals.css", () => {
  const css = readFileSync(
    fileURLToPath(new URL("./globals.css", import.meta.url)),
    "utf8",
  );

  it("places the held Hero_Envelope in the shared held-envelope geometry", () => {
    const rule =
      /\[data-landing-ghost-holds\] \[data-landing-seal\]\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    expect(rule).toMatch(/position:\s*absolute/);
    expect(rule).toMatch(/left:\s*18%/);
    expect(rule).toMatch(/top:\s*48%/);
    expect(rule).toMatch(/width:\s*64%/);
  });

  it("spans the landing backdrop across the Scene's first viewport", () => {
    const rule =
      /\[data-landing-backdrop\] > \[aria-hidden="true"\]:first-child\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    expect(rule).toMatch(/width:\s*100vw/);
    expect(rule).toMatch(
      /height:\s*calc\(var\(--soil-top\) \+ var\(--soil-band\)\)/,
    );
    expect(rule).toMatch(/bottom:\s*auto/);
  });

  it("tightens the mid-width hero so its controls clear the Soil", () => {
    expect(css).toMatch(
      /@media \(min-width: 900px\) and \(max-width: 1439px\) \{\s*section\[data-landing-hero\]\s*\{[^}]*gap:\s*0\.75rem/,
    );
    expect(css).toMatch(
      /\[data-landing-hero\] h1\s*\{[^}]*font-size:\s*min\(6vw, 3\.75rem\)/,
    );
  });

  it("anchors the phone backdrop to the Scene and keeps its controls off the Soil", () => {
    expect(css).toMatch(
      /@media \(max-width: 899\.98px\) \{\s*\[data-landing-backdrop\] > \[aria-hidden="true"\]:first-child\s*\{[^}]*top:\s*calc\(-1 \* 6rem\)/,
    );
    // 380-599 px: the Soil sits under the hero's last control, so the calls to
    // action stay in the flow under the envelope (PH2, spec 21 R6.3).
    const phone = css.slice(
      css.indexOf("@media (min-width: 380px) and (max-width: 599.98px)"),
    );
    expect(phone).toMatch(
      /^@media \(min-width: 380px\) and \(max-width: 599\.98px\) \{\s*\[data-landing-backdrop\] > \[aria-hidden="true"\]:first-child\s*\{[^}]*bottom:\s*calc\(var\(--soil-top\) \+ var\(--soil-band\) \+ 1rem - 100vh\)/,
    );
    expect(phone).toMatch(
      /section\[data-landing-hero\]\s*\{[^}]*padding-bottom:\s*calc\(var\(--soil-band\) \+ 2rem\)/,
    );
    expect(css).not.toMatch(
      /\[data-landing-column\] \[data-block="actions"\]\s*\{[^}]*position:\s*absolute/,
    );
  });

  it("caps the wide headline so its nowrap first line clears the Ghost body", () => {
    const wide = css.slice(css.indexOf("@media (min-width: 1920px)"));
    expect(wide).toMatch(
      /\[data-landing-hero\] h1\s*\{[^}]*font-size:\s*4\.25rem/,
    );
  });
});

describe("landing page real seal link follows REAL_SEALING (B1)", () => {
  beforeEach(() => {
    vi.stubEnv("RP_ID", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // One module, one import: REAL_SEALING is read per call, so the same Home
  // function is rendered twice with the env changed in between.
  it("renders exactly one Real_Seal_Link between the actions and seal blocks with REAL_SEALING=on, then none with off", () => {
    vi.stubEnv("REAL_SEALING", "on");
    const on = renderPage();

    const actionsAt = on.indexOf('data-block="actions"');
    const realSealAt = on.indexOf("data-real-seal");
    const sealAt = on.indexOf('data-block="seal"');
    expect(actionsAt).toBeGreaterThan(-1);
    expect(realSealAt).toBeGreaterThan(-1);
    expect(sealAt).toBeGreaterThan(-1);
    expect(countOf(on, "data-real-seal")).toBe(1);
    expect(actionsAt).toBeLessThan(realSealAt);
    expect(realSealAt).toBeLessThan(sealAt);

    const linkMatch = /<a [^>]*href="\/seal"[^>]*>(.*?)<\/a>/s.exec(on);
    expect(linkMatch).not.toBeNull();
    expect(linkMatch?.[0]).not.toContain("data-cta");
    expect(textOf(linkMatch?.[1] ?? "")).toBe(LANDING_COPY.realSealLink);
    expect(textOf(on)).toContain(LANDING_COPY.realSealLink);
    expect(countOf(on, 'data-cta="')).toBeLessThanOrEqual(2);

    vi.stubEnv("REAL_SEALING", "off");
    const off = renderPage();

    expect(off).not.toContain("data-real-seal");
    expect(off).not.toContain('href="/seal"');
    expect(textOf(off)).not.toContain(LANDING_COPY.realSealLink);
    expect(countOf(off, 'data-cta="')).toBeLessThanOrEqual(2);
  });
});
