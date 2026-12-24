// The renderer must not be part of a page's first load (design.md, "Rules for
// the port"). This follows every static import from Wax.tsx and BrokenWax.tsx
// and checks that render.ts is not among them.

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const WAX = join(SRC, "components/wax/Wax.tsx");
const BROKEN_WAX = join(SRC, "components/wax/BrokenWax.tsx");
const RENDER = join(SRC, "components/wax/render.ts");

/** The modules a file loads at once, and those it loads with `import()`. */
function importsOf(file: string, source: string): { fixed: string[]; dynamic: string[] } {
  const fixed: string[] = [];
  const dynamic: string[] = [];
  const text = (node: ts.Node | undefined) =>
    node && ts.isStringLiteralLike(node) ? node.text : null;

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const names = clause?.namedBindings;
      const onlyTypes =
        clause !== undefined &&
        (clause.isTypeOnly ||
          (!clause.name &&
            names !== undefined &&
            ts.isNamedImports(names) &&
            names.elements.length > 0 &&
            names.elements.every((name) => name.isTypeOnly)));
      if (!onlyTypes) fixed.push(text(node.moduleSpecifier)!);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly) {
      fixed.push(text(node.moduleSpecifier)!);
    } else if (ts.isCallExpression(node)) {
      const target = text(node.arguments[0]);
      if (target !== null && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        dynamic.push(target);
      } else if (target !== null && node.expression.getText() === "require") {
        fixed.push(target);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true));
  return { fixed, dynamic };
}

type Read = (path: string) => string | null;

const fromDisk: Read = (path) =>
  existsSync(path) && statSync(path).isFile() ? readFileSync(path, "utf8") : null;

/** The file in src/ that an import names, or null for a package. */
function resolveImport(from: string, target: string, read: Read): string | null {
  const base = target.startsWith("@/")
    ? join(SRC, target.slice(2))
    : target.startsWith(".")
      ? join(dirname(from), target)
      : null;
  if (base === null) return null;
  const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((end) => base + end)
    .find((path) => read(path) !== null);
  // An import that is not followed could hide the renderer.
  if (!found) throw new Error(`${from} imports ${target}, which was not found`);
  return found;
}

/** Every file that loads together with `entry`. */
function loadedWith(entry: string, read: Read = fromDisk): Set<string> {
  const seen = new Set<string>();
  const todo = [entry];
  for (let file = todo.pop(); file !== undefined; file = todo.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.tsx?$/.test(file)) continue;
    for (const target of importsOf(file, read(file)!).fixed) {
      const next = resolveImport(file, target, read);
      if (next) todo.push(next);
    }
  }
  return seen;
}

describe("Wax.tsx and the renderer", () => {
  it("does not load render.ts with the page", () => {
    const files = loadedWith(WAX);
    expect(files).toContain(join(SRC, "components/wax/swap.ts"));
    expect(files).toContain(join(SRC, "components/wax/params.ts"));
    expect([...files].map((file) => relative(SRC, file))).not.toContain(relative(SRC, RENDER));
  });

  it("loads render.ts with import()", () => {
    const { dynamic } = importsOf(WAX, readFileSync(WAX, "utf8"));
    expect(dynamic.map((target) => resolveImport(WAX, target, fromDisk))).toEqual([RENDER]);
  });
});

describe("BrokenWax.tsx and the renderer", () => {
  it("does not load render.ts with the page", () => {
    const files = loadedWith(BROKEN_WAX);
    // It gets its picture through Wax.tsx, so that has to be followed too.
    expect(files).toContain(WAX);
    expect(files).toContain(join(SRC, "components/wax/crack.ts"));
    expect([...files].map((file) => relative(SRC, file))).not.toContain(relative(SRC, RENDER));
  });

  it("does not load render.ts on its own", () => {
    expect(importsOf(BROKEN_WAX, readFileSync(BROKEN_WAX, "utf8")).dynamic).toEqual([]);
  });
});

describe("the import walker", () => {
  const at = (name: string) => join(SRC, "sample", name);
  const reaches = (middle: string) => {
    const files: Record<string, string> = {
      [at("entry.tsx")]: 'import { a } from "./middle";',
      [at("middle.ts")]: middle,
      [at("render.ts")]: "export const draw = 1; export type T = number;",
    };
    return loadedWith(at("entry.tsx"), (path) => files[path] ?? null).has(at("render.ts"));
  };

  it.each([
    'import { draw } from "./render";',
    'import { draw, type T } from "./render";',
    'import * as all from "@/sample/render";',
    'import "./render";',
    'export { draw } from "./render";',
    'export * from "./render";',
    'const { draw } = require("./render");',
  ])("follows %s", (line) => expect(reaches(line)).toBe(true));

  it.each([
    'import type { T } from "./render";',
    'import { type T } from "./render";',
    'export type { T } from "./render";',
    'const load = () => import("./render");',
    '// import { draw } from "./render";',
  ])("does not follow %s", (line) => expect(reaches(line)).toBe(false));

  it("stops at an import it cannot find", () => {
    expect(() => reaches('import "./gone";')).toThrow(/gone/);
  });
});
