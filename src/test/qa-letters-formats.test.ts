import { describe, expect, it } from "vitest";

import {
  QA_FAKE_FIGURE_VALUE,
  QA_FAKE_SOURCE_URL,
  QA_SEEDS,
  QA_TEXT_MARKER,
  buildQaLetters,
} from "../../tools/qa/qa-letters.mjs";
import { parseBackupKey } from "@/lib/crypto/backup-key";
import { openLetter } from "@/lib/crypto/open";
import {
  canonicalize,
  decodeBase64url,
  envelopeHash,
  meetsRealLock,
  parseEnvelope,
  parsePayload,
} from "@/lib/seal-format";

/**
 * The QA format seeds (issue #144): letters sealed in formats 1, 2 and 3 open
 * with the real opening code. Each seed is built, its stored envelope hash is
 * checked, and it is opened with src/lib/crypto/open.ts by its own route: the
 * backup key, or a passkey with a fixed fake PRF output. This proves letters
 * sealed in formats 1 and 2 still open next to format 3.
 */

const NOW = Date.parse("2026-12-26T12:00:00.000Z");

/** A fixed fake PRF output and credential: test material, not from any device. */
const FAKE_PRF_OUTPUT = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) & 0xff);
const FAKE_CREDENTIAL_ID = Uint8Array.from({ length: 16 }, (_, i) => 0xa0 + i);
const RP_ID = "localhost";

function fakePasskey() {
  const salts: Uint8Array[] = [];
  return {
    salts,
    passkey: {
      rpId: RP_ID,
      credentialId: FAKE_CREDENTIAL_ID,
      evaluate: async (prfSalt: Uint8Array) => {
        salts.push(prfSalt.slice());
        return FAKE_PRF_OUTPUT.slice();
      },
    },
  };
}

async function buildAll() {
  const { salts, passkey } = fakePasskey();
  const built = await buildQaLetters({ now: NOW, allFormats: true, passkey });
  return { ...built, salts };
}

describe("QA_SEEDS", () => {
  it("covers every format, both unlock routes and a still-sealed letter in each", () => {
    for (const format of [1, 2, 3]) {
      for (const unlock of ["backup", "passkey"]) {
        expect(
          QA_SEEDS.some((s) => s.format === format && s.unlock === unlock && !s.stillSealed),
          `format ${format}, ${unlock}`,
        ).toBe(true);
      }
      expect(QA_SEEDS.some((s) => s.format === format && s.stillSealed), `format ${format}, still sealed`).toBe(true);
    }
    expect(new Set(QA_SEEDS.map((s) => s.fixture)).size).toBe(QA_SEEDS.length);
  });

  it("matches the letters buildQaLetters seals", async () => {
    const { letters } = await buildAll();
    expect(
      letters.map((l) => ({ fixture: l.fixture, format: l.format, unlock: l.unlock, stillSealed: l.stillSealed })),
    ).toEqual(QA_SEEDS.map(({ fixture, format, unlock, stillSealed }) => ({ fixture, format, unlock, stillSealed })));
  });

  it("refuses the format seeds without a passkey", async () => {
    await expect(buildQaLetters({ now: NOW, allFormats: true })).rejects.toThrow(/passkey/);
  });
});

describe("QA format seeds", () => {
  it("are valid in their own format and pass the real lock rule", async () => {
    const { letters } = await buildAll();
    for (const l of letters) {
      const payload = parsePayload(l.payload);
      const envelope = parseEnvelope(l.envelope);
      expect(payload.ok, l.fixture).toBe(true);
      expect(envelope.ok, l.fixture).toBe(true);
      expect(l.envelope.formatVersion).toBe(l.format);
      expect(l.payload.format_version).toBe(l.format);
      expect(meetsRealLock(Date.parse(l.opensAt), Date.parse(l.sealedAt))).toBe(true);
      expect(Date.parse(l.opensAt) > NOW).toBe(l.stillSealed);
      expect(l.envelope.wrappedDeks.map((w: { factor: string }) => w.factor)).toEqual([l.unlock]);
      expect("wax" in l.envelope).toBe(l.format === 3);
    }
  });

  it("carry a passkey header only on passkey seeds, with one fresh salt each", async () => {
    const { letters, salts } = await buildAll();
    const passkeyLetters = letters.filter((l) => l.unlock === "passkey");
    expect(salts).toHaveLength(passkeyLetters.length);
    for (const [i, l] of passkeyLetters.entries()) {
      const env = l.envelope as { rpId: string; credentialId: string; prfSalt: string };
      expect(env.rpId).toBe(RP_ID);
      expect(Array.from(decodeBase64url(env.credentialId))).toEqual(Array.from(FAKE_CREDENTIAL_ID));
      expect(Array.from(decodeBase64url(env.prfSalt, 32))).toEqual(Array.from(salts[i]));
    }
    expect(new Set(salts.map((s) => Array.from(s).join(","))).size).toBe(salts.length);
    for (const l of letters.filter((x) => x.unlock === "backup")) {
      expect("rpId" in l.envelope || "credentialId" in l.envelope || "prfSalt" in l.envelope).toBe(false);
    }
  });

  it("are clearly fake", async () => {
    const { letters } = await buildAll();
    for (const l of letters) {
      expect(l.payload.letter_text.startsWith(QA_TEXT_MARKER)).toBe(true);
      expect(l.payload.letter_text).toMatch(/fake/);
      if ("name" in l.payload) expect(String(l.payload.name).startsWith(QA_TEXT_MARKER)).toBe(true);
      for (const f of l.payload.figures as Array<{ value: string; source_url: string }>) {
        expect(f.value).toBe(QA_FAKE_FIGURE_VALUE);
        expect(f.source_url).toBe(QA_FAKE_SOURCE_URL);
      }
    }
  });

  it("format 1 seals no answer with a question", async () => {
    const { letters } = await buildAll();
    for (const l of letters.filter((x) => x.format === 1)) {
      for (const q of l.payload.recall_questions) expect("sealed_answer" in q).toBe(false);
    }
  });
});

describe("QA format seeds open with the real opening code", () => {
  it("checks the envelope hash and decrypts every seed by its own route", async () => {
    const { letters, backupKey } = await buildAll();
    const parsed = parseBackupKey(backupKey);
    if (!parsed.ok) throw new Error("backup key did not parse");

    for (const l of letters) {
      const stored = JSON.parse(canonicalize(l.envelope));
      expect(l.envelopeHash).toBe(await envelopeHash(stored));
      const result = await openLetter({
        envelope: stored,
        envelopeHash: l.envelopeHash,
        serverSecret: l.serverSecret,
        ...(l.unlock === "passkey"
          ? { passkey: { prfOutput: FAKE_PRF_OUTPUT.slice() } }
          : { backupKey: parsed.key }),
      });
      expect(result.ok, l.fixture).toBe(true);
      if (result.ok) {
        expect(result.payload).toEqual(l.payload);
        expect(result.payload.format_version).toBe(l.format);
      }
    }
  });

  it("does not open a passkey seed with a different PRF output", async () => {
    const { letters } = await buildAll();
    for (const l of letters.filter((x) => x.unlock === "passkey")) {
      const result = await openLetter({
        envelope: JSON.parse(canonicalize(l.envelope)),
        envelopeHash: l.envelopeHash,
        serverSecret: l.serverSecret,
        passkey: { prfOutput: new Uint8Array(32).fill(1) },
      });
      expect(result).toEqual({ ok: false, error: { kind: "wrong_key" } });
    }
  });

  it("does not open a passkey seed with the backup key", async () => {
    const { letters, backupKey } = await buildAll();
    const parsed = parseBackupKey(backupKey);
    if (!parsed.ok) throw new Error("backup key did not parse");
    for (const l of letters.filter((x) => x.unlock === "passkey")) {
      const result = await openLetter({
        envelope: JSON.parse(canonicalize(l.envelope)),
        envelopeHash: l.envelopeHash,
        serverSecret: l.serverSecret,
        backupKey: parsed.key,
      });
      expect(result).toEqual({ ok: false, error: { kind: "wrong_key" } });
    }
  });

  it("refuses a seed whose stored hash does not match", async () => {
    const { letters } = await buildAll();
    const l = letters.find((x) => x.format === 1 && x.unlock === "passkey");
    if (l === undefined) throw new Error("no format 1 passkey seed");
    const result = await openLetter({
      envelope: JSON.parse(canonicalize(l.envelope)),
      envelopeHash: "0".repeat(64),
      serverSecret: l.serverSecret,
      passkey: { prfOutput: FAKE_PRF_OUTPUT.slice() },
    });
    expect(result).toEqual({ ok: false, error: { kind: "verification_failed" } });
  });
});
