// Glue between the seal reducer and the sealing runner (spec 06-lock-and-unlock,
// design.md "Seal_Page state machine"). It owns the refs for the passkey
// results and the backup key, guards double presses, and dispatches reducer
// events.
//
// Nothing here is stored or logged. The refs hold secret bytes only in memory,
// and they are cleared when the flow reaches a terminal state, declines the
// backup key or retries. Passkey outputs are zeroed, also when the page goes away.

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import {
  pressConfirm,
  pressCreate,
  pressExisting,
  sealWithBackupKey,
  sealWithPasskey,
  wipePrf,
  type BackupKey,
  type Confirmed,
  type ConfirmStep,
  type Created,
  type SealDeps,
  type SealDraft,
} from "./seal-runner";
import {
  INITIAL_SEAL_STATE,
  offersBackupKey,
  sealReducer,
  type SealEvent,
  type SealState,
} from "./seal-machine";
import { checkRealOpening } from "./real-opening";

export interface SealFlow {
  state: SealState;
  onCreatePress: () => void;
  onConfirmPress: () => void;
  /**
   * Seals with an Efterhand passkey the writer already has: one press, one
   * prompt, then the seal. Call it straight from the click.
   */
  onExistingPress: () => void;
  onFallbackStart: () => void;
  /**
   * Starts the backup-key fallback from the Seal_Step, without a passkey. Returns
   * true only when it started: the flow must be idle at write, and no press may
   * be in flight.
   */
  onBackupOnlyStart: () => boolean;
  onFallbackSealPress: () => void;
  onFallbackDecline: () => void;
  onRetry: () => void;
  /**
   * Reads the backup key as printed on the card, or null when no key is held.
   * The text lives in a ref, not in React state; call this during render. The
   * flow re-renders when a key is set or cleared, so the read is current.
   */
  getBackupKeyText: () => string | null;
}

/**
 * The sealing flow for one letter. `deps` is null until the crypto module has
 * loaded; presses are ignored until it is set. `draft` is read at the last press
 * (Confirm_Press or existing passkey), so the letter text is the one on screen at
 * that moment.
 */
export function useSealFlow(deps: SealDeps | null, draft: SealDraft): SealFlow {
  const [state, dispatch] = useReducer(sealReducer, INITIAL_SEAL_STATE);
  // The phase as the reducer sees it right now. Presses check this, not the
  // rendered state, so a second press before a re-render is still refused.
  const phase = useRef<SealState>(INITIAL_SEAL_STATE);
  const inFlight = useRef(false);
  const created = useRef<Created | null>(null);
  // True once the page is gone. It starts false and the effect below sets it
  // back, because strict mode unmounts and mounts every component once.
  const unmounted = useRef(false);
  // The backup key bytes, set at FALLBACK_START and cleared when the fallback
  // ends (declined, sealed or failed) or the flow retries.
  const backupKey = useRef<BackupKey | null>(null);
  // The printed form of the same key. It is held in a ref, not in state, so
  // the key text never sits in React state. Only a boolean flag is in state,
  // and it changes only to make React re-render when a key is set or cleared.
  const backupKeyText = useRef<string | null>(null);
  const [, setBackupKeyHeld] = useState(false);

  /** Stores a generated key in the refs and flags the re-render. */
  const holdBackupKey = useCallback((bytes: BackupKey, text: string) => {
    backupKey.current = bytes;
    backupKeyText.current = text;
    setBackupKeyHeld(true);
  }, []);

  /** Drops the backup key and its printed text from the refs and the flag. */
  const clearBackupKey = useCallback(() => {
    backupKey.current = null;
    backupKeyText.current = null;
    setBackupKeyHeld(false);
  }, []);

  /** Reads the printed key at render time. Stable identity. */
  const getBackupKeyText = useCallback((): string | null => backupKeyText.current, []);

  const send = useCallback((event: SealEvent) => {
    phase.current = sealReducer(phase.current, event);
    dispatch(event);
  }, []);

  /** Zeroes and drops the create outputs. Safe to call at any time. */
  const dropCreated = useCallback(() => {
    wipePrf(created.current);
    created.current = null;
  }, []);

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      // An open confirm prompt still compares with these. Its press zeroes them.
      if (!inFlight.current) dropCreated();
    };
  }, [dropCreated]);

  const onCreatePress = useCallback(() => {
    if (deps === null || inFlight.current || phase.current.tag !== "write") return;
    inFlight.current = true;
    send({ type: "CREATE_PRESS" });
    // A missing date, or one that became too early, is refused before the
    // passkey prompt, so no passkey is made for it.
    const check = checkRealOpening(draft, deps.now());
    if (!check.ok) {
      send({ type: "FAILED", kind: check.kind, passkeyCreated: false });
      inFlight.current = false;
      return;
    }
    void pressCreate(deps, check.userName)
      .then((step) => {
        if (step.ok) {
          created.current = step.created;
          send({ type: "CREATED" });
        } else {
          send(step.event);
        }
      })
      .catch(() => {
        send({ type: "FAILED", kind: "server", passkeyCreated: false });
      })
      .finally(() => {
        inFlight.current = false;
        // The page went away during the prompt, so no confirm press will come.
        if (unmounted.current) dropCreated();
      });
  }, [deps, draft, dropCreated, send]);

  /**
   * The last press of either path: date check, one prompt, then the seal. The
   * caller has checked its own guards and sent its own press event. Everything up
   * to `prompt()` is synchronous, so the prompt stays the click's first async
   * step. `passkeyCreated` is whether a passkey was made before this press.
   */
  const promptAndSeal = useCallback(
    async (
      sealDeps: SealDeps,
      prompt: () => Promise<ConfirmStep>,
      passkeyCreated: boolean,
    ): Promise<void> => {
      let confirmed: Confirmed | null = null;
      try {
        // The same date check as the Create_Press, before the prompt.
        const check = checkRealOpening(draft, sealDeps.now());
        if (!check.ok) {
          send({ type: "FAILED", kind: check.kind, passkeyCreated });
          return;
        }
        const step = await prompt();
        // The create outputs were only there for the prompt to compare with.
        dropCreated();
        if (!step.ok) {
          send(step.event);
          return;
        }
        confirmed = step.confirmed;
        // The page is gone, so nothing is sealed. The `finally` zeroes the outputs.
        if (unmounted.current) return;
        send({ type: "CONFIRMED" });
        // The optional backup wrap (R21.1). Generated here, at the seal step,
        // only when the visitor ticked the card box. It stays in the ref and
        // the printed text so the backup key card can show it after sealing.
        let backupKeyForSeal: BackupKey | undefined;
        if (draft.backupCard === true) {
          const bytes = sealDeps.crypto.generateBackupKey();
          holdBackupKey(bytes, sealDeps.crypto.formatBackupKey(bytes));
          backupKeyForSeal = bytes;
        }
        const outcome = await sealWithPasskey(sealDeps, {
          draft,
          confirmed,
          ...(backupKeyForSeal !== undefined ? { backupKey: backupKeyForSeal } : {}),
          onPrepared: () => send({ type: "PREPARED" }),
        });
        // A failed seal keeps nothing: the key is dropped with the attempt.
        if (!outcome.ok) clearBackupKey();
        send(outcome.event);
      } catch {
        clearBackupKey();
        send({ type: "FAILED", kind: "server", passkeyCreated });
      } finally {
        // Terminal either way: the next attempt starts from a new prompt. The
        // runner wipes the outputs it was given; this also covers a refused
        // date, a prompt that throws and a throw before the runner started.
        dropCreated();
        wipePrf(confirmed);
        inFlight.current = false;
      }
    },
    [clearBackupKey, draft, dropCreated, holdBackupKey, send],
  );

  const onConfirmPress = useCallback(() => {
    const createdKey = created.current;
    if (deps === null || inFlight.current || phase.current.tag !== "created" || createdKey === null) {
      return;
    }
    inFlight.current = true;
    send({ type: "CONFIRM_PRESS" });
    void promptAndSeal(deps, () => pressConfirm(deps, createdKey), true);
  }, [deps, promptAndSeal, send]);

  const onExistingPress = useCallback(() => {
    if (deps === null || inFlight.current || phase.current.tag !== "write") return;
    inFlight.current = true;
    send({ type: "EXISTING_PRESS" });
    void promptAndSeal(deps, () => pressExisting(deps), false);
  }, [deps, promptAndSeal, send]);

  /**
   * Starts the backup-key fallback. The key is generated here, from the loaded
   * module, and only from a failure that offers it. No prompt, no request.
   */
  const onFallbackStart = useCallback(() => {
    if (deps === null || !offersBackupKey(phase.current)) return;
    const bytes = deps.crypto.generateBackupKey();
    holdBackupKey(bytes, deps.crypto.formatBackupKey(bytes));
    send({ type: "FALLBACK_START" });
  }, [deps, holdBackupKey, send]);

  /**
   * Starts the backup-key fallback from the Seal_Step. The key is generated here,
   * from the loaded module, and only from write with no press in flight.
   */
  const onBackupOnlyStart = useCallback((): boolean => {
    if (deps === null || inFlight.current || phase.current.tag !== "write") return false;
    const bytes = deps.crypto.generateBackupKey();
    holdBackupKey(bytes, deps.crypto.formatBackupKey(bytes));
    send({ type: "SEAL_STEP_BACKUP_START" });
    return true;
  }, [deps, holdBackupKey, send]);

  /** Declines the fallback. Drops the key and seals nothing; no request is sent. */
  const onFallbackDecline = useCallback(() => {
    if (phase.current.tag !== "fallback_key") return;
    clearBackupKey();
    send({ type: "FALLBACK_DECLINE" });
  }, [clearBackupKey, send]);

  /** Seals with the backup key only. Uses the same draft as the passkey path. */
  const onFallbackSealPress = useCallback(() => {
    const key = backupKey.current;
    if (deps === null || inFlight.current || phase.current.tag !== "fallback_key" || key === null) {
      return;
    }
    inFlight.current = true;
    send({ type: "FALLBACK_SEAL_PRESS" });

    const run = async (): Promise<void> => {
      let sealed = false;
      try {
        const outcome = await sealWithBackupKey(deps, {
          draft,
          backupKey: key,
          onPrepared: () => send({ type: "PREPARED" }),
        });
        sealed = outcome.ok;
        send(outcome.event);
      } catch {
        send({ type: "FAILED", kind: "server", passkeyCreated: false });
      } finally {
        // A failed seal keeps nothing. A sealed letter keeps the key, so the
        // backup key card can show it until the writer leaves the page.
        if (!sealed) clearBackupKey();
        inFlight.current = false;
      }
    };
    void run();
  }, [clearBackupKey, deps, draft, send]);

  const onRetry = useCallback(() => {
    if (inFlight.current) return;
    dropCreated();
    clearBackupKey();
    send({ type: "RETRY" });
  }, [clearBackupKey, dropCreated, send]);

  return {
    state,
    onCreatePress,
    onConfirmPress,
    onExistingPress,
    onFallbackStart,
    onBackupOnlyStart,
    onFallbackSealPress,
    onFallbackDecline,
    onRetry,
    getBackupKeyText,
  };
}
