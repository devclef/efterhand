import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * Keeps the dead components and the old test-only module names gone (#26).
 *
 * 1. The deleted UI components (Wordmark, PageShell) and the
 *    src/components/ui index barrel do not exist, and no page or component
 *    imports them.
 * 2. Each test-only module exists only under its *.test-data.ts name, and no
 *    non-test file imports a *.test-data module.
 * 3. The WriteForm `section="all"` layout and the `receiptsAction` copy key
 *    are not used by any non-test file.
 * 4. `--ink` and `--paper` are each defined once across src/app/globals.css
 *    and src/components/ceremony/scene/tokens.css.
 */

const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;
const TEST_DATA_FILE = /\.test-data\.[cm]?[jt]sx?$/;
const CODE_FILE = /\.[cm]?[jt]sx?$/;

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(toPosix(relative(PROJECT_ROOT, full)));
  }
  return out;
}

const SOURCE_FILES = ["src/app", "src/components", "src/lib"]
  .flatMap((d) => walk(join(PROJECT_ROOT, d)))
  .filter((p) => CODE_FILE.test(p));

const NON_TEST_FILES = SOURCE_FILES.filter(
  (p) => !TEST_FILE.test(p) && !TEST_DATA_FILE.test(p),
);

function read(path: string): string {
  return readFileSync(join(PROJECT_ROOT, path), "utf8");
}

const DELETED = [
  "src/components/ui/Wordmark.tsx",
  "src/components/ui/Wordmark.module.css",
  "src/components/ui/Wordmark.test.tsx",
  "src/components/ui/PageShell.tsx",
  "src/components/ui/PageShell.module.css",
  "src/components/ui/index.ts",
  "src/components/ui/index.tsx",
];

/** Old name, new *.test-data.ts name. */
const RENAMED: Array<[string, string]> = [
  ["src/components/ceremony/figures/line-labels.ts", "src/components/ceremony/figures/line-labels.test-data.ts"],
  ["src/components/ceremony/focusable-under-hidden.ts", "src/components/ceremony/focusable-under-hidden.test-data.ts"],
  ["src/components/live/test-figures.ts", "src/components/live/test-figures.test-data.ts"],
  ["src/components/reveal/figures-stub.ts", "src/components/reveal/figures-stub.test-data.ts"],
  ["src/components/reveal/line-label-mask.ts", "src/components/reveal/line-label-mask.test-data.ts"],
  ["src/components/reveal/recall-answers-markup.ts", "src/components/reveal/recall-answers-markup.test-data.ts"],
];

describe("dead components stay deleted", () => {
  it.each(DELETED)("%s does not exist", (path) => {
    expect(existsSync(join(PROJECT_ROOT, path))).toBe(false);
  });

  it("no source file imports Wordmark, PageShell or the ui barrel", () => {
    const bad = SOURCE_FILES.filter((p) =>
      /from\s+["'][^"']*(\/Wordmark|\/PageShell|@\/components\/ui|components\/ui\/index)["']/.test(read(p)),
    );
    expect(bad).toEqual([]);
  });
});

describe("test-only modules use the *.test-data.ts name", () => {
  it.each(RENAMED)("%s is gone and %s exists", (oldPath, newPath) => {
    expect(existsSync(join(PROJECT_ROOT, oldPath))).toBe(false);
    expect(existsSync(join(PROJECT_ROOT, newPath))).toBe(true);
  });

  it("no source file imports a test-only module by its old name", () => {
    const oldNames = /from\s+["'][^"']*\/(line-labels|focusable-under-hidden|test-figures|figures-stub|line-label-mask|recall-answers-markup)["']/;
    expect(SOURCE_FILES.filter((p) => oldNames.test(read(p)))).toEqual([]);
  });

  it("no non-test file imports a *.test-data module", () => {
    const bad = NON_TEST_FILES.filter((p) => /from\s+["'][^"']*\.test-data["']/.test(read(p)));
    expect(bad).toEqual([]);
  });
});

describe("removed layout and copy stay unused", () => {
  it('no non-test file uses section="all" or receiptsAction', () => {
    const bad = NON_TEST_FILES.filter((p) => {
      const text = read(p);
      return /section=["']all["']|section:\s*["']all["']/.test(text) || /\breceiptsAction\b/.test(text);
    });
    expect(bad).toEqual([]);
  });
});

describe("paper tokens are defined once", () => {
  // The new look's [data-look="22"] block (spec 22) sets its own --ink for
  // moved pages only; this guard is about the old look's definitions.
  const css = ["src/app/globals.css", "src/components/ceremony/scene/tokens.css"]
    .map(read)
    .join("\n")
    .replace(/\[data-look="22"\]\s*\{[^}]*\}/g, "");

  it.each(["--ink", "--paper"])("%s has exactly one definition", (token) => {
    const defs = css.match(new RegExp(`(^|[;{\\s])${token}\\s*:`, "g")) ?? [];
    expect(defs).toHaveLength(1);
  });
});
