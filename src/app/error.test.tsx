// The error boundary in the new look (spec 22, design.md "No letter here":
// errors get the not-found layout): the hooks, the copy, one filled button
// that calls reset(), a link home, no ghost and no motion. It never renders
// the error message or the digest.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ERROR_COPY } from "@/components/not-found/copy";

import ErrorPage from "./error";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "error.tsx"), "utf8");

const SECRET_MESSAGE = "db password is hunter2";
const DIGEST = "digest-7f3a9c";
const FORBIDDEN = /demo|judge|hackathon|kiro|wrong|caught|submit|!/i;
const copy = ERROR_COPY.page;

function failure(): Error & { digest?: string } {
  const error = new Error(SECRET_MESSAGE) as Error & { digest?: string };
  error.digest = DIGEST;
  return error;
}

const html = renderToStaticMarkup(createElement(ErrorPage, { error: failure(), reset: () => {} }));

/** Walks a rendered tree for the first native button. */
function findButton(node: unknown): { props: { onClick?: () => void } } | undefined {
  if (node === null || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findButton(child);
      if (hit) return hit;
    }
    return undefined;
  }
  const el = node as { type?: unknown; props?: Record<string, unknown> };
  if (el.type === "button") return el as { props: { onClick?: () => void } };
  if (typeof el.type === "function") {
    return findButton((el.type as (p: unknown) => unknown)(el.props));
  }
  return findButton(el.props?.children);
}

describe("error page", () => {
  it("sets the new look's hooks on the page root", () => {
    expect(html).toMatch(/^<div [^>]*data-look="22"/);
    expect(html).toContain('data-screen="not-found"');
  });

  it("has one h1 and one filled button", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html.match(/data-primary/g)).toHaveLength(1);
  });

  it("says what happened and what to do next", () => {
    expect(html).toContain(`>${copy.heading}</h1>`);
    expect(html).toContain(copy.body);
    expect(html).toMatch(new RegExp(`<button type="button"[^>]*data-primary=""[^>]*>${copy.retry}</button>`));
  });

  it("links only to the home page, from the wordmark and the text link", () => {
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(["/", "/"]);
    expect(html).toContain(`>${copy.home}</a>`);
  });

  it("draws the way home as an underlined text link, not a second button", () => {
    expect(html).toMatch(new RegExp(`<a [^>]*href="/"[^>]*>${copy.home}</a>`));
    expect(html).not.toContain("data-secondary");
    expect(html).not.toContain("<nav");
  });

  it("wires the filled button to reset()", () => {
    const reset = vi.fn();
    const button = findButton(ErrorPage({ error: failure(), reset }));
    expect(button).toBeDefined();
    button!.props.onClick!();
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("never renders the error message or the digest", () => {
    expect(html).not.toContain(SECRET_MESSAGE);
    expect(html).not.toContain(DIGEST);
  });

  it("has no forbidden words in its copy", () => {
    for (const value of Object.values(copy)) expect(value).not.toMatch(FORBIDDEN);
  });

  it("draws no ghost and none of the old look", () => {
    expect(html).not.toContain("data-ghost");
    expect(html).not.toContain("data-soil-canvas");
    expect(html).not.toContain("data-ceremony=");
    expect(html).not.toContain("data-topbar");
    expect(source).not.toMatch(/BrandedPage|ceremony|scene|buttons\.module/);
  });

  it("has no animation", () => {
    expect(html).not.toMatch(/animation|transition/);
    expect(source).not.toMatch(/animation|transition|framer|useMotion/i);
  });
});
