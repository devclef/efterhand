// The /l/[id] not-found page in the new look (spec 22, design.md "No letter
// here"): the hooks, the final words, only links to built routes, no ghost,
// and no request.

import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BUILT_ROUTES, letterNotFoundActions, NOT_FOUND_COPY, ROUTES } from "@/components/not-found/copy";
import { NotFoundView } from "@/components/not-found/NotFoundView";
import { UI_COPY } from "@/components/ui/copy";

import LetterNotFound, { metadata } from "./not-found";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const copy = NOT_FOUND_COPY.letter;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("the letter not-found page must not fetch");
    }),
  );
});

const render = () => renderToStaticMarkup(createElement(LetterNotFound));
const hrefs = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

describe("/l/[id] not-found page", () => {
  it("sets the new look's hooks on the page root", () => {
    const html = render();
    expect(html).toMatch(/^<div [^>]*data-look="22"/);
    expect(html).toContain('data-screen="not-found"');
    expect(html).not.toContain("data-fits");
  });

  it("has one h1 and one filled button", () => {
    const html = render();
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html.match(/data-primary/g)).toHaveLength(1);
  });

  it("shows the words from design.md", () => {
    expect(copy.heading).toBe("No letter here");
    expect(copy.body).toBe("This link does not match a letter. Check that you copied all of it.");
    expect(copy.tryAnother).toBe("Try another link");
    expect(copy.showLetters).toBe("Show my letters");

    const html = render();
    expect(html).toContain(`>${copy.heading}</h1>`);
    expect(html).toContain(copy.body);
    expect(html).toContain(`>${NOT_FOUND_COPY.wordmark}</a>`);
  });

  it("links only to routes that are built", () => {
    for (const href of hrefs(render())) {
      const page = href === "/" ? "page.tsx" : `${href.slice(1)}/page.tsx`;
      expect(existsSync(resolve(app, page)), href).toBe(true);
    }
  });

  it("marks a route built only when its page exists", () => {
    if (BUILT_ROUTES.open) expect(existsSync(resolve(app, "open/page.tsx"))).toBe(true);
    if (BUILT_ROUTES.letters) expect(existsSync(resolve(app, "letters/page.tsx"))).toBe(true);
  });

  it("offers Try another link and Show my letters once their routes are built", () => {
    const html = renderToStaticMarkup(
      createElement(NotFoundView, {
        heading: copy.heading,
        body: copy.body,
        secondaryVariant: "outlined",
        ...letterNotFoundActions({ open: true, letters: true }),
      }),
    );
    expect(html).toMatch(new RegExp(`data-primary="" href="${ROUTES.open}">${copy.tryAnother}<`));
    expect(html).toMatch(new RegExp(`<a [^>]*data-secondary=""[^>]*href="${ROUTES.letters}">${copy.showLetters}</a>`));
    expect(html).toMatch(new RegExp(`<nav [^>]*><a [^>]*href="${ROUTES.letters}">${copy.yourLetters}</a></nav>`));
  });

  it("shows no Show my letters and no header Your letters while /letters is not built", () => {
    expect(BUILT_ROUTES.letters).toBe(false);
    const html = render();
    expect(html).not.toContain(copy.showLetters);
    expect(html).not.toContain(copy.yourLetters);
    expect(html).not.toContain("<nav");
    expect(html).not.toContain("data-secondary");
  });

  it("draws Show my letters as an outlined button and adds the header link once /letters is built", async () => {
    vi.resetModules();
    vi.doMock("@/components/not-found/copy", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/components/not-found/copy")>()),
      BUILT_ROUTES: { open: false, letters: true },
    }));
    try {
      const { default: Page } = await import("./not-found");
      const html = renderToStaticMarkup(createElement(Page));
      expect(html.match(/data-primary/g)).toHaveLength(1);
      expect(html).toMatch(
        new RegExp(`<a [^>]*data-secondary=""[^>]*href="${ROUTES.letters}">${copy.showLetters}</a>`),
      );
      expect(html).toMatch(new RegExp(`<nav [^>]*><a [^>]*href="${ROUTES.letters}">${copy.yourLetters}</a></nav>`));
    } finally {
      vi.doUnmock("@/components/not-found/copy");
      vi.resetModules();
    }
  });

  it("goes to the home page and has no letters link while neither route is built", () => {
    const actions = letterNotFoundActions({ open: false, letters: false });
    expect(actions.primary).toEqual({ label: copy.home, href: ROUTES.home });
    expect(actions.secondary).toBeUndefined();
  });

  it("draws no ghost and none of the old look", () => {
    const html = render();
    expect(html).not.toContain("data-ghost");
    expect(html).not.toContain("data-soil-canvas");
    expect(html).not.toContain("data-topbar");
  });

  it("makes no API request during render", () => {
    render();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps the shared Not found title", () => {
    expect(metadata.title).toBe(UI_COPY.pageMeta.notFound.title);
  });
});
