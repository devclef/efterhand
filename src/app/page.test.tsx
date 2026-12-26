import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home, { dynamic, metadata } from "./page";
import { BRAND_COPY } from "@/components/brand/copy";
import { HOME_COPY } from "@/components/home/copy";
import { pageMetadata } from "@/lib/page-metadata";

/**
 * Markup tests for `/`. Renders with `renderToStaticMarkup` and
 * `createElement`, no DOM library and no JSX.
 *
 * Home has its own footer. The root layout adds none (#142).
 */

const HOW_HREF = "/how-it-is-sealed";
const SOURCE_HREF = "https://github.com/devclef/efterhand";

/** Markup of the page alone. */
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

describe("globals.css after the old look (#142)", () => {
  const css = readFileSync(
    fileURLToPath(new URL("./globals.css", import.meta.url)),
    "utf8",
  ).replace(/\/\*[\s\S]*?\*\//g, "");

  it("has no landing, ghost or soil rule left", () => {
    expect(css).not.toMatch(/data-landing|landingBelow|ghost|soil/i);
  });

  it("has no data-look switch left", () => {
    expect(css).not.toContain("data-look");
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
