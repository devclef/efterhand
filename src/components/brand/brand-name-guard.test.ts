/**
 * Brand guard: the UI and its browser-only libraries take the product name from
 * `src/lib/brand.ts`, so the name this code came from may not come back, in a
 * string or in a comment.
 *
 * Tests and `__fixtures__` hold test data and are skipped. Golden files are
 * what the reader sees, so they are scanned whatever their extension.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

// The library folders are listed by name, not by path: retired-demo-content.test.ts
// reads a written-out persona path in this folder as an import of that module.
// This guard only reads the files as text.
const LIB_FOLDERS = ["ics", "cards", "recall", "personas"] as const;
const ROOTS = ["src/components", ...LIB_FOLDERS.map((name) => `src/lib/${name}`)];

type Exception = { readonly file: string; readonly text: string };

/**
 * The only uses allowed, each in its own file. The quotes are part of the text,
 * so a longer string that merely starts the same way is still reported.
 */
const EXCEPTIONS: readonly Exception[] = [
  // A frozen identifier: the figures response format (.kiro/steering/crypto.md).
  {
    file: "src/components/reveal/figures-stub.test-data.ts",
    text: '"revenant-figures-v1"',
  },
  // The old repository's address. Issue #31 removes it.
  {
    file: "src/components/ui/Footer.tsx",
    text: '"https://github.com/devclef/Revenant"',
  },
  // Two links into the old repository. Issue #31 removes them.
  {
    file: "src/components/landing/CovenStrip.tsx",
    text: '"https://github.com/devclef/Revenant/tree/main/.kiro"',
  },
  {
    file: "src/components/landing/CovenStrip.tsx",
    text: '"https://github.com/devclef/Revenant/blob/main/docs/agent-loop.md"',
  },
];

/** `file:line: text` for each line that uses the old name outside an exception. */
function oldNameUses(
  file: string,
  source: string,
  exceptions: readonly Exception[] = EXCEPTIONS,
): string[] {
  let text = source;
  for (const exception of exceptions) {
    if (exception.file === file) text = text.replaceAll(exception.text, '""');
  }
  return text
    .split("\n")
    .flatMap((line, index) =>
      /revenant/i.test(line) ? [`${file}:${index + 1}: ${line.trim()}`] : [],
    );
}

/** Whether the guard reads this repo-relative path. */
function isScanned(file: string): boolean {
  const folders = file.split("/").slice(0, -1);
  if (folders.includes("__fixtures__")) return false;
  if (/\.test\.tsx?$/.test(file)) return false;
  return folders.includes("__golden__") || /\.(tsx?|css|json|md)$/.test(file);
}

function filesUnder(root: string): string[] {
  return readdirSync(join(repoRoot, root), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(repoRoot, join(entry.parentPath, entry.name)).split(sep).join("/"),
    )
    .filter(isScanned);
}

const read = (file: string): string => readFileSync(join(repoRoot, file), "utf8");

describe("the old product name", () => {
  it.each(ROOTS)("is not used under %s", (root) => {
    const files = filesUnder(root);
    expect(files.length, "files to scan").toBeGreaterThan(0);
    expect(files.flatMap((file) => oldNameUses(file, read(file)))).toEqual([]);
  });

  it.each(EXCEPTIONS)("still needs its exception for $text in $file", ({ file, text }) => {
    expect(isScanned(file)).toBe(true);
    expect(read(file).includes(text), "stale exception: remove it").toBe(true);
  });
});

describe("the guard itself", () => {
  const file = "src/components/ui/example.ts";

  it.each(["Revenant", "REVENANT", "revenant"])("flags %s in comments and strings", (name) => {
    expect(oldNameUses(file, `const a = 1;\n// Made for ${name}.\n`)).toEqual([
      `${file}:2: // Made for ${name}.`,
    ]);
    expect(oldNameUses(file, `/*\n * In ${name}'s voice.\n */`)).toEqual([
      `${file}:2: * In ${name}'s voice.`,
    ]);
    expect(oldNameUses(file, `const title = "${name}";`)).toEqual([
      `${file}:1: const title = "${name}";`,
    ]);
  });

  it("passes text without the name", () => {
    expect(oldNameUses(file, 'const title = "Efterhand";')).toEqual([]);
  });

  it.each(EXCEPTIONS)("allows $text only in $file", ({ file: owner, text }) => {
    const source = `const value = ${text};`;
    expect(oldNameUses(owner, source)).toEqual([]);
    expect(oldNameUses(file, source)).toHaveLength(1);
  });

  it("flags any other use in a file that has an exception", () => {
    const { file: owner, text } = EXCEPTIONS[0];
    expect(oldNameUses(owner, `const a = ${text};\nconst b = "Revenant";`)).toEqual([
      `${owner}:2: const b = "Revenant";`,
    ]);
    expect(oldNameUses(owner, `const a = ${text}; // Revenant`)).toHaveLength(1);
  });

  it("flags a longer address that starts like an allowed one", () => {
    expect(
      oldNameUses(
        "src/components/ui/Footer.tsx",
        'const url = "https://github.com/devclef/Revenant/issues";',
      ),
    ).toHaveLength(1);
  });

  it("scans sources and golden files, not tests or fixtures", () => {
    for (const path of ["a.ts", "a.tsx", "a.css", "a.json", "a.md", "__golden__/x/a.html"]) {
      expect(isScanned(`src/components/${path}`), path).toBe(true);
    }
    for (const path of ["a.test.ts", "a.test.tsx", "__fixtures__/a.json", "a.png"]) {
      expect(isScanned(`src/components/${path}`), path).toBe(false);
    }
  });
});
