// Seal a letter: build the stored envelope from a plaintext payload (design.md
// "Seal", crypto.md).
//
// The browser encrypts; the server only ever stores the ciphertext, the
// unencrypted header and the per-letter time-lock `serverSecret`. `sealLetter`
// does all of this in the browser:
//
//   1. Reject a wrong-length letter ID or server secret, a missing factor, a
//      malformed passkey factor, and a `written_as_of` later than the seal
//      date, BEFORE any key derivation (R3.3, R1.4, R8.7). These throw
//      `SealError` (an Error carrying an `invalid_input` detail), so a spy on
//      subtle.deriveKey/deriveBits/encrypt records zero calls.
//   2. Generate a random 32-byte DEK and wrap it once per factor present:
//      KEK_backup (folds in the server secret, so the backup factor cannot
//      unwrap before the server releases the secret at the opening date) and
//      KEK_passkey (from the PRF output, also folding in the server secret).
//   3. Re-open the passkey wrap and compare it with the DEK (R8.5). A throw or a
//      difference gives `SealError.wrapFailed()` and no envelope.
//   4. Build the header without the ciphertext, encrypt the canonical payload
//      with the DEK and the canonical header as AAD, then add the ciphertext
//      and compute the envelope hash.
//
// The DEK, backup key, PRF output and server secret never leave the browser
// and are never logged (crypto.md). The DEK and `passkey.prfOutput` are zeroed
// best-effort before returning.
//
// WebCrypto only, browser-safe: the one platform dependency is
// `globalThis.crypto`. This module imports `../seal-format` (pure) and the
// sibling crypto modules; it imports no `node:` module and nothing from
// src/lib/db.

import {
  canonicalize,
  encodeBase64url,
  envelopeHash as computeEnvelopeHash,
  parsePayload,
  WAX_COLOURS,
  type EnvelopeV1,
  type EnvelopeV2,
  type EnvelopeV3,
  type PayloadV1,
  type PayloadV2,
  type PayloadV3,
  type WaxColour,
} from "../seal-format";
import { isRpId } from "../seal-format/v1/header";
import { concatBytes, sameBytes, toArrayBufferView, zero } from "./bytes";
import { deriveBackupKek, derivePasskeyKek } from "./kdf";
import type { BackupKeyBytes, OpenError, SealErrorDetail } from "./errors";

const LETTER_ID_BYTES = 16;
const SERVER_SECRET_BYTES = 32;
const DEK_BYTES = 32;
const GCM_NONCE_BYTES = 12;
const PRF_OUTPUT_BYTES = 32;
const PRF_SALT_BYTES = 32;
const CREDENTIAL_ID_MAX_BYTES = 1023;

const utf8 = new TextEncoder();

type InvalidInputField = Extract<OpenError, { kind: "invalid_input" }>["field"];

/**
 * An error thrown by `sealLetter` for an input precondition that fails before
 * any key derivation, or for a passkey wrap that does not unwrap to the DEK.
 * `error` is a `SealErrorDetail`: `invalid_input` with a field, or
 * `wrap_failed`. The message is the fixed kind string and names no value
 * (R3.16).
 *
 * `new SealError("letterId")` builds an `invalid_input` error for that field.
 * `SealError.wrapFailed()` builds the `wrap_failed` error.
 */
export class SealError extends Error {
  readonly error: SealErrorDetail;

  constructor(detail: InvalidInputField | SealErrorDetail) {
    const normalised: SealErrorDetail =
      typeof detail === "string" ? { kind: "invalid_input", field: detail } : detail;
    super(normalised.kind);
    this.name = "SealError";
    this.error = normalised;
  }

  /** The passkey wrap did not unwrap to the DEK (R8.5). */
  static wrapFailed(): SealError {
    return new SealError({ kind: "wrap_failed" });
  }
}

/**
 * The passkey factor for `sealLetter`. `prfOutput` is the 32-byte PRF result
 * for `prfSalt` from `confirmPasskey`; `sealLetter` zeroes it before it
 * returns. `credentialId` is 1..1023 bytes, `prfSalt` is 32 bytes and `rpId`
 * is a lowercase hostname (see `isRpId`).
 */
export interface PasskeyFactor {
  prfOutput: Uint8Array;
  credentialId: Uint8Array;
  prfSalt: Uint8Array;
  rpId: string;
}

/**
 * The explicit choice to seal in format 3 (spec 22 "Seal format 3"). `wax` goes
 * in the header, so the payload's AES-GCM tag and the envelope hash cover it.
 * `name` goes in the encrypted payload, never in the header.
 */
export interface SealFormat3 {
  /** The wax colour the writer picked, one of `WAX_COLOURS`. */
  wax: WaxColour;
  /** The letter's name, 1-60 code points, trimmed, no control characters. */
  name: string;
}

/** Inputs to `sealLetter`. At least one of `backupKey` and `passkey` is required. */
export interface SealInput {
  /**
   * The plaintext payload: the format 2 body. `sealLetter` sets
   * `format_version` to 3 and adds `name` from `format3`, then validates it
   * with `parsePayload`, which selects the schema by `format_version`.
   */
  payload: unknown;
  /**
   * Seal in format 3. `sealLetter` refuses an input without it with
   * `SealError("envelope")`, so the app can only seal format 3 (issue #143).
   * It stays optional in the type because format 1 and 2 letters are sealed
   * only by the test helper in `./testing/seal-legacy`, which never passes it.
   */
  format3?: SealFormat3;
  /** The letter's 16 random ID bytes. */
  letterId: Uint8Array;
  /** The per-letter 32-byte time-lock secret (released by the server). */
  serverSecret: Uint8Array;
  /** The validated 16-byte backup key from `parseBackupKey`/`generateBackupKey`. */
  backupKey?: BackupKeyBytes;
  /** The passkey factor. Adds a `passkey` wrap and the header passkey fields. */
  passkey?: PasskeyFactor;
  /** The seal time as a millisecond-precision ISO `Z` timestamp. */
  sealedAt: string;
  /** The opening time as a millisecond-precision ISO `Z` timestamp. */
  opensAt: string;
}

/** The sealed envelope plus its SHA-256 hash. */
export interface SealResult {
  envelope: EnvelopeV1 | EnvelopeV2 | EnvelopeV3;
  envelopeHash: string;
}

/** A header before its ciphertext is added, in either format version. */
type HeaderWithoutCiphertext =
  | Omit<EnvelopeV1, "payloadCiphertext">
  | Omit<EnvelopeV2, "payloadCiphertext">
  | Omit<EnvelopeV3, "payloadCiphertext">;

/** A fresh random nonce of the AES-GCM nonce length. */
function randomNonce(): Uint8Array<ArrayBuffer> {
  const nonce = new Uint8Array(GCM_NONCE_BYTES);
  globalThis.crypto.getRandomValues(nonce);
  return nonce;
}

/** The AAD for a wrap: `letterId ‖ utf8(factor)`. */
function wrapAad(letterId: Uint8Array, factor: "backup" | "passkey"): Uint8Array<ArrayBuffer> {
  return concatBytes(letterId, utf8.encode(factor));
}

/**
 * Check the passkey factor's shape before any derivation. Returns true only
 * when every field has the length and form the header schema accepts.
 */
function passkeyFactorIsValid(passkey: PasskeyFactor): boolean {
  return (
    passkey.prfOutput.length === PRF_OUTPUT_BYTES &&
    passkey.prfSalt.length === PRF_SALT_BYTES &&
    passkey.credentialId.length >= 1 &&
    passkey.credentialId.length <= CREDENTIAL_ID_MAX_BYTES &&
    isRpId(passkey.rpId)
  );
}

/** A wrapped DEK entry as it appears in the header. */
interface WrapEntry {
  factor: "backup" | "passkey";
  nonce: Uint8Array<ArrayBuffer>;
  wrappedKey: Uint8Array<ArrayBuffer>;
}

/**
 * Wrap the raw DEK bytes under `kek` with AES-GCM and a fresh nonce. AAD is
 * `letterId ‖ utf8(factor)`. The result is 48 bytes (32 + 16 tag).
 */
async function wrapDek(
  kek: CryptoKey,
  dek: Uint8Array,
  letterId: Uint8Array,
  factor: "backup" | "passkey",
): Promise<WrapEntry> {
  const nonce = randomNonce();
  const wrappedBuf = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: wrapAad(letterId, factor) },
    kek,
    toArrayBufferView(dek),
  );
  return { factor, nonce, wrappedKey: new Uint8Array(wrappedBuf) };
}

/**
 * Unwrap the passkey wrap again with the same KEK, nonce and AAD and compare
 * the bytes with the DEK (R8.5). A decrypt that throws, or bytes that differ,
 * gives `SealError.wrapFailed()`. The backup wrap needs no check.
 */
async function unwrapCheck(
  kek: CryptoKey,
  wrap: WrapEntry,
  dek: Uint8Array,
  letterId: Uint8Array,
): Promise<void> {
  let unwrapped: ArrayBuffer;
  try {
    unwrapped = await globalThis.crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: toArrayBufferView(wrap.nonce),
        additionalData: wrapAad(letterId, wrap.factor),
      },
      kek,
      toArrayBufferView(wrap.wrappedKey),
    );
  } catch {
    throw SealError.wrapFailed();
  }
  const view = new Uint8Array(unwrapped);
  const matches = sameBytes(view, dek);
  zero(view);
  if (!matches) {
    throw SealError.wrapFailed();
  }
}

/**
 * Seal a letter.
 *
 * Steps follow design.md "Seal" exactly:
 *   1. Length, factor and passkey-shape checks, then the payload schema and the
 *      `written_as_of` rule. All run before any derivation.
 *   2. A random DEK is wrapped with KEK_backup (AAD `letterId ‖ "backup"`) when
 *      a backup key is given, and with KEK_passkey (AAD `letterId ‖ "passkey"`)
 *      when a passkey is given. The passkey wrap is unwrapped and compared.
 *   3. The payload is encrypted with the DEK, AAD the canonical header without
 *      the ciphertext, and the result folded into the envelope with its hash.
 *
 * Throws `SealError` for an invalid input or a failed wrap check; otherwise
 * resolves with the envelope and its hash. The passkey's `prfOutput` is zeroed
 * before this function returns or throws.
 */
export async function sealLetter(input: SealInput): Promise<SealResult> {
  try {
    // New letters are sealed in format 3 only (issue #143, R13.1). Refused
    // before any other check or key derivation.
    if (input.format3 === undefined) {
      throw new SealError("envelope");
    }
    return await sealChecked(input);
  } finally {
    input.passkey?.prfOutput.fill(0);
  }
}

/**
 * The seal steps shared by `sealLetter` and the test-only format 1 and 2
 * helper `sealLegacyLetter` in `./testing/seal-legacy`. Without `format3` it
 * seals the payload's own format_version (1 or 2), exactly as every format 1
 * and 2 letter was sealed. Not exported from the crypto barrel. Nothing outside
 * this module and `./testing/seal-legacy` may call it (guarded by
 * no-legacy-seal-import.test.ts). The caller zeroes `passkey.prfOutput`.
 */
export async function sealChecked(input: SealInput): Promise<SealResult> {
  const { letterId, serverSecret, backupKey, passkey, sealedAt, opensAt } = input;

  // Step 1: input checks BEFORE any key derivation (R3.3, R8.7).
  if (letterId.length !== LETTER_ID_BYTES) {
    throw new SealError("letterId");
  }
  if (serverSecret.length !== SERVER_SECRET_BYTES) {
    throw new SealError("serverSecret");
  }
  if (backupKey === undefined && passkey === undefined) {
    throw new SealError("backupKey");
  }
  if (passkey !== undefined && !passkeyFactorIsValid(passkey)) {
    throw new SealError("passkey");
  }

  // Format 3 only when asked for explicitly. The wax must be one of the six
  // colours; it is checked here because the header is built, not parsed.
  const format3 = input.format3;
  if (format3 !== undefined && !(WAX_COLOURS as readonly string[]).includes(format3.wax)) {
    throw new SealError("envelope");
  }

  // Validate the payload against the schema for its format_version. With
  // `format3` the payload becomes version 3 with the sealed name; the v3 schema
  // checks the name. A bad payload, or an unknown version, is an invalid
  // envelope input; surface it before any derivation too.
  const candidate =
    format3 !== undefined
      ? { ...(input.payload as object), format_version: 3, name: format3.name }
      : input.payload;
  const parsed = parsePayload(candidate);
  if (!parsed.ok) {
    throw new SealError("envelope");
  }
  // A version 3 payload is sealed only through `format3`, and `format3` only
  // ever seals version 3.
  if ((parsed.value.format_version === 3) !== (format3 !== undefined)) {
    throw new SealError("envelope");
  }
  const payload: PayloadV1 | PayloadV2 | PayloadV3 = parsed.value;

  // `written_as_of`, if present, must not be later than the UTC calendar date
  // of `sealedAt`. Both are `YYYY-MM-DD` (sealedAt sliced), so a plain string
  // comparison is date order (R1.4). Enforced here because the server cannot
  // read the payload.
  if (
    payload.written_as_of !== undefined &&
    payload.written_as_of > sealedAt.slice(0, 10)
  ) {
    throw new SealError("written_as_of");
  }

  // Step 2: DEK = 32 random bytes.
  const dek = new Uint8Array(DEK_BYTES);
  globalThis.crypto.getRandomValues(dek);

  try {
    // Step 3: wrap the DEK once per factor present, backup first (sorted).
    const wrappedDeks: WrapEntry[] = [];
    if (backupKey !== undefined) {
      const kekBackup = await deriveBackupKek(backupKey, serverSecret, letterId);
      wrappedDeks.push(await wrapDek(kekBackup, dek, letterId, "backup"));
    }
    if (passkey !== undefined) {
      const kekPasskey = await derivePasskeyKek(
        passkey.prfOutput,
        serverSecret,
        letterId,
      );
      const passkeyWrap = await wrapDek(kekPasskey, dek, letterId, "passkey");
      await unwrapCheck(kekPasskey, passkeyWrap, dek, letterId);
      wrappedDeks.push(passkeyWrap);
    }

    // Step 4: build the header WITHOUT the ciphertext. Passkey fields appear
    // only when a passkey wrap exists (matches headerV1Schema).
    const payloadNonce = randomNonce();
    const headerFields = {
      letterId: encodeBase64url(letterId),
      sealedAt,
      opensAt,
      payloadNonce: encodeBase64url(payloadNonce),
      wrappedDeks: wrappedDeks.map((w) => ({
        factor: w.factor,
        nonce: encodeBase64url(w.nonce),
        wrappedKey: encodeBase64url(w.wrappedKey),
      })),
      ...(passkey !== undefined
        ? {
            rpId: passkey.rpId,
            credentialId: encodeBase64url(passkey.credentialId),
            prfSalt: encodeBase64url(passkey.prfSalt),
          }
        : {}),
    };
    // The header version follows the payload version. Headers 1 and 2 have the
    // same fields; header 3 adds `wax`.
    const headerWithoutCiphertext_: HeaderWithoutCiphertext =
      format3 !== undefined
        ? { ...headerFields, formatVersion: 3, wax: format3.wax }
        : payload.format_version === 2
          ? { ...headerFields, formatVersion: 2 }
          : { ...headerFields, formatVersion: 1 };

    // Step 5: encrypt the canonical payload with the DEK. AAD is the canonical
    // header without the ciphertext, so every header field (wraps included) is
    // authenticated by the payload's GCM tag (R3.4).
    const dekKey = await globalThis.crypto.subtle.importKey(
      "raw",
      toArrayBufferView(dek),
      { name: "AES-GCM" },
      false,
      ["encrypt"],
    );
    const payloadBytes = utf8.encode(canonicalize(payload));
    const headerAad = utf8.encode(canonicalize(headerWithoutCiphertext_));
    const ciphertextBuf = await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv: payloadNonce, additionalData: headerAad },
      dekKey,
      payloadBytes,
    );
    const payloadCiphertext = encodeBase64url(new Uint8Array(ciphertextBuf));

    // Step 6: assemble the full envelope, compute its hash, return.
    const envelope: EnvelopeV1 | EnvelopeV2 | EnvelopeV3 = {
      ...headerWithoutCiphertext_,
      payloadCiphertext,
    };
    const hash = await computeEnvelopeHash(envelope);

    return { envelope, envelopeHash: hash };
  } finally {
    // Best-effort zero of the DEK bytes once wrapping and encryption are done.
    zero(dek);
  }
}
