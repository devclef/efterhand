// Guards the finished `/` route: the page inside the root layout, and every
// file it imports. HomeScreen.test.tsx covers the component alone.

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/font/local", () => ({
  default: () => ({ variable: "" }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

import RootLayout from "@/app/layout";
import Home from "@/app/page";

const SRC = resolve(__dirname, "../..");
const PAGE = "app/page.tsx";

describe("the / route inside the root layout", () => {
  let html = "";
  const count = (pattern: RegExp) => (html.match(pattern) ?? []).length;

  beforeAll(async () => {
    html = renderToStaticMarkup(await RootLayout({ children: createElement(Home) }));
  });

  it("has exactly one new-look root, and it is the home screen", () => {
    const roots = html.match(/<[^>]*\sdata-look="22"[^>]*>/g) ?? [];
    expect(roots).toHaveLength(1);
    expect(roots[0]).toContain('data-screen="home"');
    expect(count(/\sdata-look=/g)).toBe(1);
    expect(count(/\sdata-screen=/g)).toBe(1);
  });

  it("has one h1 and at most one filled button", () => {
    expect(count(/<h1[\s>]/g)).toBe(1);
    expect(count(/\sdata-primary[\s=>]/g)).toBeLessThanOrEqual(1);
  });

  it("has no ghost, scene or canvas", () => {
    // Also covers data-ghost-pit and data-ghost-anything.
    expect(html).not.toContain("data-ghost");
    expect(html).not.toMatch(/\sdata-(?:scene|landing)/);
    expect(html).not.toMatch(/\sclass="[^"]*scene/i);
    expect(html).not.toMatch(/<canvas[\s>]/);
  });

  it("never says real letter or demo in the page's own text", () => {
    const text = renderToStaticMarkup(createElement(Home))
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    expect(text).toContain("Write a letter");
    expect(text).not.toMatch(/real letter|demo/i);
  });
});

/** Every import, re-export, dynamic import and require of a string. */
const IMPORTS =
  /\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g;

function specifiersOf(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return [...code.matchAll(IMPORTS)].map((match) => match[1] ?? match[2] ?? match[3]);
}

/** The file under src/ that a specifier names, or null for a package. */
function resolveFile(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(from), specifier);
  else return null;

  const endings = ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx"];
  const found = endings
    .map((ending) => base + ending)
    .find((path) => existsSync(path) && statSync(path).isFile());
  // An import the walker cannot follow would hide everything behind it.
  if (found === undefined) throw new Error(`${from} imports ${specifier}, which is not a file`);
  return found;
}

/** Files (relative to src/) and packages reached from `entry`, itself included. */
function importGraph(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [join(SRC, entry)];
  for (let path = queue.pop(); path !== undefined; path = queue.pop()) {
    if (files.has(path)) continue;
    files.add(path);
    if (!/\.(?:tsx?|m?js)$/.test(path)) continue;
    for (const specifier of specifiersOf(readFileSync(path, "utf8"))) {
      const target = resolveFile(path, specifier);
      if (target === null) packages.add(specifier);
      else queue.push(target);
    }
  }
  return {
    files: [...files].map((path) => relative(SRC, path).split(sep).join("/")),
    packages: [...packages],
  };
}

const HEAVY_FILE =
  /^(?:components\/(?:landing|ceremony|wax)|lib\/(?:crypto|db|letter-store))\//;
const DATABASE_PACKAGE = /^(?:postgres|pg|drizzle-orm)(?:\/|$)/;

describe("what / imports", () => {
  const graph = importGraph(PAGE);

  it("is followed through the page to the screen, its copy and its styles", () => {
    expect(graph.files).toEqual(
      expect.arrayContaining([
        PAGE,
        "components/home/HomeScreen.tsx",
        "components/home/HomeScreen.module.css",
        "components/home/copy.ts",
        "components/shell/Page.tsx",
      ]),
    );
  });

  it("is read in every form an import can take", () => {
    const source = [
      'import a from "./a";',
      'import {\n  b,\n} from "./b";',
      'export * from "./c";',
      'import "./d.css";',
      'const e = import("./e");',
      '// import x from "./x";',
    ].join("\n");
    expect(specifiersOf(source)).toEqual(["./a", "./b", "./c", "./d.css", "./e"]);
  });

  it("holds no old landing, ceremony, drawn wax, crypto or database code", () => {
    expect(graph.files.filter((path) => HEAVY_FILE.test(path))).toEqual([]);
    expect(graph.packages.filter((name) => DATABASE_PACKAGE.test(name))).toEqual([]);
  });

  it("would show that code on a route that uses it", () => {
    const seal = importGraph("app/seal/page.tsx").files;
    expect(seal.some((path) => path.startsWith("components/ceremony/"))).toBe(true);
    expect(seal.some((path) => path.startsWith("lib/crypto/"))).toBe(true);
    const shelf = importGraph("app/api/letters/shelf/route.ts");
    expect(shelf.files).toContain("lib/db/client.ts");
    expect(shelf.packages.some((name) => DATABASE_PACKAGE.test(name))).toBe(true);
  });
});
