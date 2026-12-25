// The root error boundary in the new look (spec 22). It renders on the server
// with its own <html> and <body>, loads Geist and the tokens itself, and shows
// the not-found layout: one h1, one filled button that calls reset(), a link
// home. No ghost, no motion, and never the error itself.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ERROR_COPY } from "@/components/not-found/copy";

vi.mock("next/font/local", () => ({
  default: () => ({ variable: "geist-variable" }),
}));

// Imported after the mock (vi.mock is hoisted).
import GlobalError from "./global-error";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "global-error.tsx"), "utf8");
const css = readFileSync(resolve(here, "global-error.module.css"), "utf8");

const SECRET = "db password is hunter2";
const DIGEST = "digest-7f3a9c";
const FORBIDDEN = /demo|judge|hackathon|kiro|wrong|caught|submit|!/i;
const copy = ERROR_COPY.global;

function failure(): Error & { digest?: string } {
  const error = new Error(SECRET) as Error & { digest?: string };
  error.digest = DIGEST;
  return error;
}

const html = renderToString(createElement(GlobalError, { error: failure(), reset: () => {} }));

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

describe("global error page", () => {
  it("renders its own html and body, with the Geist variable on html", () => {
    expect(html).toMatch(/^<html lang="en" class="geist-variable">/);
    expect(html).toContain("<body");
    expect(html).toContain(`<title>${copy.title} · Efterhand</title>`);
  });

  it("loads Geist and the tokens itself", () => {
    expect(source).toMatch(/import "\.\/globals\.css";/);
    expect(source).toMatch(/localFont\(\{[\s\S]*Geist-Variable\.woff2[\s\S]*--font-geist[\s\S]*fallback/);
    expect(source).not.toContain("ceremony/scene/tokens.css");
  });

  it("sets the new look's hooks on the page root", () => {
    expect(html).toMatch(/<div [^>]*data-look="22"[^>]*data-screen="not-found"/);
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

  it("links only to the home page", () => {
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
    const button = findButton(GlobalError({ error: failure(), reset }));
    expect(button).toBeDefined();
    button!.props.onClick!();
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("never renders the error message or the digest", () => {
    expect(html).not.toContain(SECRET);
    expect(html).not.toContain(DIGEST);
  });

  it("has no forbidden words in its copy", () => {
    for (const value of Object.values(copy)) expect(value).not.toMatch(FORBIDDEN);
  });

  it("draws no ghost and imports no scene, crypto or opening code", () => {
    expect(html).not.toContain("data-ghost");
    expect(html).not.toContain("data-soil-canvas");
    expect(source).not.toMatch(/soil-canvas|SoilCanvas|SceneShell|ceremony|lib\/crypto|opening-flow|OpeningFlow/);
    expect(source).not.toMatch(/import\s*\(/);
  });

  it("has no animation and no old-look colours", () => {
    expect(html).not.toMatch(/animation|transition/);
    expect(css).not.toMatch(/animation|transition|--text|--accent/);
  });
});
