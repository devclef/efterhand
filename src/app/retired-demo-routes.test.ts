// Issue #32: the example letters are gone. `/demo` and `/demo/personas/[key]`
// have no page file, and no source under src/app or src/components links to
// them. `/demo/live` stays until issue #25.
//
// The scan reads string literals, template text and JSX text with the
// TypeScript parser, so a path named in a comment does not count as a link.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const APP = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(APP, "..");

/** `/demo`, `/demo/`, `/demo?x`, `/demo#x` or `/demo/personas/...`, never `/demo/live`. */
const RETIRED_LINK = /(?:^|[^\w/])\/demo(?!\/live(?![\w-]))(?=$|[^\w-])/;

/** Close.tsx keeps its persona "Start over" link until the persona mode goes. */
const EXCLUDED = new Set(["components/ceremony/close/Close.tsx"]);

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

const toPosix = (file: string): string =>
  relative(SRC, file).split(sep).join("/");

/** The retired links in one source file, as "line: text". */
function retiredLinks(name: string, source: string): string[] {
  const file = ts.createSourceFile(
    name,
    source,
    ts.ScriptTarget.Latest,
    true,
    name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isStringLiteralLike(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddleOrTemplateTail(node) ||
        ts.isJsxText(node)) &&
      RETIRED_LINK.test(node.text)
    ) {
      const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
      found.push(`${line + 1}: ${node.text.trim()}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("the deleted demo routes", () => {
  const pages = filesUnder(APP)
    .map((file) => relative(APP, file).split(sep).join("/"))
    .filter((file) => /(?:^|\/)(?:page|route)\.(?:tsx?|jsx?|mdx?)$/.test(file));

  it("/demo has no page file", () => {
    expect(pages.filter((file) => /^demo\/[^/]+$/.test(file))).toEqual([]);
  });

  it("/demo/personas/[key] has no page file", () => {
    expect(pages.filter((file) => file.startsWith("demo/personas/"))).toEqual([]);
    expect(existsSync(join(APP, "demo", "personas"))).toBe(false);
  });

  it("/demo/live is still served, so the walk above finds pages", () => {
    expect(pages).toContain("demo/live/page.tsx");
  });
});

describe("no source links to the deleted demo routes", () => {
  const sources = [APP, join(SRC, "components")]
    .flatMap(filesUnder)
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));

  it("scans the app and component sources", () => {
    const names = sources.map(toPosix);
    expect(names).toContain("app/not-found.tsx");
    expect(names).toContain("components/live/SealPage.tsx");
  });

  it("finds a link in each form it can take, and allows /demo/live", () => {
    const hits = (source: string): number =>
      retiredLinks("sample.tsx", source).length;
    expect(hits('const a = <a href="/demo">x</a>;')).toBe(1);
    expect(hits('const a = "/demo/personas/x";')).toBe(1);
    expect(hits("const a = `/demo/personas/${key}`;")).toBe(1);
    expect(hits("const a = `${origin}/demo?from=${x}`;")).toBe(1);
    expect(hits('const a = "/demo/livestream";')).toBe(1);
    expect(hits('const a = <a href="/demo/live">x</a>;')).toBe(0);
    expect(hits('const a = "/demo/live?x=1";')).toBe(0);
    expect(hits('const a = "/api/letters/demo/seal";')).toBe(0);
    expect(hits("// the old /demo page")).toBe(0);
  });

  it("finds no link to /demo or /demo/personas/", () => {
    const found = sources
      .filter((file) => !EXCLUDED.has(toPosix(file)))
      .flatMap((file) =>
        retiredLinks(file, readFileSync(file, "utf8")).map(
          (link) => `${toPosix(file)}:${link}`,
        ),
      );
    expect(found).toEqual([]);
  });
});
