// The shared loading view (issue #140). Carries over what the old root
// loading test checked: one calm status line rendered on the server, no
// client code, no scene or crypto, and nothing that moves.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NOT_FOUND_COPY } from "@/components/not-found/copy";
import { UI_COPY } from "@/components/ui/copy";

import { LoadingView } from "./LoadingView";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "LoadingView.tsx"), "utf8");
/** The source with its comments removed, so only code is checked. */
const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
/** The stylesheet with its comments removed, so only rules are checked. */
const css = readFileSync(resolve(here, "LoadingView.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const FORBIDDEN = /demo|judge|hackathon|kiro|wrong|caught|!/i;

const html = renderToString(createElement(LoadingView, { screen: "how" }));
const text = html.replace(/<[^>]*>/g, " ");

describe("LoadingView", () => {
  it("renders on the server with one status line and the wordmark", () => {
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain(UI_COPY.loading.label);
    expect(html).toContain(`>${NOT_FOUND_COPY.wordmark}</a>`);
    expect(html).toContain("<header");
  });

  it("is a page of the new look with the screen it stands in for", () => {
    expect(html).toContain('data-look="22"');
    expect(html).toContain('data-screen="how"');
  });

  it("has no heading and no button", () => {
    expect(html).not.toMatch(/<h[1-6]|<button|data-primary/);
  });

  it("has no forbidden words in its text", () => {
    expect(text).not.toMatch(FORBIDDEN);
  });

  it("is a server component with no client-only code", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse(State|Effect|LayoutEffect|Ref)\b/);
    expect(source).not.toMatch(/\b(window|document)\./);
  });

  it("imports no scene, ghost or crypto code, static or dynamic", () => {
    expect(source).not.toMatch(/ceremony\/scene|soil-canvas|SoilCanvas|SceneShell|Ghost|lib\/crypto/);
    expect(source).not.toMatch(/import\s*\(/);
  });

  it("has no animation or transition", () => {
    expect(code).not.toMatch(/animation|transition|@keyframes/i);
    expect(css).not.toMatch(/animation|transition|@keyframes/);
  });

  it("uses tokens of the new look for colour", () => {
    expect(css).toMatch(/color:\s*var\(--muted\)/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
