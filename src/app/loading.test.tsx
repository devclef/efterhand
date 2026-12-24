// Issue #31: the root loading state. A server component in the scene's look:
// it renders with renderToString, holds one calm status line, loads no
// Soil_Canvas or client code, and has no animation to turn off.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { UI_COPY } from "@/components/ui/copy";

import Loading from "./loading";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "loading.tsx"), "utf8");
/** The stylesheet with its comments removed, so only rules are checked. */
const css = readFileSync(resolve(here, "loading.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const FORBIDDEN = /demo|judge|hackathon|kiro|wrong|caught|!/i;

const html = renderToString(createElement(Loading));
const text = html.replace(/<[^>]*>/g, " ");

describe("root loading page", () => {
  it("renders on the server with one calm status line", () => {
    expect(html).toContain('role="status"');
    expect(html).toContain(UI_COPY.loading.label);
  });

  it("has no forbidden words in its text", () => {
    expect(text).not.toMatch(FORBIDDEN);
    expect(UI_COPY.loading.label).not.toMatch(FORBIDDEN);
  });

  it("is a server component with no client-only code", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse(State|Effect|LayoutEffect|Ref)\b/);
    expect(source).not.toMatch(/\b(window|document)\./);
  });

  it("imports no Soil_Canvas, Scene shell or crypto, static or dynamic", () => {
    expect(source).not.toMatch(/soil-canvas|SoilCanvas|SceneShell|lib\/crypto/);
    expect(source).not.toMatch(/import\s*\(/);
  });

  it("has no animation or transition", () => {
    expect(css).not.toMatch(/animation|transition|@keyframes/);
  });

  it("sets its own colours on the scene's near-black background", () => {
    expect(css).toMatch(/background:\s*var\(--bg\)/);
    expect(css).toMatch(/color:\s*var\(--text\)/);
  });
});
