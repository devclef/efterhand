// TEST ONLY: seal a letter in format 1 or 2 (issue #143).
//
// The app seals new letters in format 3 only; `sealLetter` refuses an input
// without `format3`. Letters sealed in formats 1 and 2 still exist and must
// keep opening, so tests still need to make them. This helper runs the same
// seal steps `sealLetter` uses (`sealChecked` in ../seal), without `format3`,
// so its output is byte for byte what format 1 and 2 sealing produced before.
//
// Never import this from production code: no-legacy-seal-import.test.ts fails
// if any non-test file outside src/lib/crypto/testing/ imports it, and the
// crypto barrel does not re-export it.

import { sealChecked, type SealInput, type SealResult } from "../seal";

/** Inputs to `sealLegacyLetter`: a `SealInput` without `format3`. */
export type LegacySealInput = Omit<SealInput, "format3">;

/**
 * Seal `input.payload` in its own format_version (1 or 2). A payload that says
 * format 3 is refused with `SealError("envelope")`, as before. The passkey's
 * `prfOutput` is zeroed before this function returns or throws.
 */
export async function sealLegacyLetter(input: LegacySealInput): Promise<SealResult> {
  try {
    return await sealChecked({ ...input, format3: undefined });
  } finally {
    input.passkey?.prfOutput.fill(0);
  }
}
