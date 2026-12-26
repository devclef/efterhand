// The root layout after the old look (#142). Every page brings its own header
// and footer (src/components/shell), so the layout adds none: no shared footer
// and no .site-footer wrapper. main stays at least one viewport tall, so a
// short page's own footer sits at the bottom of the window.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/local", () => ({
  default: () => ({ variable: "geist-class" }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

import RootLayout from "@/app/layout";

const css = readFileSync(
  fileURLToPath(new URL("../app/globals.css", import.meta.url)),
  "utf8",
);

async function layoutMarkup(): Promise<string> {
  const page = createElement("main", null, createElement("h1", null, "Page"));
  const tree = await RootLayout({ children: page });
  return renderToStaticMarkup(tree);
}

describe("the root layout adds no shared footer", () => {
  it("renders the page as the body's only content", async () => {
    const html = await layoutMarkup();
    const body = /<body>(.*)<\/body>/s.exec(html)?.[1] ?? "";
    expect(body).toBe("<main><h1>Page</h1></main>");
  });

  it("puts the Geist class alone on <html>", async () => {
    const html = await layoutMarkup();
    expect(html).toMatch(/<html lang="en" class="geist-class">/);
  });

  it("has no .site-footer rule in globals.css", () => {
    expect(css).not.toContain(".site-footer");
  });

  it("keeps main at least one viewport tall", () => {
    const rule = /^main\s*\{([^}]*)\}/m.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/min-height:\s*100vh/);
    expect(rule).toMatch(/min-height:\s*100dvh/);
  });
});
