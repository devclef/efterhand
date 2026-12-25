"use client";

/**
 * The Opening_Flow view selector (design.md "Opening_Flow and Reveal").
 *
 * This client component is the single seam between the effect runner
 * (`useOpeningFlow`) and the views. It calls the hook once, reads `state.tag`,
 * and renders one view for it. It holds no flow state of its own apart from the
 * typed backup key.
 *
 * View per tag:
 * - `loading`              -> "One moment" (spec 22, `open/OpeningStatus`), in
 *                             the server HTML too.
 * - `openable`             -> "One moment", while the secret and the Unlock
 *                             screen load.
 * - `sealed`               -> Still sealed (spec 22, `open/StillSealed`).
 * - `awaiting_key` /
 *   `unlocking`            -> Unlock (spec 22, `live/UnlockView`), with
 *                             "Checking the seal." while `unlocking`. While its
 *                             code loads: "One moment". If that load or the
 *                             crypto load fails: a plain message and "Try
 *                             again", which loads what failed again.
 * - `not_placed`, `unreachable`, `verification_failed`, `open_failed`
 *                          -> the error screen (spec 22, `FlowError`).
 * - `recall`, `submitting`, `submit_failed`, `reveal`
 *                          -> `CeremonyFlow`: Remember and the reveal, which
 *                             keep the old look for now. While its code loads:
 *                             Unlock stays, still "Checking the seal.". If that
 *                             load fails: the same plain message and "Try
 *                             again" as Unlock, then "One moment" while it
 *                             loads again. The opened letter stays in
 *                             memory, so the key is not asked for again.
 *
 * First load (design.md "Moving over without breaking main"): the Unlock screen
 * and `CeremonyFlow` are each loaded with a plain `import()` when they are due,
 * so the Scene, the ghost and the ceremony code are never loaded for a letter
 * that is still sealed or waiting for its key. `next/dynamic` is not used,
 * because it would add its own runtime. `CeremonyFlow` starts loading when a key
 * is given, so it is usually there when Remember is due. If that early load
 * fails, nothing shows until Remember is due, because the key may still be
 * wrong. `FlowError` and `OpeningStatus` are imported statically, so an error
 * can show when the network is down.
 *
 * Crypto boundary (R14.6): this module imports no `@/lib/crypto`, statically or
 * otherwise. Crypto is reached only through the dynamic `import()` inside
 * `useOpeningFlow`. The import-boundary test enforces this.
 *
 * Focus (`open/heading-focus.ts`): when Still sealed, Unlock or an error
 * replaces a screen already shown on this visit, its heading takes focus.
 * Remember keeps its own focus, in the ceremony.
 */

import { createElement, useCallback, useEffect, useMemo, useState } from "react";
import { StillSealed } from "@/components/open/StillSealed";
import { envelopeLook } from "@/components/open/envelope-look";
import { OPEN_COPY } from "@/components/open/copy";
import { focusOnArrival, type OpeningScreen } from "@/components/open/heading-focus";
import { OpeningStatus } from "@/components/open/OpeningStatus";
import { onceOnly, type AuthenticatorPort } from "@/components/live/unlock";
import { useOpeningFlow } from "./useOpeningFlow";
import { FlowError, type FlowErrorKind } from "./FlowError";
import type { FlowState, OpenFailedKind } from "./opening-machine";

/** The key step's component type, from its own module. */
type KeyStepComponent = typeof import("@/components/live/UnlockView").UnlockView;
/** The states in which Unlock is on screen. */
type KeyStepState = Extract<FlowState, { tag: "awaiting_key" | "unlocking" }>;
/** The old-look part of the flow, from its own module. */
type CeremonyComponent = typeof import("./CeremonyFlow").CeremonyFlow;

/**
 * One module loaded on demand and kept once loaded, so a later mount (and a
 * test that loads it first) gets it on its first render.
 */
interface LazyModule<T> {
  /** Starts the load once and returns the same promise every time. */
  load(): Promise<T>;
  /** The loaded value, or null before it has loaded. */
  loaded(): T | null;
  /** True when the last load failed and no load has started since. */
  failed(): boolean;
}

function lazyModule<T>(load: LazyModule<T>["load"]): LazyModule<T> {
  let value: T | null = null;
  let pending: ReturnType<LazyModule<T>["load"]> | null = null;
  let failed = false;
  return {
    load: () => {
      if (pending === null) failed = false;
      pending ??= load().then(
        (loaded) => {
          value = loaded;
          return loaded;
        },
        (error: unknown) => {
          // A failed load may be tried again later.
          pending = null;
          failed = true;
          throw error;
        },
      );
      return pending;
    },
    loaded: () => value,
    failed: () => failed,
  };
}

const keyStepModule = lazyModule<KeyStepComponent>(() =>
  import("@/components/live/UnlockView").then((mod) => mod.UnlockView),
);
const ceremonyModule = lazyModule<CeremonyComponent>(() =>
  import("./CeremonyFlow").then((mod) => mod.CeremonyFlow),
);

/** Loads the Unlock screen. Exported for tests that render it statically. */
export const loadKeyStep = keyStepModule.load;
/** Loads the old-look part of the flow. Exported for tests that render it statically. */
export const loadCeremonyFlow = ceremonyModule.load;

/** A module from `useLazy`: its value once loaded, and whether the last load failed. */
interface Lazy<T> {
  value: T | null;
  failed: boolean;
  /** Loads it again after a failure. */
  retry: () => void;
}

/** Returns the module once it has loaded, and loads it while `wanted` is true. */
function useLazy<T>(module: LazyModule<T>, wanted: boolean): Lazy<T> {
  const [value, setValue] = useState<T | null>(() => module.loaded());
  // A load that already failed before this mount shows as failed at once.
  const [failed, setFailed] = useState(() => module.failed());
  useEffect(() => {
    if (!wanted || value !== null || failed) return;
    let cancelled = false;
    void module.load().then(
      (loaded) => {
        if (!cancelled) setValue(() => loaded);
      },
      () => {
        // No secret is involved. The page says the load failed and offers
        // to try again.
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [module, wanted, value, failed]);
  // Clearing `failed` runs the effect again, which loads again.
  const retry = useCallback(() => setFailed(false), []);
  const loaded = value ?? module.loaded();
  return { value: loaded, failed: loaded === null && failed, retry };
}

/** The tags drawn in the new look by this component. */
const NEW_LOOK_TAGS: ReadonlySet<FlowState["tag"]> = new Set([
  "loading",
  "sealed",
  "openable",
  "awaiting_key",
  "unlocking",
  "not_placed",
  "unreachable",
  "verification_failed",
  "open_failed",
]);

/**
 * Map an `open_failed` reducer kind (snake_case) to the `FlowError` kind
 * (camelCase). Both enumerate the same failures; this is the only place the two
 * spellings meet, so a new kind must be added in both and here.
 */
const OPEN_FAILED_KIND: Record<OpenFailedKind, FlowErrorKind> = {
  wrong_key: "wrongKey",
  tampered: "tampered",
  unsupported_format: "unsupportedFormat",
  invalid_payload: "invalidPayload",
  invalid_input: "invalidInput",
};

/** The old Stage name tools/qa waits for on a still-sealed letter. */
export const STILL_SEALED_STAGE = "sealed";

export type OpeningFlowProps = {
  /**
   * The letter's public ID, for the API calls and the record's AAD. Never read from the URL here.
   */
  letterId: string;
  /** APP_ORIGIN without a trailing slash, for the link in the calendar file. */
  appOrigin?: string;
  /** The authenticator port. Defaults to the browser's. */
  port?: AuthenticatorPort;
  /**
   * The backup key read from the `#k=` fragment. It pre-fills
   * the key field. The reader still submits it by hand (R21.6).
   */
  initialBackupKey?: string;
};

export function OpeningFlow({
  letterId,
  appOrigin = "",
  port,
  initialBackupKey,
}: OpeningFlowProps) {
  const flow = useOpeningFlow(letterId, { port });
  const { state, retry, live } = flow;
  const look = flow.look ?? { wax: null, envelopeHash: null };

  const newLook = NEW_LOOK_TAGS.has(state.tag);
  const keyStep = useLazy(
    keyStepModule,
    state.tag === "openable" || state.tag === "awaiting_key" || state.tag === "unlocking",
  );
  const KeyStep = keyStep.value;
  const ceremony = useLazy(ceremonyModule, !newLook || state.tag === "unlocking");

  // The typed backup key lives here, not in the key step, so it survives the
  // move to `unlocking` and a wrong-key return to `awaiting_key` shows the same
  // text again.
  const [keyText, setKeyText] = useState(initialBackupKey ?? "");

  // The still-sealed countdown reaches zero once per page load: one automatic
  // re-check (R17.4). `onceOnly` makes the second zero a no-op; the view then
  // shows "Try again". The memo keeps the guard for this mount.
  const retryAtZero = useMemo(() => onceOnly(retry), [retry]);

  // What Unlock showed when the key was given. It stays on screen, still
  // "Checking the seal.", while the code of Remember loads. After a failed load,
  // "Try again" shows "One moment" instead of going back to Unlock.
  const [givenKey, setGivenKey] = useState<KeyStepState | null>(null);
  useEffect(() => {
    if (state.tag === "unlocking") setGivenKey(state);
    else if (ceremony.failed) setGivenKey(null);
  }, [state, ceremony.failed]);

  // Unlock needs two loads: its own code, and the crypto code the hook loads.
  // Either one failing shows the failed-load page, and its one button loads
  // again whichever failed. The typed key stays in `keyText` meanwhile.
  const loadFailed = keyStep.failed || live.cryptoFailed;
  function retryLoads(): void {
    if (keyStep.failed) keyStep.retry();
    if (live.cryptoFailed) live.retryCrypto();
  }

  // The last screen that waited for the reader on this visit. A screen that
  // mounts after one focuses its heading (heading-focus.ts).
  const screen = shownScreen(state.tag, KeyStep !== null, loadFailed, ceremony.failed);
  const [lastScreen, setLastScreen] = useState<OpeningScreen | null>(null);
  useEffect(() => {
    setLastScreen((last) => nextLastScreen(last, screen));
  }, [screen]);
  const focusOnMount = focusOnArrival(lastScreen);

  // The key makes it mount afresh after "One moment", which is the same
  // component, so its heading can take focus.
  const loadFailedPage = (onRetry: () => void) => (
    <OpeningStatus
      key="load-failed"
      screen="unlock"
      heading={OPEN_COPY.loadFailedHeading}
      line={OPEN_COPY.loadFailed}
      onRetry={onRetry}
      focusOnMount={focusOnMount}
    />
  );

  // The loaded module's own component, the same one every render, so
  // createElement keeps its state across renders.
  const unlockPage = (View: KeyStepComponent, step: KeyStepState, checking: boolean) => {
    const header = envelopeLook(step.envelope);
    return createElement(View, {
      unlock: step.unlock,
      notice: step.tag === "awaiting_key" ? step.notice : null,
      controls: live.unlock,
      keyText: keyText,
      onKeyTextChange: setKeyText,
      sealedAt: header.sealedAt,
      wax: header.wax ?? look.wax,
      envelopeHash: step.envelopeHash,
      checking,
      focusOnMount,
    });
  };

  switch (state.tag) {
    case "loading":
      return (
        <OpeningStatus screen="waiting" heading={OPEN_COPY.oneMoment} line={OPEN_COPY.lookingUp} />
      );

    case "openable":
      return (
        <OpeningStatus screen="unlock" heading={OPEN_COPY.oneMoment} line={OPEN_COPY.gettingReady} />
      );

    case "sealed":
      return (
        <>
          <StillSealed
            letterId={letterId}
            opensAt={state.opensAt}
            wax={look.wax}
            envelopeHash={look.envelopeHash}
            appOrigin={appOrigin}
            onRetry={retry}
            onZero={retryAtZero}
            focusOnMount={focusOnMount}
          />
          {/* The still-sealed walk in tools/qa may read the page before the
              new look shows and then wait for data-ceremony="sealed". This
              hidden marker keeps that wait working until the walk waits for
              data-screen only. It has no box, no text and no role. */}
          <span hidden data-ceremony={STILL_SEALED_STAGE} />
        </>
      );

    case "awaiting_key":
    case "unlocking": {
      if (loadFailed) return loadFailedPage(retryLoads);
      if (KeyStep === null) {
        return (
          <OpeningStatus screen="unlock" heading={OPEN_COPY.oneMoment} line={OPEN_COPY.gettingReady} />
        );
      }
      return unlockPage(KeyStep, state, state.tag === "unlocking");
    }

    case "not_placed":
      return <FlowError kind="letterNotFound" onRetry={retry} focusOnMount={focusOnMount} />;

    case "unreachable":
      return <FlowError kind="unreachable" onRetry={retry} focusOnMount={focusOnMount} />;

    case "verification_failed":
      return <FlowError kind="verificationFailed" onRetry={retry} focusOnMount={focusOnMount} />;

    case "open_failed":
      return (
        <FlowError
          kind={OPEN_FAILED_KIND[state.kind]}
          onRetry={retry}
          focusOnMount={focusOnMount}
        />
      );

    default:
      // The key was right and the letter is open, so this never asks for the
      // key again, and it never leaves the page blank.
      if (ceremony.failed) return loadFailedPage(ceremony.retry);
      if (ceremony.value === null) {
        if (KeyStep !== null && givenKey !== null) return unlockPage(KeyStep, givenKey, true);
        return (
          <OpeningStatus screen="unlock" heading={OPEN_COPY.oneMoment} line={OPEN_COPY.checking} />
        );
      }
      return createElement(ceremony.value, { flow, letterId });
  }
}

/**
 * The screen that waits for the reader in this state, or null for a status
 * line ("One moment") and for Remember and the reveal, which keep their own
 * focus. `loadFailed` is true when the Unlock screen's code or the crypto code
 * did not load, and it hides an Unlock screen that has loaded. `ceremonyFailed`
 * is true when the code of Remember and the reveal did not load. It counts only
 * in the states that need that code, so it never hides Unlock.
 */
export function shownScreen(
  tag: FlowState["tag"],
  keyStepLoaded: boolean,
  loadFailed: boolean,
  ceremonyFailed: boolean,
): OpeningScreen | null {
  switch (tag) {
    case "sealed":
      return "waiting";
    case "awaiting_key":
    case "unlocking":
      if (loadFailed) return "load-failed";
      return keyStepLoaded ? "unlock" : null;
    case "not_placed":
    case "unreachable":
    case "verification_failed":
    case "open_failed":
      return "error";
    case "recall":
    case "submitting":
    case "submit_failed":
    case "reveal":
      return ceremonyFailed ? "load-failed" : null;
    default:
      return null;
  }
}

/** The last screen shown, after `screen` has been drawn. A status line keeps the one before. */
export function nextLastScreen(
  last: OpeningScreen | null,
  screen: OpeningScreen | null,
): OpeningScreen | null {
  return screen ?? last;
}
