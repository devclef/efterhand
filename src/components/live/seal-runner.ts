// The sealing flow without React (spec 06-lock-and-unlock, R15.1, design.md
// "Seal_Page" and "Sealing sequence"). No React, no storage, no console.
//
// Two presses start two passkey prompts. Each press is its own function, and
// each calls the crypto module as the first async operation of its click
// (pressCreate and pressConfirm have no await of their own). sealWithPasskey
// runs only after both prompts have passed: prepare, times, payload, seal,
// post, then the secrets are zeroed.
//
// The crypto barrel is never imported here; the browser module arrives through
// SealDeps, typed by crypto-module.ts.

import { decodeBase64url, type PayloadV2 } from "@/lib/seal-format";
import type { LoadedFigures } from "@/lib/figures";
import type { CryptoModule } from "./crypto-module";
import type { SealApi } from "./api";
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

/** What the Create_Press keeps: the passkey's ID, salt and create-time PRF. */
export interface Created {
  credentialId: Uint8Array;
  prfSalt: Uint8Array;
  createdPrf: Uint8Array | null;
}

/** What the Confirm_Press keeps: the PRF output for the seal, zeroed after use. */
export interface Confirmed {
  credentialId: Uint8Array;
  prfSalt: Uint8Array;
  prfOutput: Uint8Array;
}

/** The letter the writer wrote and the figures picked. Held in memory only. */
export interface SealDraft {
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
  /**
   * Real_Letter mode only (`/seal`). The chosen opening date and zone. When it
   * is set, opensAt is 00:00 of that date, not the 30-second demo lock, and the
   * date is checked before any request. Demo mode leaves it unset.
   */
  real?: RealOpening;
}

export type SealedEvent = Extract<SealEvent, { type: "SEALED" }>;
export type FailureEvent = Extract<SealEvent, { type: "CANCELLED" | "CANNOT_LOCK" | "FAILED" }>;

export type CreateStep = { ok: true; created: Created } | { ok: false; event: FailureEvent };
export type ConfirmStep = { ok: true; confirmed: Confirmed } | { ok: false; event: FailureEvent };
export type SealOutcome = { ok: true; event: SealedEvent } | { ok: false; event: FailureEvent };

type CreateResult = Awaited<ReturnType<CryptoModule["createPasskey"]>>;
type ConfirmResult = Awaited<ReturnType<CryptoModule["confirmPasskey"]>>;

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
      },
    };
  }
  if (result.reason === "cancelled") return { ok: false, event: { type: "CANCELLED" } };
  // Nothing was created, so the passkey flag is false.
  return { ok: false, event: { type: "CANNOT_LOCK", passkeyCreated: false } };
}

function mapConfirm(result: ConfirmResult): ConfirmStep {
  if (result.ok) {
    return {
      ok: true,
      confirmed: {
        credentialId: result.credentialId,
        prfSalt: result.prfSalt,
        prfOutput: result.prfOutput,
      },
    };
  }
  if (result.reason === "cancelled") return { ok: false, event: { type: "CANCELLED" } };
  // The create prompt already succeeded, so a passkey exists on the device.
  return { ok: false, event: { type: "CANNOT_LOCK", passkeyCreated: true } };
}

/**
 * The Create_Press. Calls `createPasskey` synchronously, so the passkey prompt
 * is the first async operation of the click (R15.1 step 1). In real mode the
 * passkey is named for the opening date (`userName`); demo mode passes none.
 */
export function pressCreate(deps: SealDeps, userName?: string): Promise<CreateStep> {
  const input = userName === undefined ? { rpId: deps.rpId } : { rpId: deps.rpId, userName };
  return deps.crypto.createPasskey(deps.port, input).then(mapCreate);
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
    })
    .then(mapConfirm);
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
 * R15.1 steps 3 to 8, in order, stopping at the first failure. Steps 1 and 2
 * (the two passkey prompts) have already passed when this runs for a passkey.
 * The backup flow has no prompts, so it starts at step 3 directly.
 */
async function runSeal(
  deps: SealDeps,
  draft: SealDraft,
  lock: Lock,
  onPrepared: (() => void) | undefined,
): Promise<SealOutcome> {
  const passkeyCreated = lock.kind === "passkey";
  let serverSecret: Uint8Array | null = null;

  try {
    // Real_Letter: the picked date is checked before the first request, so a
    // date that became too early is refused with nothing sent. The `finally`
    // below still zeroes the PRF output.
    let realOpensAt: string | undefined;
    if (draft.real !== undefined) {
      const check = checkRealOpening(draft.real, deps.now());
      if (!check.ok) return { ok: false, event: failure(check.kind, passkeyCreated) };
      realOpensAt = check.opensAt;
    }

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

    // Step 4: sealedAt and opensAt from the server clock and the offset.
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

    // Step 6: seal. The wrap check (R8.5) runs inside sealLetter.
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
        letterId,
        serverSecret,
        ...factor,
        sealedAt: times.sealedAt,
        opensAt: realOpensAt ?? times.opensAt,
      });
    } catch (error) {
      if (error instanceof deps.crypto.SealError && error.error.kind === "wrap_failed") {
        return { ok: false, event: { type: "CANNOT_LOCK", passkeyCreated } };
      }
      return { ok: false, event: failure("server", passkeyCreated) };
    }

    // Step 7: post the envelope.
    const posted = await deps.api.seal({
      letterId: prepared.letterId,
      envelope: sealed.envelope,
      envelopeHash: sealed.envelopeHash,
    });
    if (!posted.ok) {
      // Real_Letter: 422 (opens_at_too_early) and 400 (any refused request)
      // both let the visitor pick another date with the letter kept.
      const kind: SealFailureKind =
        draft.real !== undefined && posted.kind === "clock"
          ? "too_early"
          : draft.real !== undefined && posted.kind === "invalid"
            ? "invalid_date"
            : posted.kind === "busy"
              ? "busy"
              : posted.kind === "clock"
                ? "clock"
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
      },
    };
  } finally {
    // Step 8: discard the time-lock secret and, for a passkey, the PRF output.
    // The crypto module zeroes its own copy; these are the caller's copies.
    // The backup key is not zeroed: the Backup_Fallback card still shows it.
    serverSecret?.fill(0);
    if (lock.kind === "passkey") lock.confirmed.prfOutput.fill(0);
  }
}

/**
 * Seals with the passkey wrap, and with a backup wrap when `backupKey` is
 * given. Both passkey prompts have already passed.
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
