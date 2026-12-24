// Reads this folder's source for the two guards, letter-privacy.test.tsx and
// write-guard.test.ts. Only tests import it.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import ts from "@typescript/typescript6";

const src = join(process.cwd(), "src");
const TEST_FILE = /\.(test|spec|test-data)\.tsx?$/;

/** The files in a folder of `src/`, as "components/write/copy.ts". */
export const filesIn = (folder: string): string[] =>
  readdirSync(join(src, folder), { recursive: true, encoding: "utf8" })
    .map((name) => join(folder, name))
    .sort();

const isSource = (path: string) => /\.tsx?$/.test(path) && !TEST_FILE.test(path);

export const WRITE_SOURCES = filesIn("components/write").filter(isSource);

export const read = (path: string): string => readFileSync(join(src, path), "utf8");

export const parse = (source: string): ts.SourceFile =>
  ts.createSourceFile("file.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

export function visitAll(node: ts.Node, see: (node: ts.Node) => void): void {
  see(node);
  ts.forEachChild(node, (child) => visitAll(child, see));
}

/** What a source imports or re-exports, by `import()` too, as it is written. */
export function importsOf(source: string): string[] {
  const found: string[] = [];
  visitAll(parse(source), (node) => {
    let from: ts.Node | undefined;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) from = node.moduleSpecifier;
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) from = node.arguments[0];
    if (from && ts.isStringLiteralLike(from)) found.push(from.text);
  });
  return found;
}

/** An import of `path` as a path in `src/`, without an ending it leaves out. */
export function inSrc(path: string, specifier: string): string | null {
  if (specifier.startsWith("@/")) return specifier.slice(2);
  if (specifier.startsWith(".")) return relative(src, join(src, dirname(path), specifier));
  return null;
}

/** `path` and every file of `src/` it brings in, stylesheets included. */
export function reachedFrom(path: string, seen = new Set<string>()): Set<string> {
  if (seen.has(path)) return seen;
  seen.add(path);
  if (path.endsWith(".css")) return seen;
  for (const specifier of importsOf(read(path))) {
    const target = inSrc(path, specifier);
    if (target === null) continue;
    const file = ["", ".ts", ".tsx", "/index.ts"]
      .map((ending) => target + ending)
      .find((name) => /\.\w+$/.test(name) && existsSync(join(src, name)));
    if (!file) throw new Error(`${path} imports ${specifier}, which is not in src/`);
    reachedFrom(file, seen);
  }
  return seen;
}
