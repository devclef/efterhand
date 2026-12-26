// Geist is the only bundled font (issue #145). The old faces, Inter and
// EB Garamond, are deleted; this test keeps them from coming back.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const FONTS_DIR = resolve(__dirname);
const SRC_DIR = resolve(__dirname, "..", "..");
const SCANNED = /\.(ts|tsx|css|mjs)$/;
const SKIPPED_DIRS = new Set(["node_modules", ".next"]);

// A path or import names the file with its extension or after "fonts/",
// for example "./fonts/Inter-Variable.woff2" or url(EBGaramond-OFL.txt).
// Escaped names inside a test's regex (Inter-Variable\.woff2) don't match.
const OLD_FONT_REF =
  /(?:fonts\/(?:Inter-Variable|Inter-OFL|EBGaramond-Variable|EBGaramond-OFL)\b)|(?:\b(?:Inter-Variable|EBGaramond-Variable)\.woff2?\b)|(?:\b(?:Inter-OFL|EBGaramond-OFL)\.txt\b)/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (SCANNED.test(name)) out.push(full);
  }
  return out;
}

describe("src/app/fonts", () => {
  it("holds only Geist, its licence, the note and this test", () => {
    expect(readdirSync(FONTS_DIR).sort()).toEqual(
      ["Geist-OFL.txt", "Geist-Variable.woff2", "NOTE.md", "fonts-folder.test.ts"].sort(),
    );
  });

  it("NOTE.md does not mention Inter or EB Garamond", () => {
    const note = readFileSync(join(FONTS_DIR, "NOTE.md"), "utf8");
    expect(note).not.toMatch(/\binter\b|garamond/i);
  });

  it("no file under src outside the fonts folder refers to an old font file", () => {
    const offenders = walk(SRC_DIR)
      .filter((file) => !file.startsWith(FONTS_DIR + sep))
      .filter((file) => OLD_FONT_REF.test(readFileSync(file, "utf8")))
      .map((file) => relative(SRC_DIR, file));
    expect(offenders).toEqual([]);
  });

  it("the reference pattern catches a path and an import", () => {
    expect(OLD_FONT_REF.test('src: "./fonts/Inter-Variable.woff2"')).toBe(true);
    expect(OLD_FONT_REF.test("import x from '../fonts/EBGaramond-Variable'")).toBe(true);
    expect(OLD_FONT_REF.test("EBGaramond-OFL.txt")).toBe(true);
    expect(OLD_FONT_REF.test("not.toMatch(/Inter-Variable\\.woff2/)")).toBe(false);
  });
});
