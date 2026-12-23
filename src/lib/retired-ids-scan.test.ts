import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { RETIRED_LETTER_IDS } from "./personas";

/**
 * Every ID in RETIRED_LETTER_IDS (the `retired_letter_ids` of
 * content/personas/personas.json) must not appear in any tracked file, except
 * that list itself and the specs under .kiro/specs/. The scan takes the file
 * list from `git ls-files`. If there is no .git or git fails, it walks the
 * project from disk instead, skipping dependencies, build output and the files
 * .gitignore ignores.
 */

const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PERSONA_LIST = "content/personas/personas.json";
const SPECS_DIR = ".kiro/specs/";

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

/** Folders the fallback walk skips: VCS, dependencies, build and tool output. */
const SKIPPED_DIRS = new Set([
  ".git",
  ".kirocrew-work",
  ".next",
  "node_modules",
  "out",
  "build",
  "dist",
  "coverage",
  "__pycache__",
  "layout-check-shots",
  "qa-shots",
]);

/** Files the fallback walk skips, matching the ignored files in .gitignore. */
const SKIPPED_FILE = /^(\.env(\..*)?|.*\.tsbuildinfo|.*\.log|\.DS_Store)$/;

/**
 * Every file under the project that git would track, walked from disk.
 * Used when there is no .git or `git ls-files` fails (for example in a
 * source tarball or a container without git).
 */
function walkProject(dir: string = PROJECT_ROOT): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      out.push(...walkProject(full));
    } else if (entry.isFile() && entry.name !== ".git") {
      // A git worktree has a .git file pointing at the main clone.
      if (entry.name === ".env.example" || !SKIPPED_FILE.test(entry.name)) {
        out.push(toPosix(relative(PROJECT_ROOT, full)));
      }
    }
  }
  return out;
}

/** Tracked files from git, or a walk of the project when git is unavailable. */
function trackedFiles(): string[] {
  if (!existsSync(join(PROJECT_ROOT, ".git"))) return walkProject();
  try {
    const out = execFileSync("git", ["ls-files", "-z"], {
      cwd: PROJECT_ROOT,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.split("\0").filter((path) => path.length > 0);
  } catch {
    return walkProject();
  }
}

interface ScannedFile {
  path: string;
  text: string;
}

/** Each retired ID found in a file outside the exempt paths, naming the file. */
function findRetiredIdHits(files: readonly ScannedFile[], ids: readonly string[]): string[] {
  const hits: string[] = [];
  for (const { path, text } of files) {
    if (path === PERSONA_LIST || path.startsWith(SPECS_DIR)) continue;
    for (const id of ids) {
      if (text.includes(id)) hits.push(`${path} contains retired ID ${id}`);
    }
  }
  return hits;
}

describe("retired persona letter IDs", () => {
  it("reads the retired IDs from RETIRED_LETTER_IDS", () => {
    expect(RETIRED_LETTER_IDS.length).toBeGreaterThan(0);
    expect(RETIRED_LETTER_IDS.every((id) => id.length > 0)).toBe(true);
  });

  it("appears in no tracked file outside the Persona_List and .kiro/specs/", () => {
    const files = trackedFiles();

    // Guard against a vacuous pass: the scan must see the real repository.
    expect(files.length).toBeGreaterThan(100);

    const scanned: ScannedFile[] = files.map((path) => ({
      path,
      text: readFileSync(join(PROJECT_ROOT, path), "utf8"),
    }));
    expect(findRetiredIdHits(scanned, RETIRED_LETTER_IDS)).toEqual([]);
  });

  it("falls back to a project walk that finds tracked files and skips output", () => {
    const files = walkProject();
    expect(files).toContain("package.json");
    expect(files).toContain(PERSONA_LIST);
    expect(files.length).toBeGreaterThan(100);
    for (const dir of SKIPPED_DIRS) {
      expect(files.filter((path) => path.split("/").includes(dir))).toEqual([]);
    }
    expect(files.filter((path) => path.endsWith(".tsbuildinfo"))).toEqual([]);
  });

  it("fails when a retired ID is planted in a tracked file under src/", () => {
    const planted = "src/components/planted-retired-id.ts";
    const clean = "src/components/clean-file.ts";
    const id = RETIRED_LETTER_IDS[0];
    const tracked: ScannedFile[] = [
      { path: clean, text: `export const NOTHING = "plain text";` },
      { path: planted, text: `export const LETTER = "${id}";` },
    ];
    const hits = findRetiredIdHits(tracked, RETIRED_LETTER_IDS);
    expect(hits).toEqual([`${planted} contains retired ID ${id}`]);
  });
});
