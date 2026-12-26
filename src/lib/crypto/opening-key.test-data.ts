/**
 * Test-only helper: a per-letter opening key from a freshly sealed letter.
 *
 * Imported by tests only; no production module imports this file. The letter
 * is sealed with a fresh random backup key (no published or shared key), then
 * opened, so the opening key is the one a real opening would derive. The key
 * is non-extractable. The payload holds no figures, so nothing here can be
 * mistaken for a real figure (data-integrity.md).
 */

import { generateBackupKey } from "./backup-key";
import { openLetter } from "./open";
import { sealLegacyLetter } from "./testing/seal-legacy";
import type { PayloadV1 } from "@/lib/seal-format";

const SEALED_AT = "2026-10-31T12:00:00.000Z";
const OPENS_AT = "2027-02-01T00:00:00.000Z";

/** A v1 payload with no figures and two text questions `a1` and `a2`. */
const PAYLOAD: PayloadV1 = {
  format_version: 1,
  letter_text: "A fixture letter with no figures.",
  metrics: [],
  figures: [],
  recall_questions: [
    { id: "a1", answer_type: "text", text: "Author question 1" },
    { id: "a2", answer_type: "text", text: "Author question 2" },
  ],
};

/** A per-letter opening key and the letter ID it is bound to. */
export async function freshOpeningKey(): Promise<{
  openingKey: CryptoKey;
  letterId: Uint8Array;
}> {
  const letterId = new Uint8Array(16);
  globalThis.crypto.getRandomValues(letterId);
  const serverSecret = new Uint8Array(32);
  globalThis.crypto.getRandomValues(serverSecret);
  const backupKey = generateBackupKey();

  const { envelope, envelopeHash } = await sealLegacyLetter({
    payload: PAYLOAD,
    letterId,
    serverSecret,
    backupKey,
    sealedAt: SEALED_AT,
    opensAt: OPENS_AT,
  });

  const opened = await openLetter({
    envelope,
    envelopeHash,
    serverSecret,
    backupKey,
  });
  if (!opened.ok) throw new Error(`openLetter failed: ${opened.error.kind}`);
  return { openingKey: opened.openingKey, letterId };
}
