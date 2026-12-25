// Markup and source tests for How it is sealed at /how-it-is-sealed in the new
// look (spec 22, design.md "How it is sealed"). Rendered with
// `renderToStaticMarkup` in the node environment, like the other page tests.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HOW_COPY } from "@/components/how/copy";
import { LETTERS_HREF, OPEN_LETTER_HREF } from "@/components/letters/routes";

import HowItIsSealedPage from "./page";

const here = dirname(fileURLToPath(import.meta.url));
const html = renderToStaticMarkup(createElement(HowItIsSealedPage));
const text = html
  .replace(/<[^>]*>/g, " ")
  .replace(/&#x27;/g, "'")
  .replace(/\s+/g, " ");
const pageSource = readFileSync(resolve(here, "page.tsx"), "utf8");
const cssSource = readFileSync(resolve(here, "page.module.css"), "utf8");

describe("How it is sealed in the new look", () => {
  it("has data-look=22 and data-screen=how on the page root", () => {
    // React may hoist an image preload <link> ahead of the root.
    const root = /<div\b[^>]*>/.exec(html)?.[0] ?? "";
    expect(root).toContain('data-look="22"');
    expect(root).toContain('data-screen="how"');
  });

  it("has exactly one h1, with the new heading", () => {
    expect(HOW_COPY.heading).toBe("We keep your letter. We cannot read it.");
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain(`>${HOW_COPY.heading}</h1>`);
  });

  it("puts the lead after the heading and the list before the sections", () => {
    const h1At = html.indexOf("<h1");
    const listAt = html.indexOf("<ol");
    expect(html.indexOf(HOW_COPY.lead)).toBeGreaterThan(h1At);
    expect(listAt).toBeGreaterThan(h1At);
    expect(html.indexOf("<section")).toBeGreaterThan(listAt);
  });

  it("renders the five statements as a numbered list, in order", () => {
    const list = /<ol[\s\S]*?<\/ol>/.exec(html)?.[0] ?? "";
    expect(list.match(/<li[\s>]/g)).toHaveLength(5);
    let last = -1;
    for (const statement of HOW_COPY.statements) {
      const at = list.indexOf(`>${statement.title}</h2>`);
      expect(at).toBeGreaterThan(last);
      last = at;
    }
  });

  it("lists what Efterhand can see in the fifth statement", () => {
    const fifth = HOW_COPY.statements[4];
    expect(fifth.id).toBe("what-we-see");
    expect(text).toContain(fifth.body);
    expect(fifth.body).toMatch(/which letters share a passkey/);
    expect(fifth.body).toMatch(/not their names/);
  });

  it("says that a lost passkey leaves letters with no backup key locked", () => {
    expect(text).toMatch(/If you lose the passkey, every letter that has no backup key stays locked\./);
  });

  it("keeps the four sections as h2 sections, in order", () => {
    expect(HOW_COPY.sections.map((s) => s.id)).toEqual([
      "one-site",
      "needs-server",
      "fingerprint",
      "browser-risk",
    ]);
    expect(html.match(/<section[\s>]/g)).toHaveLength(4);
    for (const section of HOW_COPY.sections) {
      expect(html).toMatch(new RegExp(`<section[^>]*><h2[^>]*>${section.title}</h2>`));
      expect(text).toContain(section.body);
    }
    expect(html.match(/<h2[\s>]/g)).toHaveLength(9);
  });

  it("has no 'proves' wording", () => {
    expect(text).not.toMatch(/\bprov(e|es|ed|ing|en)\b|\bproof\b/i);
  });

  it("has no exclamation marks", () => {
    expect(text).not.toContain("!");
  });

  it("names no host name or domain in the text", () => {
    expect(text).not.toMatch(/\b[a-z0-9-]+\.(com|org|net|se|io|app|dev)\b/i);
    expect(text).not.toMatch(/localhost/i);
  });
});

describe("How it is sealed header, wax and footer", () => {
  it("links the wordmark to / and the header to finished pages", () => {
    const header = /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? "";
    expect(header).toContain('href="/"');
    expect(header).toContain(`href="${LETTERS_HREF}"`);
    expect(header).toContain(`href="${OPEN_LETTER_HREF}"`);
  });

  it("shows one decorative sealed wax", () => {
    const imgs = html.match(/<img\b[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toContain('alt=""');
    expect(imgs[0]).toContain('data-wax="sealed"');
  });

  it("ends with the footer line", () => {
    expect(html).toMatch(/<footer[\s\S]*How it is sealed[\s\S]*<\/footer>/);
  });

  it("has no filled button", () => {
    expect(html).not.toContain("data-primary");
  });
});

describe("How it is sealed drops the old look", () => {
  it("uses no Scene shell, ghost, soil, canvas or demo chip", () => {
    expect(pageSource).not.toMatch(/ceremony\/scene|SceneShell/);
    expect(html).not.toMatch(/data-ghost|data-soil|data-topbar|<canvas/);
  });

  it("uses only the spec 22 tokens and no old-look class names", () => {
    expect(cssSource).not.toMatch(/--text\b|--text-on-desk|--font-serif|--font-sans|#[0-9a-f]{3,8}\b/i);
    expect(cssSource).not.toMatch(/\.(page|heading-serif|mapping|subheading|link|parchment|ghost|soil)\b/);
  });

  it("sets no font size under 16 px", () => {
    for (const [, value, unit] of cssSource.matchAll(/font-size:[^;]*?(\d+(?:\.\d+)?)(px|rem)/g)) {
      const px = unit === "rem" ? Number(value) * 16 : Number(value);
      expect(px).toBeGreaterThanOrEqual(16);
    }
  });

  it("caps the heading at 52 px so its first sentence holds one desktop line", () => {
    const heading = cssSource.match(/\.heading\s*\{[^}]*\}/)?.[0] ?? "";
    const clamp = heading.match(/font-size:\s*clamp\([^,]+,[^,]+,\s*(\d+(?:\.\d+)?)rem\)/);
    expect(clamp).not.toBeNull();
    expect(Number(clamp?.[1]) * 16).toBeLessThanOrEqual(52);
  });
});

describe("How it is sealed imports (R18.7)", () => {
  it("imports nothing from lib/crypto, lib/cards or lib/ics", () => {
    const imports =
      pageSource.match(/from\s+["'][^"']+["']|import\s+["'][^"']+["']/g) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) {
      expect(line).not.toMatch(/lib\/crypto|lib\/cards|lib\/ics/);
    }
  });

  it("is a server component with no client directive of its own", () => {
    expect(pageSource).not.toMatch(/["']use client["']/);
  });
});
