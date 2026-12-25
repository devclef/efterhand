// Markup and source tests for the How_Page at /how-it-is-sealed. Rendered with
// `renderToStaticMarkup` in the node environment, like the other page tests.
// They check that every statement and section is on the page, that there is
// exactly one h1, and that the page's source imports nothing from lib/crypto,
// lib/cards or lib/ics.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HOW_COPY } from "@/components/how/copy";
import { SCENE_COPY } from "@/components/ceremony/scene/copy";

import HowItIsSealedPage from "./page";

const here = dirname(fileURLToPath(import.meta.url));
const html = renderToStaticMarkup(createElement(HowItIsSealedPage));

describe("How_Page headings", () => {
  it("renders exactly one h1 with the page heading", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain(`>${HOW_COPY.heading}</h1>`);
  });

  it("opens with the heading, the lead and the five statements before any section", () => {
    expect(HOW_COPY.heading).toBe("We keep your letter. We cannot read it.");
    const h1At = html.indexOf(`>${HOW_COPY.heading}</h1>`);
    const listAt = html.indexOf("<ol");
    const firstSectionAt = html.indexOf("<section");
    expect(h1At).toBeGreaterThanOrEqual(0);
    expect(html.indexOf(HOW_COPY.lead)).toBeGreaterThan(h1At);
    expect(listAt).toBeGreaterThan(h1At);
    expect(firstSectionAt).toBeGreaterThan(listAt);
    expect(html.match(/<ol[\s\S]*<\/ol>/)?.[0].match(/<li>/g)).toHaveLength(5);
  });

  it("renders the five statement and four section headings as h2", () => {
    expect(html.match(/<h2[\s>]/g)).toHaveLength(9);
    for (const item of [...HOW_COPY.statements, ...HOW_COPY.sections]) {
      expect(html).toContain(`>${item.title}</h2>`);
      expect(html.replace(/&#x27;/g, "'")).toContain(item.body);
    }
  });
});

describe("How_Page Top_Bar and plain Scene (issue #31)", () => {
  it("renders no Demo chip in the Top_Bar", () => {
    expect(html).not.toContain('data-topbar-slot="chip"');
    expect(html).not.toContain(`>${SCENE_COPY.demoChip}<`);
  });

  it("has no Soil strip, canvas or Ghost, so the plain page gets no backdrop", () => {
    expect(html).not.toContain("data-soil-strip");
    expect(html).not.toContain("<canvas");
    expect(html).not.toMatch(/data-ghost\b/);
  });
});

describe("How_Page wordmark link (R3.4, R11.2)", () => {
  it("links the wordmark to the landing page", () => {
    const wordmark = /<a\b[^>]*data-wordmark[^>]*>/.exec(html)?.[0] ?? "";
    expect(wordmark).toContain('href="/"');
  });
});

describe("How_Page without test letters or a host name (issue #31)", () => {
  it("has no test-letter section", () => {
    expect(HOW_COPY.sections.map((s) => s.id)).not.toContain("test-letters");
    expect(html).not.toMatch(/test letters?/i);
  });

  it("names no host name or domain in the rendered page or its copy", () => {
    const text = html.replace(/<[^>]*>/g, " ");
    expect(text).not.toMatch(/\b[a-z0-9-]+\.(com|org|net|se|io|app|dev)\b/i);
    expect(text).not.toMatch(/efterhand\.|localhost/i);
    expect(JSON.stringify(HOW_COPY)).not.toMatch(/\.(com|org|net|se|io|app|dev)\b/i);
  });
});

describe("How_Page copy rules (R18.6)", () => {
  it("has no exclamation marks in any rendered text", () => {
    expect(HOW_COPY.heading).not.toContain("!");
    for (const section of [...HOW_COPY.statements, ...HOW_COPY.sections]) {
      expect(section.title).not.toContain("!");
      expect(section.body).not.toContain("!");
    }
    expect(html).not.toContain("!");
  });
});

describe("How_Page imports (R18.7)", () => {
  it("imports nothing from lib/crypto, lib/cards or lib/ics", () => {
    const source = readFileSync(resolve(here, "page.tsx"), "utf8");
    const imports =
      source.match(/from\s+["'][^"']+["']|import\s+["'][^"']+["']/g) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) {
      expect(line).not.toMatch(/lib\/crypto|lib\/cards|lib\/ics/);
    }
  });

  it("is a server component with no client directive of its own", () => {
    const source = readFileSync(resolve(here, "page.tsx"), "utf8");
    expect(source).not.toMatch(/["']use client["']/);
  });
});

describe("How_Page back link", () => {
  it("links back to the start page with the README text", () => {
    expect(HOW_COPY.backToStart).toBe("Back to the start");
    expect(html).toContain('href="/"');
    expect(html).toContain(`>${HOW_COPY.backToStart}</a>`);
  });
});
