// Guards the frozen HKDF info labels (crypto.md, "Frozen identifiers").
//
// Test 1 pins the exact bytes of each label. Test 2 makes sure the old name
// appears nowhere else in the crypto library's source, so a rename can only
// happen by editing these labels on purpose.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { INFO_KEK_BACKUP, INFO_KEK_PASSKEY, INFO_OPENING } from "./kdf";
import { INFO_SHELF_NAME, INFO_SHELF_TOKEN, SHELF_SALT_LABEL } from "./shelf";

const CRYPTO_DIR = __dirname;

const FROZEN: ReadonlyArray<[name: string, actual: string, expected: string]> =
  [
    ["INFO_KEK_BACKUP", INFO_KEK_BACKUP, "revenant-kek-backup-v1"],
    ["INFO_OPENING", INFO_OPENING, "revenant-opening-v1"],
    ["INFO_KEK_PASSKEY", INFO_KEK_PASSKEY, "revenant-kek-passkey-v1"],
    // Spec 22: change one and people can no longer find their letters.
    ["SHELF_SALT_LABEL", SHELF_SALT_LABEL, "efterhand-shelf-salt-v1"],
    ["INFO_SHELF_TOKEN", INFO_SHELF_TOKEN, "efterhand-shelf-token-v1"],
    ["INFO_SHELF_NAME", INFO_SHELF_NAME, "efterhand-shelf-name-v1"],
  ];

const utf8 = new TextEncoder();

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__fixtures__") continue;
      out.push(...sourceFiles(path));
      continue;
    }
    if (!/\.tsx?$/.test(entry.name)) continue;
    if (/\.test\.tsx?$/.test(entry.name)) continue;
    out.push(path);
  }
  return out;
}

describe("frozen HKDF info labels", () => {
  it.each(FROZEN)("%s keeps its exact bytes", (name, actual, expected) => {
    expect(
      Array.from(utf8.encode(actual)),
      `${name} changed. Every sealed letter derives its keys with these bytes, ` +
        "so changing them makes sealed letters undecryptable. " +
        "A new label needs a new format version (crypto.md, Frozen identifiers).",
    ).toEqual(Array.from(utf8.encode(expected)));
  });

  it("the old name appears in crypto source only as a frozen label", () => {
    const files = sourceFiles(CRYPTO_DIR);
    expect(files.length).toBeGreaterThan(0);
    const hits: string[] = [];
    for (const file of files) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        let rest = line;
        for (const [, , label] of FROZEN) {
          rest = rest.split(label).join("");
        }
        if (/revenant/i.test(rest)) {
          hits.push(`${relative(CRYPTO_DIR, file)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(
      hits,
      "Only the frozen labels may carry the old name:\n" +
        hits.join("\n"),
    ).toEqual([]);
  });
});
