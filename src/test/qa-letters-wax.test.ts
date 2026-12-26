// writeQaLetters (tools/qa/qa-letters.mjs) inserts each letter's wax colour from its
// header (issue #144). A format 3 letter keeps its own colour in the `letters.wax`
// column; formats 1 and 2 have none and get the column's default, red.

import { randomBytes } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { writeQaLetters } from "../../tools/qa/qa-letters.mjs";

const NOW = Date.parse("2026-12-22T16:00:00.000Z");

/** A fake postgres-js client that keeps each insert's SQL text and values. */
function fakeClient() {
  const inserts: { text: string; values: unknown[] }[] = [];
  const tx = (strings: TemplateStringsArray, ...values: unknown[]) => {
    inserts.push({ text: strings.join("?"), values });
    return Promise.resolve([]);
  };
  const sql = {
    begin: vi.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx)),
    end: vi.fn(async () => {}),
  };
  return { sql, inserts };
}

/** A stand-in passkey: any 32 bytes do for sealing; nothing here opens the letters. */
const passkey = {
  rpId: "localhost",
  credentialId: new Uint8Array(16).fill(1),
  evaluate: async () => new Uint8Array(randomBytes(32)),
};

describe("qa-letters wax column", () => {
  it("inserts the header's wax colour, or red when the header has none", async () => {
    const { sql, inserts } = fakeClient();
    await writeQaLetters({
      databaseUrl: "postgres://u:p@localhost/efterhand_qa",
      now: NOW,
      connect: async () => sql,
      allFormats: true,
      passkey,
    });
    expect(inserts.length).toBeGreaterThan(3);
    const colours = new Set<unknown>();
    for (const { text, values } of inserts) {
      expect(text).toMatch(/server_secret, wax\)/);
      const envelope = JSON.parse(values[1] as string) as { formatVersion: number; wax?: string };
      const wax = values[values.length - 1];
      if (envelope.formatVersion === 3) expect(wax).toBe(envelope.wax);
      else expect(wax).toBe("red");
      colours.add(wax);
    }
    // The format 3 seeds use other colours, so the column is not just the default.
    expect([...colours].some((c) => c !== "red")).toBe(true);
  });
});
