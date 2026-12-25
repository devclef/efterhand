import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import * as brandCopy from "./brand/copy";
import * as ceremonyCopy from "./ceremony/copy";
import * as homeCopy from "./home/copy";
import * as howCopy from "./how/copy";
import * as landingCopy from "./landing/copy";
import * as lettersCopy from "./letters/copy";
import * as liveCopy from "./live/copy";
import * as notFoundCopy from "./not-found/copy";
import * as deskCopy from "./live/desk/copy";
import * as pressCopy from "./live/press/copy";
import * as openCopy from "./open/copy";
import * as revealCopy from "./reveal/copy";
import * as sceneCopy from "./ceremony/scene/copy";
import * as uiCopy from "./ui/copy";
import * as writeCopy from "./write/copy";

/**
 * Guards that keep the removed example letters out of the pages.
 *
 * 1. No file under src/app or src/components may import or read the persona
 *    list or its letters.
 * 2. No copy module may mention personas, judges, example letters or the
 *    removed tamper showpiece, in a string, a key or a comment. The
 *    `tampered` failure of a real letter is allowed.
 * 3. No copy module may claim that fixture figures are real prices, call a
 *    30-second demo letter a real sealed letter, or promise an opening date.
 *    REAL_COPY, the copy for the real-date branch of the seal form, is not
 *    part of the third check.
 */

const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;
const CODE_FILE = /\.[cm]?[jt]sx?$/;

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

/** Every file under `dir`, as project-relative POSIX paths. */
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walk(full));
    } else {
      out.push(toPosix(relative(PROJECT_ROOT, full)));
    }
  }
  return out;
}

/** Copy modules by project-relative path, so a new copy.ts must be added here. */
const COPY_MODULES: Record<string, Record<string, unknown>> = {
  "src/components/brand/copy.ts": brandCopy,
  "src/components/ceremony/copy.ts": ceremonyCopy,
  "src/components/ceremony/scene/copy.ts": sceneCopy,
  "src/components/home/copy.ts": homeCopy,
  "src/components/how/copy.ts": howCopy,
  "src/components/landing/copy.ts": landingCopy,
  "src/components/letters/copy.ts": lettersCopy,
  "src/components/live/copy.ts": liveCopy,
  "src/components/live/desk/copy.ts": deskCopy,
  "src/components/live/press/copy.ts": pressCopy,
  "src/components/open/copy.ts": openCopy,
  "src/components/not-found/copy.ts": notFoundCopy,
  "src/components/reveal/copy.ts": revealCopy,
  "src/components/ui/copy.ts": uiCopy,
  "src/components/write/copy.ts": writeCopy,
};

/** A path to the persona module or its content. The slash is escaped, so this file never matches. */
const PERSONA_PATH = /(?:lib|content)\/personas\b/;

describe("persona imports", () => {
  it("finds an alias import, a relative import and a file read", () => {
    const lib = ["lib", "personas"].join("/");
    const content = ["content", "personas"].join("/");
    for (const line of [
      `import { PERSONAS } from "@/${lib}";`,
      `import { firstBannedTerm } from "../../${lib}/banned-terms";`,
      `readFileSync("../../${content}/personas.json")`,
    ]) {
      expect(PERSONA_PATH.test(line), line).toBe(true);
    }
    expect(PERSONA_PATH.test('import { thing } from "@/lib/personal";')).toBe(false);
  });

  it("appear in no file under src/app or src/components", () => {
    const files = ["src/app", "src/components"]
      .flatMap((dir) => walk(join(PROJECT_ROOT, dir)))
      .filter((path) => CODE_FILE.test(path));
    expect(files.length).toBeGreaterThan(100);
    const hits = files.filter((path) =>
      PERSONA_PATH.test(readFileSync(join(PROJECT_ROOT, path), "utf8")),
    );
    expect(hits).toEqual([]);
  });
});

/** Mentions of the removed demos. "personal", "judgement" and "tampered" are other words. */
const REMOVED_DEMO: readonly RegExp[] = [
  /persona(?!l)/i,
  /judge(?!ment)/i,
  /\b(?:example|sample) letters?\b/i,
  /\bdemo letters\b/i,
  /tamper(?!ed\b)/i,
  /\bis fictional\b|\(fictional\)/i,
];

const removedDemoHits = (text: string): string[] =>
  REMOVED_DEMO.flatMap((pattern) => pattern.exec(text)?.[0] ?? []);

describe("mentions of the removed demos in copy modules", () => {
  it.each([
    "open a persona letter",
    "personaNotice: 1",
    "what the judge typed",
    "Read an example letter",
    "Open the demo letters",
    "tamperButton: 1",
    "Try to tamper with it",
    "{name} is fictional.",
  ])("finds %j", (text) => {
    expect(removedDemoHits(text)).not.toEqual([]);
  });

  it.each([
    "tampered: 1",
    "a personal number",
    "carries no judgement",
    "Seal a demo letter",
  ])("allows %j", (text) => {
    expect(removedDemoHits(text)).toEqual([]);
  });

  it("appear in no copy module under src/app or src/components", () => {
    const modules = ["src/app", "src/components"]
      .flatMap((dir) => walk(join(PROJECT_ROOT, dir)))
      .filter((path) => /copy\.tsx?$/.test(path) && !TEST_FILE.test(path));
    expect(modules).toEqual(expect.arrayContaining(Object.keys(COPY_MODULES)));
    const hits = modules.flatMap((path) =>
      removedDemoHits(readFileSync(join(PROJECT_ROOT, path), "utf8")).map(
        (hit) => `${path}: ${hit}`,
      ),
    );
    expect(hits).toEqual([]);
  });
});

/** Keys whose strings are not visitor copy on the open pages. */
const SKIPPED_EXPORTS = new Set(["REAL_COPY"]);

interface UnsafeWording {
  name: string;
  pattern: RegExp;
  reason: string;
}

const UNSAFE_WORDING: readonly UnsafeWording[] = [
  {
    name: "a real-price claim",
    pattern: /\breal (fuel|gas|grocery|groceries|rent)\b/i,
    reason: "fixture figures are not real prices (E1 audit, 5057d1f)",
  },
  {
    name: "a demo letter called real",
    pattern: /\breal sealed letter\b/i,
    reason: "a 30-second demo letter is not a real sealed letter (data-integrity.md)",
  },
  {
    name: "a promised opening date at least three months away",
    pattern: /\bthree months away\b/i,
    reason: "real sealing is off until the 20 November 2026 go/no-go",
  },
];

interface CopyString {
  path: string;
  text: string;
}

function collectStrings(value: unknown, path: string, out: CopyString[]): void {
  if (typeof value === "string") {
    out.push({ path, text: value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectStrings(item, `${path}[${index}]`, out));
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      collectStrings(item, `${path}.${key}`, out);
    }
  }
}

function copyStrings(): CopyString[] {
  const out: CopyString[] = [];
  for (const [file, module] of Object.entries(COPY_MODULES)) {
    for (const [exportName, value] of Object.entries(module)) {
      if (SKIPPED_EXPORTS.has(exportName)) continue;
      collectStrings(value, `${file}:${exportName}`, out);
    }
  }
  return out;
}

describe("copy wording", () => {
  it("covers every copy.ts module under src/components", () => {
    const onDisk = walk(join(PROJECT_ROOT, "src/components"))
      .filter((path) => /\/copy\.ts$/.test(path) && !TEST_FILE.test(path))
      .sort();
    expect(onDisk).toEqual(Object.keys(COPY_MODULES).sort());
  });

  it("reads real strings from the copy modules", () => {
    expect(copyStrings().length).toBeGreaterThan(50);
  });

  it("contains none of the unsafe wording the E1 audit removed", () => {
    const hits: string[] = [];
    for (const { path, text } of copyStrings()) {
      for (const rule of UNSAFE_WORDING) {
        if (rule.pattern.test(text)) {
          hits.push(`${path}: ${rule.name} (${rule.reason}): "${text}"`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
