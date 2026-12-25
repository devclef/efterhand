// The sealing flow without React (spec 06-lock-and-unlock, R15.1, design.md
// "Seal_Page" and "Sealing sequence"). No React, no storage, no console.
//
// A new passkey takes two presses and two prompts (pressCreate, pressConfirm).
// A passkey the writer already has takes one of each (pressExisting). Each press
// is its own function, and each calls the crypto module as the first async
// operation of its click (none has an await of its own). sealWithPasskey runs
// only after the prompts have passed: prepare, times, payload, seal, shelf
// entry, post, then the secrets are zeroed.
//
// Every letter is sealed in format 3 (spec 22). A passkey that gave a shelf
// output also gets the letter an entry on Your letters. One that did not still
// seals the letter: a missing entry is never a failure and never a new prompt.
//
// When the answer to the post is lost, the letter may be stored all the same.
// The runner then reads the letter's status once, before it reports a failure.
//
// The crypto barrel is never imported here; the browser module arrives through
// SealDeps, typed by crypto-module.ts.

import { letterNameToSeal } from "@/components/write/letter-name";
import {
  decodeBase64url,
  encodeBase64url,
  type PayloadV2,
  type WaxColour,
} from "@/lib/seal-format";
import type { LoadedFigures } from "@/lib/figures";
import type { CryptoModule } from "./crypto-module";
import type { SealApi, SealBody, SealPostResult, ShelfEntry } from "./api";
import { computeSealTimes } from "./clock";
import { buildLivePayload } from "./build-payload";
import { answersForSeal, questionsForSeal } from "./author-questions";
import { checkRealOpening, type RealOpening } from "./real-opening";
import type { SealEvent, SealFailureKind } from "./seal-machine";
import type { SelfReportedRow } from "./write-draft";

/** The browser port type, taken from the crypto module's own signature. */
export type AuthenticatorPort = Parameters<CryptoModule["createPasskey"]>[0];

export interface SealDeps {
  crypto: CryptoModule;
  port: AuthenticatorPort;
  api: SealApi;
  rpId: string;
  /** Browser clock in milliseconds. Only the offset from the server clock uses it. */
  now: () => number;
}

/** What the Create_Press keeps: the passkey's ID, salt and create-time PRF outputs. */
export interface Created {
  credentialId: Uint8Array;
  prfSalt: Uint8Array;
  createdPrf: Uint8Array | null;
  createdShelfPrf: Uint8Array | null;
}

/** What the last prompt of either path gives: the PRF outputs for the seal, zeroed after use. */
export interface Confirmed {
  credentialId: Uint8Array;
  prfSalt: Uint8Array;
  prfOutput: Uint8Array;
  /** The shelf output, or null when the passkey gave none. */
  shelfPrf: Uint8Array | null;
  /** True when this flow made the passkey, false when the writer already had it. */
  passkeyCreated: boolean;
}

/** Zeroes the PRF outputs of a passkey step. Safe to call more than once. */
export function wipePrf(step: Created | Confirmed | null): void {
  if (step === null) return;
  if ("createdPrf" in step) {
    step.createdPrf?.fill(0);
    step.createdShelfPrf?.fill(0);
  } else {
    step.prfOutput.fill(0);
    step.shelfPrf?.fill(0);
  }
}

/**
 * The letter the writer wrote, the figures picked, and the opening date and zone
 * (RealOpening). `opensAt` is 00:00 of that date. The date is checked before any
 * request, so an unset date (null) seals nothing. Held in memory only.
 */
export interface SealDraft extends RealOpening {
  /** The letter's name as typed. `letterNameToSeal` gives the one that is sealed. */
  name: string;
  /** The colour of the wax, sealed in the header. */
  wax: WaxColour;
  text: string;
  metricIds: readonly string[];
  figures: LoadedFigures;
  /**
   * The Author_Question rows as typed (spec 10, C2). Sealed only after
   * `questionsForSeal`: empty rows are dropped and the rest trimmed. Omitted
   * means no author questions.
   */
  questions?: readonly string[];
  /**
   * The sealed answer for each Author_Question row, index-aligned with
   * `questions` (spec 15, R2.1). Sealed only for the rows that are kept
   * (`answersForSeal`). Omitted means none.
   */
  answers?: readonly string[];
  /**
   * The visitor's own numbers as typed (spec 08 later-tasks, R26). Sealed as
   * self-reported figures after the official ones. Omitted means none.
   */
  selfReported?: readonly SelfReportedRow[];
  /**
   * Whether the visitor asked for a backup key card (R21.1). Read at the
   * Confirm_Press; the key itself is generated there, not here.
   */
  backupCard?: boolean;
}

export type SealedEvent = Extract<SealEvent, { type: "SEALED" }>;
export type FailureEvent = Extract<SealEvent, { type: "CANCELLED" | "CANNOT_LOCK" | "FAILED" }>;

export type CreateStep = { ok: true; created: Created } | { ok: false; event: FailureEvent };
export type ConfirmStep = { ok: true; confirmed: Confirmed } | { ok: false; event: FailureEvent };
export type SealOutcome = { ok: true; event: SealedEvent } | { ok: false; event: FailureEvent };

type CreateResult = Awaited<ReturnType<CryptoModule["createPasskey"]>>;
type ConfirmResult = Awaited<ReturnType<CryptoModule["confirmPasskey"]>>;
type ExistingResult = Awaited<ReturnType<CryptoModule["getSealingPasskey"]>>;

function failure(kind: SealFailureKind, passkeyCreated: boolean, metricId?: string): FailureEvent {
  return {
    type: "FAILED",
    kind,
    passkeyCreated,
    ...(metricId !== undefined ? { metricId } : {}),
  };
}

function mapCreate(result: CreateResult): CreateStep {
  if (result.ok) {
    return {
      ok: true,
      created: {
        credentialId: result.credentialId,
        prfSalt: result.prfSalt,
        createdPrf: result.createdPrf,
        createdShelfPrf: result.createdShelfPrf,
      },
    };
  }
  if (result.reason === "cancelled") return { ok: false, event: { type: "CANCELLED" } };
  // Nothing was created, so the passkey flag is false.
  return { ok: false, event: { type: "CANNOT_LOCK", passkeyCreated: false } };
}

/**
 * Maps the last prompt of either path. `passkeyCreated` is whether this flow
 * made the passkey, and the seal's own failures report it too.
 */
function mapConfirm(
  result: ConfirmResult | ExistingResult,
  passkeyCreated: boolean,
): ConfirmStep {
  if (result.ok) {
    return {
      ok: true,
      confirmed: {
        credentialId: result.credentialId,
        prfSalt: result.prfSalt,
        prfOutput: result.prfOutput,
        shelfPrf: result.shelfPrf,
        passkeyCreated,
      },
    };
  }
  if (result.reason === "cancelled") return { ok: false, event: { type: "CANCELLED" } };
  return { ok: false, event: { type: "CANNOT_LOCK", passkeyCreated } };
}

/**
 * The Create_Press. Calls `createPasskey` synchronously, so the passkey prompt
 * is the first async operation of the click (R15.1 step 1). The passkey is named
 * for the day it is made (`userName`, from checkRealOpening).
 */
export function pressCreate(deps: SealDeps, userName: string): Promise<CreateStep> {
  return deps.crypto.createPasskey(deps.port, { rpId: deps.rpId, userName }).then(mapCreate);
}

/**
 * The Confirm_Press. Calls `confirmPasskey` synchronously, so the second prompt
 * is the first async operation of the click (R15.1 step 2).
 */
export function pressConfirm(deps: SealDeps, created: Created): Promise<ConfirmStep> {
  return deps.crypto
    .confirmPasskey(deps.port, {
      rpId: deps.rpId,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      createdPrf: created.createdPrf,
      createdShelfPrf: created.createdShelfPrf,
    })
    // The create prompt already succeeded, so a passkey exists on the device.
    .then((result) => mapConfirm(result, true));
}

/**
 * The one press for a passkey the writer already has. Calls `getSealingPasskey`
 * synchronously, so the only prompt is the first async operation of the click.
 * It makes no passkey, so every failure from here on reports none was created.
 */
export function pressExisting(deps: SealDeps): Promise<ConfirmStep> {
  return deps.crypto
    .getSealingPasskey(deps.port, { rpId: deps.rpId })
    .then((result) => mapConfirm(result, false));
}

/** The backup key type the crypto module's `sealLetter` accepts (16 bytes, branded). */
export type BackupKey = NonNullable<Parameters<CryptoModule["sealLetter"]>[0]["backupKey"]>;

export interface SealRunInput {
  draft: SealDraft;
  confirmed: Confirmed;
  /**
   * The optional backup key. When present the header carries both wraps
   * (R21.1). Read here, never zeroed, so the backup key card can show it.
   */
  backupKey?: BackupKey;
  /**
   * Called once the Prepare_Route has answered, so the reducer can move from
   * `preparing` to `sealing`.
   */
  onPrepared?: () => void;
}

export interface BackupSealRunInput {
  draft: SealDraft;
  /** The backup key shown to the writer. It is read here, never zeroed, so the card can show it. */
  backupKey: BackupKey;
  onPrepared?: () => void;
}

/** Which factor locks the letter. The passkey carries its PRF output; the backup key is the caller's. */
type Lock =
  | { kind: "passkey"; confirmed: Confirmed; backupKey?: BackupKey }
  | { kind: "backup"; backupKey: BackupKey };

function decodeOrNull(value: string): Uint8Array | null {
  try {
    return decodeBase64url(value);
  } catch {
    return null;
  }
}

/**
 * The letter's entry on Your letters, or null when it cannot be built. It shows
 * no prompt and never throws: the letter is sealed either way.
 *
 * The crypto barrel does not export the two functions that derive the shelf
 * token and the name key, but its `openShelf` runs both on whatever its port
 * returns. So it gets a port that only hands back the output the last prompt
 * already gave. `openShelf` zeroes what it is given, hence the copy.
 */
async function buildShelfEntry(
  deps: SealDeps,
  shelfPrf: Uint8Array,
  letterId: string,
  name: string,
): Promise<ShelfEntry | null> {
  const memoryPort: AuthenticatorPort = {
    isAvailable: () => true,
    create: () => Promise.reject(new Error("not used")),
    get: async () => ({
      credentialId: new Uint8Array(),
      prfResult: shelfPrf.slice(),
      secondPrfOutput: null,
    }),
  };
  let token: Uint8Array | null = null;
  try {
    const shelf = await deps.crypto.openShelf(memoryPort, { rpId: deps.rpId });
    if (!shelf.ok) return null;
    token = shelf.shelfToken;
    const sealedName = await deps.crypto.encryptShelfName(shelf.shelfNameKey, letterId, name);
    return {
      token: encodeBase64url(token),
      nameNonce: encodeBase64url(sealedName.nonce),
      nameCiphertext: encodeBase64url(sealedName.ciphertext),
    };
  } catch {
    return null;
  } finally {
    token?.fill(0);
  }
}

/**
 * Posts the letter once. If the answer is lost on the network, asks for the
 * letter's status once (spec 22, "When the answer is lost"). A sealed letter with
 * the hash this browser computed is the one just sent, so it counts as stored.
 * Anything else stays the `network` failure.
 */
async function postLetter(
  api: SealApi,
  body: SealBody,
  sealedAt: string,
): Promise<SealPostResult> {
  const posted = await api.seal(body);
  if (posted.ok || posted.kind !== "network") return posted;

  const found = await api.status(body.letterId);
  if (!found.ok || found.envelopeHash !== body.envelopeHash) return posted;
  return {
    ok: true,
    letterId: body.letterId,
    sealedAt,
    opensAt: found.opensAt,
    envelopeHash: body.envelopeHash,
  };
}

/**
 * R15.1 steps 3 to 8, in order, stopping at the first failure. Steps 1 and 2
 * (the passkey prompts) have already passed when this runs for a passkey.
 * The backup flow has no prompts, so it starts at step 3 directly.
 */
async function runSeal(
  deps: SealDeps,
  draft: SealDraft,
  lock: Lock,
  onPrepared: (() => void) | undefined,
): Promise<SealOutcome> {
  const passkeyCreated = lock.kind === "passkey" && lock.confirmed.passkeyCreated;
  let serverSecret: Uint8Array | null = null;

  try {
    // The picked date is checked before the first request, so a missing date or
    // one that became too early is refused with nothing sent. The `finally`
    // below still zeroes the PRF outputs.
    const opening = checkRealOpening(draft, deps.now());
    if (!opening.ok) return { ok: false, event: failure(opening.kind, passkeyCreated) };

    // Step 3: the first request of the flow. Nothing is sent before this.
    const prepared = await deps.api.prepare();
    const arrivedMs = deps.now();
    if (!prepared.ok) {
      const kind: SealFailureKind = prepared.kind === "busy" ? "busy" : prepared.kind === "network" ? "network" : "server";
      return { ok: false, event: failure(kind, passkeyCreated) };
    }
    onPrepared?.();

    const letterId = decodeOrNull(prepared.letterId);
    serverSecret = decodeOrNull(prepared.serverSecret);
    if (letterId === null || serverSecret === null) {
      return { ok: false, event: failure("server", passkeyCreated) };
    }

    // Step 4: sealedAt from the server clock and the offset.
    const times = computeSealTimes({
      serverNow: prepared.serverNow,
      arrivedMs,
      nowMs: deps.now(),
    });

    // Step 5: the payload. A missing "then" figure stops the seal (R13.5).
    const built = buildLivePayload({
      text: draft.text,
      metricIds: draft.metricIds,
      authorQuestions: questionsForSeal(draft.questions ?? []),
      authorAnswers: answersForSeal(draft.questions ?? [], draft.answers ?? []),
      sealedDate: times.sealedAt.slice(0, 10),
      figures: draft.figures,
      selfReported: draft.selfReported ?? [],
      sealedAt: times.sealedAt,
    });
    if (!built.ok) {
      return { ok: false, event: failure("missing_then", passkeyCreated, built.metricId) };
    }
    const payload: PayloadV2 = built.payload;
    // Worked out once, so the letter and its shelf entry have the same name.
    const name = letterNameToSeal(draft.name, new Date(times.sealedAt), draft.timeZone);

    // Step 6: seal. The wrap check (R8.5) runs inside sealLetter, which also
    // turns the format 2 payload into format 3.
    const factor: Pick<Parameters<CryptoModule["sealLetter"]>[0], "passkey" | "backupKey"> =
      lock.kind === "passkey"
        ? {
            passkey: {
              prfOutput: lock.confirmed.prfOutput,
              credentialId: lock.confirmed.credentialId,
              prfSalt: lock.confirmed.prfSalt,
              rpId: deps.rpId,
            },
            ...(lock.backupKey !== undefined ? { backupKey: lock.backupKey } : {}),
          }
        : { backupKey: lock.backupKey };

    let sealed: Awaited<ReturnType<CryptoModule["sealLetter"]>>;
    try {
      sealed = await deps.crypto.sealLetter({
        payload,
        format3: { wax: draft.wax, name },
        letterId,
        serverSecret,
        ...factor,
        sealedAt: times.sealedAt,
        opensAt: opening.opensAt,
      });
    } catch (error) {
      if (error instanceof deps.crypto.SealError && error.error.kind === "wrap_failed") {
        return { ok: false, event: { type: "CANNOT_LOCK", passkeyCreated } };
      }
      return { ok: false, event: failure("server", passkeyCreated) };
    }

    // Only the passkey lock has a shelf output, so a letter sealed with a backup
    // key alone never gets an entry.
    const shelf =
      lock.kind === "passkey" && lock.confirmed.shelfPrf !== null
        ? await buildShelfEntry(deps, lock.confirmed.shelfPrf, encodeBase64url(letterId), name)
        : null;

    // Step 7: post the envelope, with the shelf entry when there is one.
    const posted = await postLetter(
      deps.api,
      {
        letterId: prepared.letterId,
        envelope: sealed.envelope,
        envelopeHash: sealed.envelopeHash,
        ...(shelf !== null ? { shelf } : {}),
      },
      times.sealedAt,
    );
    if (!posted.ok) {
      // 422 (opens_at_too_early) and 400 (any refused request) both let the
      // visitor pick another date with the letter kept.
      const kind: SealFailureKind =
        posted.kind === "clock"
          ? "too_early"
          : posted.kind === "invalid"
            ? "invalid_date"
            : posted.kind === "busy"
              ? "busy"
              : posted.kind === "network"
                ? "network"
                : "server";
      return { ok: false, event: failure(kind, passkeyCreated) };
    }

    return {
      ok: true,
      event: {
        type: "SEALED",
        letterId: posted.letterId,
        sealedAt: posted.sealedAt,
        opensAt: posted.opensAt,
        offsetMs: times.offsetMs,
        factors:
          lock.kind === "backup"
            ? "backup"
            : lock.backupKey !== undefined
              ? "both"
              : "passkey",
        // The server echoes the hash it stored, and check (6) in the Seal_Route
        // proved it equals the hash the browser sent, so the card's Fingerprint
        // is the same value the Reveal verifies (R14.4, Property 16).
        envelopeHash: posted.envelopeHash,
        // The route stores the letter and its entry together, or neither, so
        // this also holds for a letter found by its status.
        onShelf: shelf !== null,
      },
    };
  } finally {
    // Step 8: discard the time-lock secret and, for a passkey, the PRF outputs.
    // The crypto module zeroes its own copy; these are the caller's copies.
    // The backup key is not zeroed: the Backup_Fallback card still shows it.
    serverSecret?.fill(0);
    if (lock.kind === "passkey") wipePrf(lock.confirmed);
  }
}

/**
 * Seals with the passkey wrap, and with a backup wrap when `backupKey` is
 * given. The passkey prompts, two or one, have already passed.
 */
export function sealWithPasskey(deps: SealDeps, input: SealRunInput): Promise<SealOutcome> {
  return runSeal(
    deps,
    input.draft,
    {
      kind: "passkey",
      confirmed: input.confirmed,
      ...(input.backupKey !== undefined ? { backupKey: input.backupKey } : {}),
    },
    input.onPrepared,
  );
}

/**
 * Seals with the Backup_Wrap only: no passkey factor, no rpId, credentialId or
 * prfSalt in the header. The header's factors are "backup" and a failure
 * reports passkeyCreated false, because no passkey was made on this path.
 */
export function sealWithBackupKey(deps: SealDeps, input: BackupSealRunInput): Promise<SealOutcome> {
  return runSeal(deps, input.draft, { kind: "backup", backupKey: input.backupKey }, input.onPrepared);
}
