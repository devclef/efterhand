// The app-level not-found page in the new look (spec 22, design.md "No letter
// here"): the hooks, the final words, one link home, and no ghost.

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NOT_FOUND_COPY } from "@/components/not-found/copy";
import { UI_COPY } from "@/components/ui/copy";

import NotFound, { metadata } from "./not-found";

const copy = NOT_FOUND_COPY.page;
const html = renderToStaticMarkup(createElement(NotFound));

describe("app not-found page", () => {
  it("sets the new look's hooks on the page root", () => {
    expect(html).toMatch(/^<div [^>]*data-look="22"/);
    expect(html).toContain('data-screen="not-found"');
  });

  it("has one h1 and one filled button", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html.match(/data-primary/g)).toHaveLength(1);
  });

  it("shows the words from design.md and says what happened", () => {
    expect(copy.heading).toBe("Nothing here");
    expect(copy.home).toBe("Go to the home page");
    expect(html).toContain(`>${copy.heading}</h1>`);
    expect(html).toContain(copy.body);
  });

  it("links only to the home page, from the wordmark and the filled button", () => {
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(["/", "/"]);
    expect(html).toContain(`data-primary="" href="/">${copy.home}<`);
    expect(html).toContain(`>${NOT_FOUND_COPY.wordmark}</a>`);
  });

  it("draws no ghost and none of the old look", () => {
    expect(html).not.toContain("data-ghost");
    expect(html).not.toContain("data-soil-canvas");
    expect(html).not.toContain("data-ceremony=");
    expect(html).not.toContain("data-topbar");
  });

  it("exports the shared Not found title", () => {
    expect(metadata.title).toBe(UI_COPY.pageMeta.notFound.title);
  });
});

// A loading.tsx above a route makes Next.js stream the page with status 200
// before notFound() runs, so /l/nope answered 200. With none of these files,
// the built app answers 404 for /l/nope and /l/%25%25bad (checked with curl).
describe("not-found status", () => {
  const app = dirname(fileURLToPath(import.meta.url));

  it.each(["loading.tsx", "l/loading.tsx", "l/[id]/loading.tsx"])(
    "has no %s above the not-found routes",
    (file) => {
      expect(existsSync(join(app, file))).toBe(false);
    },
  );
});
