import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { openLetter } from "./open";
import { generateBackupKey, parseBackupKey } from "./backup-key";
import { GOLDEN_BACKUP_KEY } from "./golden.test-data";
import {
  decodeBase64url,
  envelopeHash as computeEnvelopeHash,
  headerV3Schema,
  parseEnvelope,
  parsePayload,
  type EnvelopeV3,
  type PayloadV3,
} from "../seal-format";

// Known-answer test for the format 3 golden fixture
// (src/lib/seal-format/__fixtures__/golden-v3-envelope.json). The fixture is a
// real sealed envelope, produced once with sealLetter's `format3` option, the
// golden backup key, and fixed test bytes for the server secret and the passkey
// PRF output (both stored in the fixture). It holds a passkey wrap and a backup
// wrap, the wax `ochre` in the header and the name in the payload. All data is
// fake. The format 1 and 2 golden fixtures are not touched by this file.

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = join(
  here,
  "..",
  "seal-format",
  "__fixtures__",
  "golden-v3-envelope.json",
);

interface GoldenV3 {
  envelope: EnvelopeV3;
  envelopeHash: string;
  serverSecret: string;
  prfOutput: string;
  backupKey: string;
  expectedPayload: PayloadV3;
}

function readGoldenV3(): GoldenV3 {
  return JSON.parse(readFileSync(fixturePath, "utf8")) as GoldenV3;
}

function bytes(b64url: string): Uint8Array {
  return decodeBase64url(b64url);
}

function goldenKey() {
  const parsed = parseBackupKey(readGoldenV3().backupKey);
  if (!parsed.ok) throw new Error("golden key does not parse");
  return parsed.key;
}

// The payload the fixture was sealed from, written out in full. The fixture's
// own `expectedPayload` must equal it, so neither can drift alone.
const GOLDEN_PAYLOAD: PayloadV3 = {
  format_version: 3,
  name: "Golden test letter",
  letter_text:
    "Test letter for the format 3 golden fixture. The winter was long and I was planning a move.",
  written_as_of: "2026-12-24",
  metrics: [],
  figures: [],
  recall_questions: [
    {
      id: "q1",
      answer_type: "text",
      text: "What worries me most right now?",
      sealed_answer: "Whether the move will go well.",
    },
    {
      id: "q2",
      answer_type: "text",
      text: "What am I looking forward to?",
      sealed_answer: "A quiet first morning in the new place.",
    },
  ],
};

describe("format 3 golden fixture", () => {
  it("is a schema-valid format 3 envelope whose stored hash matches its content", async () => {
    const golden = readGoldenV3();
    expect(parseEnvelope(golden.envelope).ok).toBe(true);
    expect(headerV3Schema.safeParse(golden.envelope).success).toBe(true);
    expect(golden.envelope.formatVersion).toBe(3);
    expect(await computeEnvelopeHash(golden.envelope)).toBe(golden.envelopeHash);
    expect(golden.envelopeHash).toBe(
      "b9d16df557336bf31b1eb47b205d58844b4c70c73323e1daa1ce7432c7235b52",
    );
  });

  it("has the expected wax in the header and no name outside the ciphertext", () => {
    const golden = readGoldenV3();
    expect(golden.envelope.wax).toBe("ochre");
    expect(JSON.stringify(golden.envelope)).not.toContain(GOLDEN_PAYLOAD.name);
    expect(golden.envelope.wrappedDeks.map((w) => w.factor)).toEqual([
      "backup",
      "passkey",
    ]);
  });

  it("stores an expected payload that is the sealed payload and parses as format 3", () => {
    const golden = readGoldenV3();
    expect(golden.expectedPayload).toEqual(GOLDEN_PAYLOAD);
    const parsed = parsePayload(golden.expectedPayload);
    expect(parsed.ok).toBe(true);
    expect(golden.backupKey).toBe(GOLDEN_BACKUP_KEY);
  });

  it("opens with the backup key to the sealed payload", async () => {
    const golden = readGoldenV3();
    const result = await openLetter({
      envelope: golden.envelope,
      envelopeHash: golden.envelopeHash,
      serverSecret: bytes(golden.serverSecret),
      backupKey: goldenKey(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toEqual(GOLDEN_PAYLOAD);
    expect(result.payload.format_version).toBe(3);
  });

  it("opens with the passkey PRF output to the sealed payload", async () => {
    const golden = readGoldenV3();
    const result = await openLetter({
      envelope: golden.envelope,
      envelopeHash: golden.envelopeHash,
      serverSecret: bytes(golden.serverSecret),
      passkey: { prfOutput: bytes(golden.prfOutput) },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toEqual(GOLDEN_PAYLOAD);
  });

  it("a different backup key cannot open the fixture -> wrong_key with no payload", async () => {
    const golden = readGoldenV3();
    const result = await openLetter({
      envelope: golden.envelope,
      envelopeHash: golden.envelopeHash,
      serverSecret: bytes(golden.serverSecret),
      backupKey: generateBackupKey(),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("wrong_key");
    expect(result).not.toHaveProperty("payload");
  });

  it("a different PRF output cannot open the fixture -> wrong_key with no payload", async () => {
    const golden = readGoldenV3();
    const prf = bytes(golden.prfOutput);
    prf[0] ^= 0x01;
    const result = await openLetter({
      envelope: golden.envelope,
      envelopeHash: golden.envelopeHash,
      serverSecret: bytes(golden.serverSecret),
      passkey: { prfOutput: prf },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("wrong_key");
    expect(result).not.toHaveProperty("payload");
  });

  it("a wrong server secret cannot open the fixture -> wrong_key with no payload", async () => {
    const golden = readGoldenV3();
    const secret = bytes(golden.serverSecret);
    secret[0] ^= 0x01;
    const result = await openLetter({
      envelope: golden.envelope,
      envelopeHash: golden.envelopeHash,
      serverSecret: secret,
      backupKey: goldenKey(),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("wrong_key");
    expect(result).not.toHaveProperty("payload");
  });

  it("a changed wax in the header is detected -> no payload", async () => {
    const golden = readGoldenV3();
    const tampered = { ...golden.envelope, wax: "red" as const };
    const result = await openLetter({
      envelope: tampered,
      envelopeHash: golden.envelopeHash,
      serverSecret: bytes(golden.serverSecret),
      backupKey: goldenKey(),
    });
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("payload");
  });
});
