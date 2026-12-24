// The Passkey_Module: creates a passkey and runs the PRF check (crypto.md,
// design.md "Authenticator_Port and Passkey_Module", requirements R7).
//
// Each function takes an Authenticator_Port, so tests pass the fake. The port
// call is the first asynchronous operation of each function: everything before
// it is synchronous, so a click handler that calls a function without `await`
// starts the WebAuthn prompt in the same tick (the first-async-step rule).
//
// No function throws for an expected failure, logs, stores, or returns the PRF
// output on failure. Nothing here learns support from the user agent; the
// result of the PRF check decides.
//
// The shelf (design.md "The Efterhand passkey and the shelf"): sealing asks
// for SHELF_SALT as the second PRF salt in the same prompt. A missing second
// output is a normal result (`shelfPrf: null`), never a failure: the letter is
// sealed without a shelf entry. The shelf output never derives a letter's key.

import { BRAND } from "../brand";
import { PortError } from "./authenticator-port";
import { sameBytes } from "./bytes";
import { SHELF_SALT, deriveShelfNameKey, deriveShelfToken } from "./shelf";
import type {
  AuthenticatorPort,
  PortCreateOptions,
  PortGetOptions,
  PortResult,
} from "./authenticator-port";

// --- Constants (design.md "Constants") ---------------------------------------

export const PASSKEY_RP_NAME = BRAND.passkey.rpName;
export const PASSKEY_TIMEOUT_MS = 120_000;
export const PASSKEY_PUBKEY_ALGS: readonly number[] = [-7, -257];
export const PRF_SALT_BYTES = 32;
export const PRF_OUTPUT_BYTES = 32;
export const CHALLENGE_BYTES = 32;
export const USER_ID_BYTES = 16;
export const CREDENTIAL_ID_MAX_BYTES = 1023;

// --- Result types (design.md) ------------------------------------------------

export type CreatePasskeyResult =
  | {
      ok: true;
      credentialId: Uint8Array;
      prfSalt: Uint8Array;
      createdPrf: Uint8Array | null;
      /** The shelf PRF output `create` carried, or null. */
      createdShelfPrf: Uint8Array | null;
    }
  | { ok: false; reason: "unsupported" | "cancelled" | "failed" };

export type ConfirmPasskeyResult =
  | {
      ok: true;
      credentialId: Uint8Array;
      prfSalt: Uint8Array;
      prfOutput: Uint8Array;
      /** The 32-byte shelf PRF output, or null when the passkey gave none. */
      shelfPrf: Uint8Array | null;
    }
  | { ok: false; reason: "cancelled" | "no_prf" | "prf_mismatch" | "failed" };

/** The returning writer: one prompt, any Efterhand passkey for the RP ID. */
export type SealingPasskeyResult =
  | {
      ok: true;
      credentialId: Uint8Array;
      prfSalt: Uint8Array;
      prfOutput: Uint8Array;
      /** The 32-byte shelf PRF output, or null when the passkey gave none. */
      shelfPrf: Uint8Array | null;
    }
  | { ok: false; reason: "unsupported" | "cancelled" | "no_prf" | "failed" };

/** Your letters: the shelf token and name key from one prompt. */
export type OpenShelfResult =
  | { ok: true; shelfToken: Uint8Array; shelfNameKey: CryptoKey }
  | { ok: false; reason: "unsupported" | "cancelled" | "no_prf" | "failed" };

export type AssertPasskeyResult =
  | { ok: true; prfOutput: Uint8Array }
  | {
      ok: false;
      reason: "unsupported" | "cancelled" | "no_prf" | "wrong_domain" | "failed";
    };

// --- Helpers -----------------------------------------------------------------

/** Fresh random bytes from WebCrypto. Synchronous. */
function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function pubKeyCredParams(): PortCreateOptions["pubKeyCredParams"] {
  return PASSKEY_PUBKEY_ALGS.map((alg) => ({
    type: "public-key" as const,
    alg,
  }));
}

/** The port's own cancel kind maps to `cancelled`; anything else is `failed`. */
function portErrorReason(error: unknown): "cancelled" | "failed" {
  return error instanceof PortError && error.kind === "cancelled"
    ? "cancelled"
    : "failed";
}

/**
 * Options for a `get` call with a fresh challenge. With no `credentialId` the
 * request has no `allowCredentials`, so the browser offers any passkey for
 * the RP ID. `secondSalt` is sent as `prf.eval.second` only when given.
 */
function getOptions(
  rpId: string,
  credentialId: Uint8Array | null,
  prfSalt: Uint8Array,
  secondSalt?: Uint8Array,
): PortGetOptions {
  return {
    rpId,
    challenge: randomBytes(CHALLENGE_BYTES),
    ...(credentialId !== null ? { allowCredentialIds: [credentialId] } : {}),
    userVerification: "required",
    prfSalt,
    ...(secondSalt !== undefined ? { secondSalt } : {}),
    timeoutMs: PASSKEY_TIMEOUT_MS,
  };
}

/** A fresh copy of the shelf salt, so a port can never change the constant. */
function shelfSalt(): Uint8Array {
  return SHELF_SALT.slice();
}

/** A copy of a 32-byte PRF output, or null for anything else. */
function prf32(value: Uint8Array | null): Uint8Array | null {
  return value !== null && value.length === PRF_OUTPUT_BYTES ? value.slice() : null;
}

function validCredentialId(id: Uint8Array): boolean {
  return id.length >= 1 && id.length <= CREDENTIAL_ID_MAX_BYTES;
}

// --- Create (Create_Press, PRF_Check step 1) ----------------------------------

/**
 * Create the passkey. Returns the credential ID, the PRF salt and whatever PRF
 * result `create` carried, for `confirmPasskey` to check.
 *
 * `userName` names the passkey in the passkey manager. It is used as both the
 * user name and the display name. There is no generic fallback. A new
 * Efterhand passkey, reused for many letters, is named with
 * `BRAND.passkey.lettersUserName("24 Dec 2026")` (the day it is made). Older
 * pages still pass the one-letter `BRAND.passkey.userName(openingDate)`.
 *
 * The same prompt asks for SHELF_SALT as the second salt. `createdShelfPrf` is
 * whatever `create` carried for it, for `confirmPasskey` to check.
 */
export async function createPasskey(
  port: AuthenticatorPort,
  input: { rpId: string; userName: string },
): Promise<CreatePasskeyResult> {
  if (!port.isAvailable()) {
    return { ok: false, reason: "unsupported" };
  }
  const prfSalt = randomBytes(PRF_SALT_BYTES);
  const options: PortCreateOptions = {
    rpId: input.rpId,
    rpName: PASSKEY_RP_NAME,
    userId: randomBytes(USER_ID_BYTES),
    userName: input.userName,
    userDisplayName: input.userName,
    challenge: randomBytes(CHALLENGE_BYTES),
    pubKeyCredParams: pubKeyCredParams(),
    residentKey: "required",
    userVerification: "required",
    attestation: "none",
    prfSalt,
    secondSalt: shelfSalt(),
    timeoutMs: PASSKEY_TIMEOUT_MS,
  };

  let result: PortResult;
  try {
    result = await port.create(options);
  } catch (error) {
    return { ok: false, reason: portErrorReason(error) };
  }

  if (!validCredentialId(result.credentialId)) {
    result.prfResult?.fill(0);
    result.secondPrfOutput?.fill(0);
    return { ok: false, reason: "failed" };
  }
  return {
    ok: true,
    credentialId: result.credentialId,
    prfSalt,
    createdPrf: result.prfResult,
    createdShelfPrf: result.secondPrfOutput,
  };
}

// --- Confirm (Confirm_Press, PRF_Check steps 2 to 4) --------------------------

/**
 * Run `get` on the new credential and check the PRF result. The checks run in
 * this order and stop at the first failure: a 32-byte PRF result (`no_prf`),
 * the same credential (`failed`), and the created PRF equal when present
 * (`prf_mismatch`).
 *
 * The same prompt asks for SHELF_SALT as the second salt. `shelfPrf` is the
 * 32-byte output, or null when it is missing or has another length. When
 * `create` also gave a shelf output and the two differ, `shelfPrf` is null:
 * the letter is still sealed, without a shelf entry. Neither case fails.
 */
export async function confirmPasskey(
  port: AuthenticatorPort,
  input: {
    rpId: string;
    credentialId: Uint8Array;
    prfSalt: Uint8Array;
    createdPrf: Uint8Array | null;
    /** The shelf output `create` carried, when it carried one. */
    createdShelfPrf?: Uint8Array | null;
  },
): Promise<ConfirmPasskeyResult> {
  let result: PortResult;
  try {
    result = await port.get(
      getOptions(input.rpId, input.credentialId, input.prfSalt, shelfSalt()),
    );
  } catch (error) {
    return { ok: false, reason: portErrorReason(error) };
  }

  const prf = result.prfResult;
  const rawShelf = result.secondPrfOutput;
  const fail = (
    reason: "no_prf" | "prf_mismatch" | "failed",
  ): ConfirmPasskeyResult => {
    prf?.fill(0);
    rawShelf?.fill(0);
    return { ok: false, reason };
  };
  if (prf === null || prf.length !== PRF_OUTPUT_BYTES) {
    return fail("no_prf");
  }
  if (!sameBytes(result.credentialId, input.credentialId)) {
    return fail("failed");
  }
  if (input.createdPrf !== null && !sameBytes(input.createdPrf, prf)) {
    return fail("prf_mismatch");
  }
  let shelfPrf = prf32(rawShelf);
  const createdShelf = input.createdShelfPrf ?? null;
  if (shelfPrf !== null && createdShelf !== null && !sameBytes(createdShelf, shelfPrf)) {
    shelfPrf.fill(0);
    shelfPrf = null;
  }
  rawShelf?.fill(0);
  return {
    ok: true,
    credentialId: input.credentialId,
    prfSalt: input.prfSalt,
    prfOutput: prf.slice(),
    shelfPrf,
  };
}

// --- Assert (opening a letter with its passkey) -------------------------------

/**
 * Get the PRF output for an existing credential. A page on a different host
 * than the letter's `rpId` gets `wrong_domain` and the port is never called.
 */
export async function assertPasskey(
  port: AuthenticatorPort,
  input: {
    rpId: string;
    credentialId: Uint8Array;
    prfSalt: Uint8Array;
    pageHostname?: string;
  },
): Promise<AssertPasskeyResult> {
  const hostname =
    input.pageHostname ??
    (globalThis as { location?: { hostname?: string } }).location?.hostname;
  if (hostname !== input.rpId) {
    return { ok: false, reason: "wrong_domain" };
  }
  if (!port.isAvailable()) {
    return { ok: false, reason: "unsupported" };
  }

  let result: PortResult;
  try {
    result = await port.get(
      getOptions(input.rpId, input.credentialId, input.prfSalt),
    );
  } catch (error) {
    return { ok: false, reason: portErrorReason(error) };
  }

  const prf = result.prfResult;
  if (prf === null || prf.length !== PRF_OUTPUT_BYTES) {
    return { ok: false, reason: "no_prf" };
  }
  return { ok: true, prfOutput: prf.slice() };
}

// --- The returning writer (sealing with an existing Efterhand passkey) --------

/**
 * Seal with a passkey the writer already has: one `get` with no
 * `allowCredentials`, so the browser offers any passkey for the RP ID. The
 * first salt is a fresh random `prfSalt` for this letter, the second is
 * SHELF_SALT. The checks are a 32-byte letter output (`no_prf`) and a valid
 * credential ID (`failed`); the caller then wraps, unwraps and compares.
 * `shelfPrf` is null when the passkey gave no 32-byte second output, which is
 * not a failure. An old one-letter passkey works here too.
 */
export async function getSealingPasskey(
  port: AuthenticatorPort,
  input: { rpId: string },
): Promise<SealingPasskeyResult> {
  if (!port.isAvailable()) {
    return { ok: false, reason: "unsupported" };
  }
  const prfSalt = randomBytes(PRF_SALT_BYTES);

  let result: PortResult;
  try {
    result = await port.get(getOptions(input.rpId, null, prfSalt, shelfSalt()));
  } catch (error) {
    return { ok: false, reason: portErrorReason(error) };
  }

  const prf = result.prfResult;
  const rawShelf = result.secondPrfOutput;
  if (prf === null || prf.length !== PRF_OUTPUT_BYTES) {
    prf?.fill(0);
    rawShelf?.fill(0);
    return { ok: false, reason: "no_prf" };
  }
  if (!validCredentialId(result.credentialId)) {
    prf.fill(0);
    rawShelf?.fill(0);
    return { ok: false, reason: "failed" };
  }
  const prfOutput = prf.slice();
  const shelfPrf = prf32(rawShelf);
  prf.fill(0);
  rawShelf?.fill(0);
  return {
    ok: true,
    credentialId: result.credentialId.slice(),
    prfSalt,
    prfOutput,
    shelfPrf,
  };
}

// --- Your letters (the shelf) -------------------------------------------------

/**
 * Find the shelf: one `get` with no `allowCredentials` and SHELF_SALT as the
 * first salt. Derives the shelf token and the name key with shelf.ts, then
 * zeroes the raw shelf PRF bytes. The shelf output never opens a letter.
 */
export async function openShelf(
  port: AuthenticatorPort,
  input: { rpId: string },
): Promise<OpenShelfResult> {
  if (!port.isAvailable()) {
    return { ok: false, reason: "unsupported" };
  }

  let result: PortResult;
  try {
    result = await port.get(getOptions(input.rpId, null, shelfSalt()));
  } catch (error) {
    return { ok: false, reason: portErrorReason(error) };
  }

  const raw = result.prfResult;
  result.secondPrfOutput?.fill(0);
  if (raw === null || raw.length !== PRF_OUTPUT_BYTES) {
    raw?.fill(0);
    return { ok: false, reason: "no_prf" };
  }
  try {
    const shelfToken = await deriveShelfToken(raw);
    const shelfNameKey = await deriveShelfNameKey(raw);
    return { ok: true, shelfToken, shelfNameKey };
  } catch {
    return { ok: false, reason: "failed" };
  } finally {
    raw.fill(0);
  }
}
