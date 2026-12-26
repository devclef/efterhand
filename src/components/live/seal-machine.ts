// Pure reducer for the Seal_Page sealing flow (spec 06-lock-and-unlock,
// design.md "Seal_Page state machine"). No React, no I/O.
//
// Form data, secrets (credential, PRF output, Server_Secret, backup key) are
// not held here. Each press event is accepted only in its source state, so a
// second press while a step is in flight changes nothing (R15.10).

export type SealFailureKind =
  | "network"
  | "server"
  | "clock"
  | "busy"
  | "missing_then"
  /** Real_Letter only: the opening date is inside the three-month rule (422 or a recheck). */
  | "too_early"
  /** Real_Letter only: the seal route refused the date or the request (400). */
  | "invalid_date";

/** Where the backup-key fallback started: a failure screen or the Seal_Step. */
export type FallbackOrigin = "cannot_lock" | "cancelled" | "seal_step";

export type SealState =
  | { tag: "write" }
  | { tag: "creating" }
  /** The one prompt of the existing-passkey path is open. */
  | { tag: "using_existing" }
  | { tag: "created" }
  | { tag: "confirming" }
  | { tag: "preparing" }
  | { tag: "sealing" }
  | { tag: "fallback_key"; origin: FallbackOrigin; passkeyCreated: boolean }
  | {
      tag: "sealed";
      letterId: string;
      sealedAt: string;
      opensAt: string;
      offsetMs: number;
      factors: "passkey" | "backup" | "both";
      /** The sealing Fingerprint: 64 lowercase hex characters, shown on the card. */
      envelopeHash: string;
      /** True only when the letter was stored with an entry on Your letters. */
      onShelf: boolean;
    }
  | { tag: "cannot_lock"; passkeyCreated: boolean }
  /**
   * The prompt gave nothing. `askedForExisting` is set only when it was the
   * existing-passkey prompt. WebAuthn gives one error for a closed prompt, a
   * timeout and no passkey found, so this never says which of them it was.
   */
  | { tag: "cancelled"; askedForExisting?: true }
  | { tag: "failed"; kind: SealFailureKind; metricId?: string; passkeyCreated: boolean };

export type SealEvent =
  | { type: "CREATE_PRESS" }
  /** The writer said they already have an Efterhand passkey: one prompt, then the seal. */
  | { type: "EXISTING_PRESS" }
  | { type: "CREATED" }
  | { type: "CONFIRM_PRESS" }
  | { type: "CONFIRMED" }
  | { type: "PREPARED" }
  | {
      type: "SEALED";
      letterId: string;
      sealedAt: string;
      opensAt: string;
      offsetMs: number;
      factors: "passkey" | "backup" | "both";
      /** The sealing Fingerprint: 64 lowercase hex characters, shown on the card. */
      envelopeHash: string;
      /** True only when the letter was stored with an entry on Your letters. */
      onShelf: boolean;
    }
  | { type: "CANNOT_LOCK"; passkeyCreated: boolean }
  | { type: "FAILED"; kind: SealFailureKind; metricId?: string; passkeyCreated: boolean }
  | { type: "CANCELLED" }
  | { type: "RETRY" }
  // Backup-key fallback. SEAL_STEP_BACKUP_START enters it from the Seal_Step
  // (write); FALLBACK_START enters it from cannot_lock and from a
  // cancelled that did not ask for a passkey the writer has.
  | { type: "SEAL_STEP_BACKUP_START" }
  | { type: "FALLBACK_START" }
  | { type: "FALLBACK_SEAL_PRESS" }
  | { type: "FALLBACK_DECLINE" };

export const INITIAL_SEAL_STATE: SealState = { tag: "write" };

/** Whether FALLBACK_START is accepted: the screen of this failure offers the backup key. */
export function offersBackupKey(state: SealState): boolean {
  return state.tag === "cannot_lock" || (state.tag === "cancelled" && !state.askedForExisting);
}

function failedState(event: Extract<SealEvent, { type: "FAILED" }>): SealState {
  return {
    tag: "failed",
    kind: event.kind,
    passkeyCreated: event.passkeyCreated,
    ...(event.metricId !== undefined ? { metricId: event.metricId } : {}),
  };
}

export function sealReducer(state: SealState, event: SealEvent): SealState {
  switch (state.tag) {
    case "write":
      switch (event.type) {
        case "CREATE_PRESS":
          return { tag: "creating" };
        case "EXISTING_PRESS":
          return { tag: "using_existing" };
        case "SEAL_STEP_BACKUP_START":
          return { tag: "fallback_key", origin: "seal_step", passkeyCreated: false };
        default:
          return state;
      }

    case "creating":
      switch (event.type) {
        case "CREATED":
          return { tag: "created" };
        case "CANCELLED":
          return { tag: "cancelled" };
        case "CANNOT_LOCK":
          return { tag: "cannot_lock", passkeyCreated: event.passkeyCreated };
        case "FAILED":
          return failedState(event);
        default:
          return state;
      }

    case "created":
      return event.type === "CONFIRM_PRESS" ? { tag: "confirming" } : state;

    case "confirming":
      switch (event.type) {
        case "CONFIRMED":
          return { tag: "preparing" };
        case "CANCELLED":
          return { tag: "cancelled" };
        case "CANNOT_LOCK":
          return { tag: "cannot_lock", passkeyCreated: event.passkeyCreated };
        case "FAILED":
          return failedState(event);
        default:
          return state;
      }

    // The one prompt here also stands for the confirm prompt.
    case "using_existing":
      switch (event.type) {
        case "CONFIRMED":
          return { tag: "preparing" };
        case "CANCELLED":
          return { tag: "cancelled", askedForExisting: true };
        case "CANNOT_LOCK":
          return { tag: "cannot_lock", passkeyCreated: event.passkeyCreated };
        case "FAILED":
          return failedState(event);
        default:
          return state;
      }

    case "preparing":
      switch (event.type) {
        case "PREPARED":
          return { tag: "sealing" };
        case "FAILED":
          return failedState(event);
        default:
          return state;
      }

    case "sealing":
      switch (event.type) {
        case "SEALED":
          return {
            tag: "sealed",
            letterId: event.letterId,
            sealedAt: event.sealedAt,
            opensAt: event.opensAt,
            offsetMs: event.offsetMs,
            factors: event.factors,
            envelopeHash: event.envelopeHash,
            onShelf: event.onShelf,
          };
        case "CANNOT_LOCK":
          return { tag: "cannot_lock", passkeyCreated: event.passkeyCreated };
        case "FAILED":
          return failedState(event);
        default:
          return state;
      }

    case "cannot_lock":
      switch (event.type) {
        case "RETRY":
          return { tag: "write" };
        case "FALLBACK_START":
          return {
            tag: "fallback_key",
            origin: "cannot_lock",
            passkeyCreated: state.passkeyCreated,
          };
        default:
          return state;
      }

    case "cancelled":
      switch (event.type) {
        case "RETRY":
          return { tag: "write" };
        case "FALLBACK_START":
          return offersBackupKey(state)
            ? { tag: "fallback_key", origin: "cancelled", passkeyCreated: false }
            : state;
        default:
          return state;
      }

    case "failed":
      return event.type === "RETRY" ? { tag: "write" } : state;

    case "fallback_key":
      switch (event.type) {
        case "FALLBACK_SEAL_PRESS":
          return { tag: "preparing" };
        case "FALLBACK_DECLINE":
          // Declining goes back to where the fallback started: the form, or the
          // same failure screen.
          switch (state.origin) {
            case "seal_step":
              return { tag: "write" };
            case "cancelled":
              return { tag: "cancelled" };
            case "cannot_lock":
              return { tag: "cannot_lock", passkeyCreated: state.passkeyCreated };
          }
        default:
          return state;
      }

    case "sealed":
      return state;
  }
}
