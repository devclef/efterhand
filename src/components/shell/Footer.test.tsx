import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Footer } from "./Footer";

const shell = join(process.cwd(), "src/components/shell");
const css = readFileSync(join(shell, "Footer.module.css"), "utf8");

const links = [
  { label: "First", href: "/first" },
  { label: "Second", href: "https://example.org/second" },
];

describe("Footer", () => {
  it("shows only the links and words it is given", () => {
    const html = renderToStaticMarkup(<Footer links={links} navLabel="More" licence="Terms" />);
    expect([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual([
      "/first",
      "https://example.org/second",
    ]);
    expect(html.replace(/<[^>]*>/g, "|").split("|").filter(Boolean)).toEqual([
      "First",
      "Second",
      "Terms",
    ]);
    expect(html).toContain('<nav aria-label="More"');
  });

  it("leaves out the group when there are no links", () => {
    const html = renderToStaticMarkup(<Footer links={[]} navLabel="More" licence="Terms" />);
    expect(html).not.toContain("<nav");
    expect(html).toContain("Terms");
  });

  it("gives links a 44 px target and the focus outline", () => {
    expect(css).toMatch(/\.link \{[^}]*min-width: 44px;\s*min-height: 44px;/);
    expect(css).toMatch(
      /\.link:focus-visible \{\s*outline: 2px solid var\(--focus\);\s*outline-offset: 3px;/,
    );
  });

  it("is one line that wraps when it must, with no fixed height", () => {
    expect(css).toMatch(/\.footer \{[^}]*flex-wrap: wrap;/);
    expect(css).toMatch(/\.links \{[^}]*flex-wrap: wrap;/);
    expect(css).not.toMatch(/[\s;{](?:max-)?height:|nowrap|overflow: hidden/);
  });
});

describe("Page, Header and Footer styles", () => {
  const TOKENS = ["--bg", "--ink", "--muted", "--focus"];

  it.each(["Page", "Header", "Footer"])("%s uses new-look tokens only", (name) => {
    const text = readFileSync(join(shell, `${name}.module.css`), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    const used = [...text.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1] ?? "");
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((t) => !TOKENS.includes(t) && !t.startsWith("--page-"))).toEqual([]);
    expect(text).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  });

  it.each(["Page", "Header", "Footer"])("%s has no text under 16 px", (name) => {
    const text = readFileSync(join(shell, `${name}.module.css`), "utf8");
    const sizes = [...text.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1] ?? "");
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) {
      expect(size).toMatch(/^[\d.]+rem$/);
      expect(parseFloat(size)).toBeGreaterThanOrEqual(1);
    }
  });
});
