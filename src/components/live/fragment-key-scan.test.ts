import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Source scan for the backup key (spec 06 task 12, R21.6). The key lives in
 * the browser: it is read from the fragment, typed into the key field and
 * sent only as a parsed key to openLetter. No code on the key path makes a
 * network request, writes to storage or logs. The API modules never see the
 * key text. This is a text heuristic: comments and string literals are
 * blanked first. Each file is checked for existence, so the scan cannot pass
 * by reading nothing. BackupKeyCard.tsx holds the print card too. The screens of
 * /seal that show the key, or offer it, are on the path as well (spec 22).
 */

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..");

const KEY_PATH_FILES = [
  "components/live/LiveLetter.tsx",
  "components/live/UnlockView.tsx",
  "components/live/BackupKeyCard.tsx",
  "components/live/unlock.ts",
  "components/live/seal-step/clipboard.ts",
  "components/live/seal-step/key-groups.ts",
  "components/live/useSealFlow.ts",
  "components/write/BackupOnlyScreen.tsx",
  "components/write/FailedScreen.tsx",
  "components/reveal/OpeningFlow.tsx",
  "lib/cards/fragment.ts",
  "lib/cards/card-image.ts",
  "lib/cards/use-save-image.ts",
];

const API_FILES = ["components/live/api.ts", "components/reveal/api.ts"];

const FORBIDDEN = [
  /\bfetch\s*\(/,
  /XMLHttpRequest/,
  /sendBeacon/,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bindexedDB\b/,
  /document\.cookie/,
  /serviceWorker/,
  /\bconsole\./,
  /new\s+WebSocket/,
];

/** Blank comments and string literals so only code is scanned. */
function codeOnly(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
}

function read(rel: string): string {
  const full = join(src, rel);
  expect(existsSync(full), `${rel} must exist`).toBe(true);
  const text = readFileSync(full, "utf8");
  expect(text.length, `${rel} must not be empty`).toBeGreaterThan(0);
  return codeOnly(text);
}

describe("backup key never leaves the browser (R21.6)", () => {
  for (const rel of KEY_PATH_FILES) {
    it(`${rel} makes no request, storage or console call`, () => {
      const code = read(rel);
      for (const pattern of FORBIDDEN) {
        expect(code, `${rel} matches ${pattern}`).not.toMatch(pattern);
      }
    });
  }

  it("the print card is in a scanned file, and the scan sees its code", () => {
    expect(KEY_PATH_FILES).toContain("components/live/BackupKeyCard.tsx");
    expect(read("components/live/BackupKeyCard.tsx")).toMatch(/function UnsealedBackupKeyCard\b/);
  });

  it("the failure screen never holds the key", () => {
    expect(read("components/write/FailedScreen.tsx")).not.toMatch(/keyText|getBackupKeyText/);
  });

  it.each([
    'fetch("/x", { body: keyText });',
    "localStorage.setItem(name, keyText);",
    "window.sessionStorage.key = keyText;",
    "console.log(keyText);",
    "navigator.sendBeacon(url, keyText);",
    "document.cookie = keyText;",
  ])("would notice %s", (leak) => {
    const code = codeOnly(leak);
    expect(FORBIDDEN.some((pattern) => pattern.test(code))).toBe(true);
  });

  for (const rel of API_FILES) {
    it(`${rel} never references the key text`, () => {
      const code = read(rel);
      expect(code).not.toMatch(/initialBackupKey|keyText|readKeyFragment|takeBackupKeyFromLocation/);
    });
  }

  it("LiveLetter reads the key in its mount effect, before rendering the flow", () => {
    const code = read("components/live/LiveLetter.tsx");
    expect(code).toMatch(
      /useEffect\(\(\) => \{\s*const taken = takeBackupKeyFromLocation\(window\);\s*setBackupKey\(\(held\) => held \?\? taken\);\s*\}, \[\]\);/,
    );
  });

  for (const rel of ["components/live/LiveLetter.tsx", "lib/cards/fragment.ts"]) {
    it(`${rel} raises no error that could carry the key`, () => {
      const code = read(rel);
      expect(code).not.toMatch(/\bthrow\b/);
      expect(code).not.toMatch(/\bnew\s+Error\b/);
    });
  }
});
