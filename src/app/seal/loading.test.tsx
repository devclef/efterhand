// The segment loading files (issue #140). /seal and /how-it-is-sealed each
// render the shared LoadingView, and nothing else. There is deliberately no
// loading file at src/app, src/app/l or src/app/l/[id]: a loading boundary
// there streams the page with HTTP 200, so /l/<unknown> would stop answering
// 404 (see src/app/not-found.test.tsx).

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { UI_COPY } from "@/components/ui/copy";

import HowLoading from "../how-it-is-sealed/loading";
import SealLoading from "./loading";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFileSync(resolve(app, path), "utf8");

const segments = [
  { path: "seal/loading.tsx", Loading: SealLoading, screen: "letter" },
  { path: "how-it-is-sealed/loading.tsx", Loading: HowLoading, screen: "how" },
] as const;

describe.each(segments)("$path", ({ path, Loading, screen }) => {
  const source = read(path);
  const html = renderToString(createElement(Loading));

  it("renders the shared view with its status line and wordmark", () => {
    expect(source).toMatch(/from "@\/components\/loading\/LoadingView"/);
    expect(source).toMatch(/<LoadingView\b/);
    expect(html).toContain('role="status"');
    expect(html).toContain(UI_COPY.loading.label);
    expect(html).toContain("<header");
    expect(html).toContain(`data-screen="${screen}"`);
  });

  it("is a server component with no motion and no scene or crypto", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/animation|transition|@keyframes/i);
    expect(source).not.toMatch(/ceremony\/scene|SceneShell|Ghost|lib\/crypto|import\s*\(/);
  });
});

describe("loading boundaries that would turn a 404 into 200", () => {
  it.each(["loading.tsx", "l/loading.tsx", "l/[id]/loading.tsx"])("there is no src/app/%s", (path) => {
    expect(existsSync(resolve(app, path))).toBe(false);
  });
});
