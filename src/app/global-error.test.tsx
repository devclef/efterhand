// Issue #31: the root error boundary. It renders on the server with its own
// <html> and <body>, the shared primary retry button and plain links to / and
// /seal. It never loads the Soil_Canvas, shows the error, or uses retired words.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import buttons from "@/components/ui/buttons.module.css";
import { UI_COPY } from "@/components/ui/copy";

import GlobalError from "./global-error";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "global-error.tsx"), "utf8");
const css = readFileSync(resolve(here, "global-error.module.css"), "utf8");

const SECRET = "db password is hunter2";
const DIGEST = "digest-7f3a9c";
const FORBIDDEN = /demo|judge|hackathon|kiro|wrong|caught|!/i;

function failure(): Error & { digest?: string } {
  const error = new Error(SECRET) as Error & { digest?: string };
  error.digest = DIGEST;
  return error;
}

const html = renderToString(createElement(GlobalError, { error: failure(), reset: () => {} }));

/** The visible text: tags removed, so attribute values are not checked. */
const text = html.replace(/<[^>]*>/g, " ");

describe("global error page", () => {
  it("renders on the server with its own html and body", () => {
    expect(html).toMatch(/^<html lang="en">/);
    expect(html).toContain("<body");
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain(UI_COPY.globalError.heading);
    expect(html).toContain(UI_COPY.globalError.body);
  });

  it("uses the shared primary button for the retry control", () => {
    expect(buttons.primary).toBeTruthy();
    expect(html).toContain(`class="${buttons.primary}"`);
    expect(html).toContain(UI_COPY.globalError.retry);
  });

  it("wires the retry button to reset()", () => {
    const reset = vi.fn();
    const tree = GlobalError({ error: failure(), reset }) as ReactElement;
    const find = (node: unknown): ReactElement<{ onClick?: () => void }> | undefined => {
      if (node === null || typeof node !== "object") return undefined;
      if (Array.isArray(node)) {
        for (const child of node) {
          const hit = find(child);
          if (hit) return hit;
        }
        return undefined;
      }
      const el = node as ReactElement<{ children?: unknown; onClick?: () => void }>;
      if (el.type === "button") return el;
      return find(el.props?.children);
    };
    const button = find(tree);
    expect(button).toBeDefined();
    button!.props.onClick!();
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("links to the home page and to /seal", () => {
    expect(html).toContain(`href="/"`);
    expect(html).toContain(UI_COPY.branded.homeLink);
    expect(html).toContain(`href="/seal"`);
    expect(html).toContain(UI_COPY.branded.sealLink);
    expect(html).not.toContain('href="/demo');
  });

  it("never renders the error message or the digest", () => {
    expect(html).not.toContain(SECRET);
    expect(html).not.toContain(DIGEST);
  });

  it("has no forbidden words in its text", () => {
    expect(text).not.toMatch(FORBIDDEN);
    for (const value of Object.values(UI_COPY.globalError)) {
      expect(value).not.toMatch(FORBIDDEN);
    }
  });

  it("imports no Soil_Canvas, Scene shell, crypto or opening code, static or dynamic", () => {
    expect(source).not.toMatch(/soil-canvas|SoilCanvas|SceneShell|lib\/crypto|opening-flow|OpeningFlow/);
    expect(source).not.toMatch(/import\s*\(/);
  });

  it("sets its own colours on the scene's near-black background", () => {
    expect(css).toMatch(/background:\s*var\(--bg\)/);
    expect(css).toMatch(/color:\s*var\(--text\)/);
  });
});
