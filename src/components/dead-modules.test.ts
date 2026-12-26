import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * Keeps the dead components and the old test-only module names gone (#26).
 *
 * 1. The deleted UI components (Wordmark, PageShell) and the
 *    src/components/ui index barrel do not exist, and no page or component
 *    imports them. The old look's files deleted for #141 are on the same list,
 *    and no file under src/app, src/components or src/lib imports one.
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

const ALL_FILES = ["src/app", "src/components", "src/lib"].flatMap((d) =>
  walk(join(PROJECT_ROOT, d)),
);

const SOURCE_FILES = ALL_FILES.filter((p) => CODE_FILE.test(p));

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
  // The old look, issue #141 (part 1 of the split).
  "src/components/landing/HeroEnvelope.tsx",
  "src/components/landing/LandingGhost.tsx",
  "src/components/landing/LandingHero.tsx",
  "src/components/landing/RitualSection.tsx",
  "src/components/landing/copy.ts",
  "src/components/landing/landing.module.css",
  "src/components/live/AuthorQuestions.tsx",
  "src/components/live/BackupChoice.tsx",
  "src/components/live/OccasionPicker.tsx",
  "src/components/live/RealDatePicker.tsx",
  "src/components/live/ReceiptsDisclosure.tsx",
  "src/components/live/SelfReportedRows.tsx",
  "src/components/live/StepStatus.tsx",
  "src/components/live/WriteForm.tsx",
  "src/components/live/backup-choice.module.css",
  "src/components/live/press/PressEnvelope.tsx",
  "src/components/live/press/copy.ts",
  "src/components/live/press/press-skip.ts",
  "src/components/live/press/press.module.css",
  "src/components/live/prf-hint.ts",
  "src/components/live/real-date-picker.module.css",
  "src/components/live/receipts-focus.ts",
  "src/components/live/seal-step/SealButton.tsx",
  "src/components/live/seal-step/SealLinks.tsx",
  "src/components/live/seal-step/SealStep.tsx",
  "src/components/live/seal-step/SealSteps.tsx",
  "src/components/live/seal-step/press-status.ts",
  "src/components/live/seal-step/seal-button.ts",
  "src/components/live/seal-step/seal-step.module.css",
  "src/components/live/seal-step/seal-steps.ts",
  "src/components/live/stepper/LiveStepper.tsx",
  "src/components/live/stepper/stepper.module.css",
];

/** A path without its code extension or a trailing /index, as imports name it. */
function moduleKey(path: string): string {
  return path.replace(CODE_FILE, "").replace(/\/index$/, "");
}

const DELETED_KEYS = new Set(DELETED.map(moduleKey));

/** Static, side-effect, dynamic and require imports, mocks, and CSS imports. */
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bvi\.(?:do)?[mM]ock\s*\(\s*|@import\s+(?:url\(\s*)?)["']([^"'\n]+)["']/g;

/** The deleted modules that the file at `path`, holding `text`, imports. */
function deletedImports(path: string, text: string): string[] {
  return [...text.matchAll(SPECIFIER)]
    .map((match) => match[1] ?? "")
    .filter((specifier) => {
      const target = specifier.startsWith("@/")
        ? `src/${specifier.slice(2)}`
        : specifier.startsWith(".")
          ? posix.join(posix.dirname(path), specifier)
          : null;
      return target !== null && DELETED_KEYS.has(moduleKey(target));
    });
}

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

  it("no source or CSS file imports a deleted module", () => {
    const bad = ALL_FILES.filter((p) => CODE_FILE.test(p) || p.endsWith(".css"))
      .map((p) => ({ path: p, imports: deletedImports(p, read(p)) }))
      .filter(({ imports }) => imports.length > 0);
    expect(bad).toEqual([]);
  });

  it("the import check sees every way to import a deleted module", () => {
    const here = "src/components/live/desk/Example.tsx";
    const form = "../WriteForm";
    const alias = "@/components/live/WriteForm";
    const css = "../../landing/landing.module.css";
    const seen: Array<[string, string]> = [
      [`import { WriteForm } from "${form}";`, form],
      [`export * from '${alias}';`, alias],
      [`import "${css}";`, css],
      [`const load = () => import("${alias}");`, alias],
      [`import type { X } from "${form}.tsx";`, `${form}.tsx`],
      [`vi.mock("${form}", () => ({}));`, form],
      [`.a { composes: b from "${css}"; }`, css],
    ];
    for (const [text, specifier] of seen) {
      expect(deletedImports(here, text), text).toEqual([specifier]);
    }
    // Files that stay, and packages, are not reported.
    const kept = ["../FigurePicker", "../write-draft", "./WriteForm", "react"];
    for (const specifier of kept) {
      expect(deletedImports(here, `import x from "${specifier}";`)).toEqual([]);
    }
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
