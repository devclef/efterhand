import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home, { dynamic, metadata } from "./page";
import { Footer } from "@/components/ui/Footer";
import { BRAND_COPY } from "@/components/brand/copy";
import { HOME_COPY } from "@/components/home/copy";
import { pageMetadata } from "@/lib/page-metadata";

/**
 * Markup tests for `/`. Renders with `renderToStaticMarkup` and
 * `createElement`, no DOM library and no JSX.
 *
 * Home has its own footer. The shared footer from the root layout is hidden on
 * it (globals.css), but stays on the pages that have not moved to the new look,
 * so its links are checked here too.
 */

const HOW_HREF = "/how-it-is-sealed";
const SOURCE_HREF = "https://github.com/devclef/efterhand";

/** Markup of the page alone, without the footer the root layout adds. */
function renderPage(): string {
  return renderToStaticMarkup(createElement(Home));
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

describe("home page settings", () => {
  it("keeps the site title and description, and renders per request", () => {
    expect(metadata).toEqual(pageMetadata(null, "/"));
    expect(dynamic).toBe("force-dynamic");
  });
});

describe("home page markup (B1)", () => {
  beforeEach(() => {
    vi.stubEnv("RP_ID", "localhost");
    vi.stubEnv("REAL_SEALING", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders the headline as the one h1, the paragraph and the Tagline as the last h2, with no eyebrow", () => {
    const html = renderPage();
    expect(textOf(html)).not.toContain(BRAND_COPY.eyebrow);
    expect(countOf(html, "<h1")).toBe(1);

    const headline = /<h1[^>]*>(.*?)<\/h1>/s.exec(html);
    expect(textOf(headline?.[1] ?? "")).toBe("Read what you believed, in hindsight.");
    expect(textOf(html)).toContain(HOME_COPY.text);

    const h2s = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/gs)];
    expect(textOf(h2s.at(-1)?.[1] ?? "")).toBe(BRAND_COPY.tagline);
    expect(countOf(textOf(html), BRAND_COPY.tagline)).toBe(1);
  });

  it("renders exactly one primary button, the first of two links to /seal", () => {
    const html = renderPage();
    expect(html.match(/<[^>]*\sdata-primary[^>]*>/g)).toHaveLength(1);

    const links = html.match(/<a [^>]*href="\/seal"[^>]*>/g) ?? [];
    expect(links).toHaveLength(2);
    expect(links[0]).toContain("data-primary");
    expect(links[1]).not.toContain("data-primary");

    const anchors = [...html.matchAll(/<a [^>]*href="\/seal"[^>]*>(.*?)<\/a>/gs)];
    expect(anchors.map((anchor) => textOf(anchor[1] ?? ""))).toEqual([HOME_COPY.write, HOME_COPY.write]);
  });

  it("links to no demo page", () => {
    expect(renderPage()).not.toContain('href="/demo');
  });

  it("renders no hackathon section", () => {
    const html = renderPage();
    expect(html).not.toContain('id="resurrected-title"');
    expect(html).not.toContain('id="coven-title"');
    expect(html).not.toContain("Why I built it");
  });

  it("links the How_Page exactly once, in its own footer", () => {
    const html = renderPage();
    expect(countOf(html, `href="${HOW_HREF}"`)).toBe(1);
    const footer = /<footer[\s>].*<\/footer>/s.exec(html)?.[0] ?? "";
    expect(countOf(footer, `href="${HOW_HREF}"`)).toBe(1);
  });

  it("links to one outside page, the source code (design.md Controls)", () => {
    const outside = [...renderPage().matchAll(/href="((?:https?:)?\/\/[^"]*)"/g)];
    expect(outside.map((match) => match[1])).toEqual([SOURCE_HREF]);
  });
});

describe("the shared footer on the pages that have not moved", () => {
  const footer = renderToStaticMarkup(createElement(Footer));

  it("has the How_Page link exactly once, as its only link", () => {
    expect(countOf(footer, `href="${HOW_HREF}"`)).toBe(1);
    expect(countOf(footer, "<a ")).toBe(1);
  });

  it("links to no source repository", () => {
    expect(footer).not.toContain("github.com");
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
    // action stay in the flow under the envelope.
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

describe("home page button does not depend on the settings", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(["", "off", "on"])("links it to /seal with REAL_SEALING=%j", (value) => {
    vi.stubEnv("REAL_SEALING", value);
    const html = renderPage();
    const link = /<a [^>]*href="\/seal"[^>]*>(.*?)<\/a>/s.exec(html);
    expect(link?.[0]).toContain("data-primary");
    expect(textOf(link?.[1] ?? "")).toBe(HOME_COPY.write);
    expect(countOf(html, 'href="/seal"')).toBe(2);
    expect(html).not.toContain("data-real-seal");
  });
});
