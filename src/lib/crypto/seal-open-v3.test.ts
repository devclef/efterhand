import { describe, expect, it, vi } from "vitest";
import { sealLetter, SealError, type SealInput } from "./seal";
import { sealLegacyLetter } from "./testing/seal-legacy";
import { openLetter } from "./open";
import { generateBackupKey } from "./backup-key";
import {
  decodeBase64url,
  encodeBase64url,
  envelopeHash,
  headerV3Schema,
  WAX_COLOURS,
  type EnvelopeV3,
} from "../seal-format";

// Format 3 (spec 22 "Seal format 3"): the wax colour in the header and the
// letter's name in the sealed payload. WebCrypto only; no network.

const SEALED_AT = "2026-12-24T12:00:00.000Z";
const OPENS_AT = "2027-04-01T00:00:00.000Z";
const RP_ID = "localhost";

function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}

// A format 2 body; the sealer turns it into format 3 with the name.
function body(): Record<string, unknown> {
  return {
    format_version: 2,
    letter_text: "What I think about the year ahead.",
    metrics: [],
    figures: [],
    recall_questions: [
      {
        id: "q0",
        answer_type: "text",
        text: "What worries me most right now?",
        sealed_answer: "Moving house.",
      },
    ],
  };
}

interface Sealed {
  envelope: EnvelopeV3;
  envelopeHash: string;
  serverSecret: Uint8Array;
  backupKey: ReturnType<typeof generateBackupKey>;
  prf: Uint8Array;
}

async function sealV3(
  overrides: Partial<SealInput> = {},
  options: { withPasskey?: boolean } = {},
): Promise<Sealed> {
  const serverSecret = randomBytes(32);
  const backupKey = generateBackupKey();
  const prf = randomBytes(32);
  const result = await sealLetter({
    payload: body(),
    format3: { wax: "ochre", name: "The year ahead" },
    letterId: randomBytes(16),
    serverSecret,
    backupKey,
    ...(options.withPasskey !== false
      ? {
          passkey: {
            prfOutput: prf.slice(),
            credentialId: randomBytes(16),
            prfSalt: randomBytes(32),
            rpId: RP_ID,
          },
        }
      : {}),
    sealedAt: SEALED_AT,
    opensAt: OPENS_AT,
    ...overrides,
  });
  return {
    envelope: result.envelope as EnvelopeV3,
    envelopeHash: result.envelopeHash,
    serverSecret,
    backupKey,
    prf,
  };
}

describe("sealLetter with format3", () => {
  it("writes a format 3 header with the wax and no name", async () => {
    const { envelope, envelopeHash: hash } = await sealV3();
    expect(envelope.formatVersion).toBe(3);
    expect(envelope.wax).toBe("ochre");
    expect(headerV3Schema.safeParse(envelope).success).toBe(true);
    expect(JSON.stringify(envelope)).not.toContain("The year ahead");
    expect(await envelopeHash(envelope)).toBe(hash);
  });

  it("seals every wax colour", async () => {
    for (const wax of WAX_COLOURS) {
      const { envelope } = await sealV3({ format3: { wax, name: "A letter" } });
      expect(envelope.wax).toBe(wax);
    }
  });

  it("refuses a wax that is not one of the six colours", async () => {
    await expect(
      sealV3({ format3: { wax: "purple" as never, name: "A letter" } }),
    ).rejects.toBeInstanceOf(SealError);
  });

  it("refuses a name the format 3 schema rejects", async () => {
    for (const name of ["", " padded ", "x".repeat(61), "tab\there"]) {
      await expect(sealV3({ format3: { wax: "red", name } })).rejects.toBeInstanceOf(
        SealError,
      );
    }
  });

  it("refuses a format 3 payload without the explicit format3 option", async () => {
    await expect(
      sealLetter({
        payload: { ...body(), format_version: 3, name: "A letter" },
        letterId: randomBytes(16),
        serverSecret: randomBytes(32),
        backupKey: generateBackupKey(),
        sealedAt: SEALED_AT,
        opensAt: OPENS_AT,
      }),
    ).rejects.toBeInstanceOf(SealError);
  });

  it("refuses to seal format 1 or 2 when format3 is absent, before any derivation", async () => {
    const v1 = { ...body(), format_version: 1, recall_questions: [] };
    const deriveKey = vi.spyOn(globalThis.crypto.subtle, "deriveKey");
    const deriveBits = vi.spyOn(globalThis.crypto.subtle, "deriveBits");
    const encrypt = vi.spyOn(globalThis.crypto.subtle, "encrypt");
    try {
      for (const payload of [body(), v1]) {
        const prf = randomBytes(32);
        const err = await sealLetter({
          payload,
          letterId: randomBytes(16),
          serverSecret: randomBytes(32),
          backupKey: generateBackupKey(),
          passkey: {
            prfOutput: prf,
            credentialId: randomBytes(16),
            prfSalt: randomBytes(32),
            rpId: RP_ID,
          },
          sealedAt: SEALED_AT,
          opensAt: OPENS_AT,
        }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(SealError);
        expect((err as SealError).error).toEqual({
          kind: "invalid_input",
          field: "envelope",
        });
        // The PRF output is still zeroed on refusal.
        expect(prf.every((b) => b === 0)).toBe(true);
      }
      expect(deriveKey).not.toHaveBeenCalled();
      expect(deriveBits).not.toHaveBeenCalled();
      expect(encrypt).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("seals format 2 through the test-only legacy helper when format3 is absent", async () => {
    const result = await sealLegacyLetter({
      payload: body(),
      letterId: randomBytes(16),
      serverSecret: randomBytes(32),
      backupKey: generateBackupKey(),
      sealedAt: SEALED_AT,
      opensAt: OPENS_AT,
    });
    expect(result.envelope.formatVersion).toBe(2);
    expect(result.envelope).not.toHaveProperty("wax");
  });
});

describe("openLetter opens format 3", () => {
  it("opens with the passkey and the name round-trips", async () => {
    const s = await sealV3();
    const result = await openLetter({
      envelope: s.envelope,
      envelopeHash: s.envelopeHash,
      serverSecret: s.serverSecret,
      passkey: { prfOutput: s.prf.slice() },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.format_version).toBe(3);
      if (result.payload.format_version === 3) {
        expect(result.payload.name).toBe("The year ahead");
      }
      expect(result.payload.letter_text).toBe("What I think about the year ahead.");
    }
  });

  it("opens with the backup key and the name round-trips", async () => {
    const s = await sealV3({}, { withPasskey: false });
    const result = await openLetter({
      envelope: s.envelope,
      envelopeHash: s.envelopeHash,
      serverSecret: s.serverSecret,
      backupKey: s.backupKey,
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.payload.format_version === 3) {
      expect(result.payload.name).toBe("The year ahead");
    } else {
      throw new Error("expected a format 3 payload");
    }
  });

  it("fails when the wax is changed to another colour, even with a fresh hash", async () => {
    const s = await sealV3();
    const changed: EnvelopeV3 = { ...s.envelope, wax: "blue" };
    const freshHash = await envelopeHash(changed);
    const result = await openLetter({
      envelope: changed,
      envelopeHash: freshHash,
      serverSecret: s.serverSecret,
      backupKey: s.backupKey,
    });
    expect(result).toEqual({ ok: false, error: { kind: "tampered" } });
  });

  it("fails verification when the wax is changed and the stored hash kept", async () => {
    const s = await sealV3();
    const result = await openLetter({
      envelope: { ...s.envelope, wax: "green" },
      envelopeHash: s.envelopeHash,
      serverSecret: s.serverSecret,
      backupKey: s.backupKey,
    });
    expect(result).toEqual({ ok: false, error: { kind: "verification_failed" } });
  });

  it("fails with a wrong backup key", async () => {
    const s = await sealV3();
    const result = await openLetter({
      envelope: s.envelope,
      envelopeHash: s.envelopeHash,
      serverSecret: s.serverSecret,
      backupKey: generateBackupKey(),
    });
    expect(result).toEqual({ ok: false, error: { kind: "wrong_key" } });
  });

  it("fails with a wrong passkey PRF output", async () => {
    const s = await sealV3();
    const result = await openLetter({
      envelope: s.envelope,
      envelopeHash: s.envelopeHash,
      serverSecret: s.serverSecret,
      passkey: { prfOutput: randomBytes(32) },
    });
    expect(result).toEqual({ ok: false, error: { kind: "wrong_key" } });
  });

  it("fails with a wrong server secret", async () => {
    const s = await sealV3();
    const result = await openLetter({
      envelope: s.envelope,
      envelopeHash: s.envelopeHash,
      serverSecret: randomBytes(32),
      backupKey: s.backupKey,
    });
    expect(result).toEqual({ ok: false, error: { kind: "wrong_key" } });
  });

  it("fails as tampered when the ciphertext is altered", async () => {
    const s = await sealV3();
    const bytes = decodeBase64url(s.envelope.payloadCiphertext);
    bytes[0] ^= 0x01;
    const changed: EnvelopeV3 = {
      ...s.envelope,
      payloadCiphertext: encodeBase64url(bytes),
    };
    const result = await openLetter({
      envelope: changed,
      envelopeHash: await envelopeHash(changed),
      serverSecret: s.serverSecret,
      backupKey: s.backupKey,
    });
    expect(result).toEqual({ ok: false, error: { kind: "tampered" } });
  });

  it("refuses a format 3 header relabelled as format 2", async () => {
    const s = await sealV3();
    const relabelled: Record<string, unknown> = { ...s.envelope, formatVersion: 2 };
    delete relabelled.wax;
    const result = await openLetter({
      envelope: relabelled,
      envelopeHash: await envelopeHash(relabelled as never),
      serverSecret: s.serverSecret,
      backupKey: s.backupKey,
    });
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("payload");
  });
});
