// Markup and source tests for the How_Page at /how-it-is-sealed. Rendered with
// `renderToStaticMarkup` in the node environment, like the other page tests.
// They check that each required statement is on the page, that there is
// exactly one h1, and that the page's source imports nothing from lib/crypto,
// lib/cards or lib/ics.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BRAND_COPY } from "@/components/brand/copy";
import { HOW_COPY } from "@/components/how/copy";
import { SCENE_COPY } from "@/components/ceremony/scene/copy";
import { BRAND } from "@/lib/brand";

import HowItIsSealedPage from "./page";

const here = dirname(fileURLToPath(import.meta.url));
const html = renderToStaticMarkup(createElement(HowItIsSealedPage));

function sectionBody(id: string): string {
  const section = HOW_COPY.sections.find((s) => s.id === id);
  if (!section) throw new Error(`missing section ${id}`);
  return section.body;
}

describe("How_Page headings", () => {
  it("renders exactly one h1 with the page heading", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain(`>${HOW_COPY.heading}</h1>`);
  });

  it("opens with the seal heading and the Seal_Mapping table before any section", () => {
    expect(HOW_COPY.heading).toBe("How a letter is sealed");
    const h1At = html.indexOf(`>${HOW_COPY.heading}</h1>`);
    const tableAt = html.indexOf("<table");
    const firstSectionAt = html.indexOf("<h2");
    expect(h1At).toBeGreaterThanOrEqual(0);
    expect(tableAt).toBeGreaterThan(h1At);
    expect(firstSectionAt).toBeGreaterThan(tableAt);
  });

  it("renders the four Seal_Mapping rows from Brand_Copy with the column headers", () => {
    const text = html.replace(/&#x27;/g, "'");
    expect(html.match(/<tbody>[\s\S]*<\/tbody>/)?.[0].match(/<tr>/g)).toHaveLength(4);
    expect(text).toContain(HOW_COPY.mappingHeaders.seal);
    expect(text).toContain(HOW_COPY.mappingHeaders.product);
    for (const row of BRAND_COPY.sealMapping) {
      expect(text).toContain(row.seal);
      expect(text).toContain(row.product);
    }
  });

  it("renders the Seal_Mapping rows in Brand_Copy order as the lead of the page", () => {
    const text = html.replace(/&#x27;/g, "'");
    const rows = [...text.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map(
      (m) => [m[1], m[2]],
    );
    const firstRowAt = text.indexOf(`<td>${BRAND_COPY.sealMapping[0].seal}</td>`);
    expect(firstRowAt).toBeGreaterThan(text.indexOf(`>${HOW_COPY.heading}</h1>`));
    expect(firstRowAt).toBeLessThan(text.indexOf("<h2"));
    expect(rows.slice(-BRAND_COPY.sealMapping.length)).toEqual(
      BRAND_COPY.sealMapping.map((row) => [row.seal, row.product]),
    );
  });

  it("renders the six section headings as h2", () => {
    expect(html.match(/<h2[\s>]/g)).toHaveLength(6);
    for (const section of HOW_COPY.sections) {
      expect(html).toContain(`>${section.title}</h2>`);
    }
  });
});

describe("How_Page statements (R18.1 to R18.5)", () => {
  it("R18.1: the browser encrypts before sending, and the server stores the envelope, header, hash, time-lock secret and encrypted recall answers", () => {
    const body = sectionBody("browser-seals");
    expect(html).toContain(body);
    expect(body).toContain("encrypts the letter before anything is sent");
    expect(body).toContain("encrypted envelope");
    expect(body).toContain("unencrypted header");
    expect(body).toContain("time-lock secret");
  });

  it("R18.1: the server releases the time-lock secret only at or after the opening date, by its own clock", () => {
    const body = sectionBody("server-clock");
    expect(html).toContain(body);
    expect(body).toContain(
      "releases the time-lock secret only when its own clock is at or after the opening date",
    );
  });

  it("R18.1 and the date limitation: the DST limitation is stated in one sentence", () => {
    const body = sectionBody("server-clock");
    expect(body).toContain(
      "daylight saving time changes between sealing and opening",
    );
    expect(body).toContain("last hour before local midnight");
  });

  it("R18.2: passkey and backup key each open only after the date, and a lost passkey with no backup key loses the letter", () => {
    const body = sectionBody("two-ways-in");
    expect(html).toContain(body);
    expect(body).toContain(
      "Your passkey and your backup key can each open the letter",
    );
    expect(body).toContain("but only after the opening date");
    expect(body).toContain("Neither opens it before");
    expect(body).toContain(
      "A lost passkey with no backup key means the letter is lost",
    );
  });

  it("R18.3: opening needs this server, and sealed letters cannot open if the service or its database is gone", () => {
    const body = sectionBody("needs-server");
    expect(html).toContain(body);
    expect(body).toContain(
      `this ${BRAND.name} server must release its time-lock secret`,
    );
    expect(body).toContain(
      "If the service or its database is gone, sealed letters cannot be opened",
    );
  });

  it("R18.4: the Fingerprint is printed on the letter card, shown at opening, and 16 matching groups mean no change", () => {
    const body = sectionBody("fingerprint");
    expect(html).toContain(body);
    expect(body).toContain("printed on your letter card");
    expect(body).toContain("shown again when you open the letter");
    expect(body).toContain("all 16 groups match");
    expect(body).toContain("has not changed since it was sealed");
  });

  it("R18.5: letters sealed on this site count as test letters, and open only on the domain they were sealed on or with their backup key", () => {
    const body = sectionBody("test-letters");
    expect(html).toContain(body);
    expect(body).toContain("Letters sealed on this site count as test letters");
    expect(body).toContain(
      "only on the domain they were sealed on or with their backup key",
    );
  });
});

describe("How_Page Demo chip and plain Scene (spec 14 B1.1, D2)", () => {
  it("renders the Demo chip in the Top_Bar chip slot, after the wordmark", () => {
    const chip = /<span\b[^>]*data-topbar-slot="chip"[^>]*>([^<]*)<\/span>/.exec(html);
    expect(chip?.[1]).toBe(SCENE_COPY.demoChip);
    const wordmarkAt = html.indexOf("data-wordmark");
    expect(wordmarkAt).toBeGreaterThanOrEqual(0);
    expect(chip?.index ?? -1).toBeGreaterThan(wordmarkAt);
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

describe("How_Page copy rules (R18.6)", () => {
  it("has no exclamation marks in any rendered text", () => {
    expect(HOW_COPY.heading).not.toContain("!");
    for (const section of HOW_COPY.sections) {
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
