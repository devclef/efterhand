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
 * - `loading` / `openable` -> nothing yet. Both last only as long as one request.
 * - `sealed`               -> Still sealed (spec 22, `open/StillSealed`).
 * - `awaiting_key` /
 *   `unlocking`            -> Unlock (spec 22, `live/UnlockView`), with
 *                             "Checking the seal." while `unlocking`.
 * - every other tag        -> `CeremonyFlow`: Remember, the reveal and the flow
 *                             errors, which keep the old look for now.
 *
 * First load (design.md "Moving over without breaking main"): the Unlock screen
 * and `CeremonyFlow` are each loaded with a plain `import()` when they are due,
 * so the Scene, the ghost and the ceremony code are never loaded for a letter
 * that is still sealed or waiting for its key. `next/dynamic` is not used,
 * because it would add its own runtime. `CeremonyFlow` starts loading when a key
 * is given, so it is usually there when Remember is due.
 *
 * Crypto boundary (R14.6): this module imports no `@/lib/crypto`, statically or
 * otherwise. Crypto is reached only through the dynamic `import()` inside
 * `useOpeningFlow`. The import-boundary test enforces this.
 */

import { createElement, useEffect, useMemo, useState } from "react";
import { StillSealed } from "@/components/open/StillSealed";
import { envelopeLook } from "@/components/open/envelope-look";
import { onceOnly, type AuthenticatorPort } from "@/components/live/unlock";
import { useOpeningFlow } from "./useOpeningFlow";
import type { FlowState } from "./opening-machine";

/** The key step's component type, from its own module. */
type KeyStepComponent = typeof import("@/components/live/UnlockView").UnlockView;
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
}

function lazyModule<T>(load: LazyModule<T>["load"]): LazyModule<T> {
  let value: T | null = null;
  let pending: ReturnType<LazyModule<T>["load"]> | null = null;
  return {
    load: () => {
      pending ??= load().then(
        (loaded) => {
          value = loaded;
          return loaded;
        },
        (error: unknown) => {
          // A failed load may be tried again later.
          pending = null;
          throw error;
        },
      );
      return pending;
    },
    loaded: () => value,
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

/** Returns the module once it has loaded, and loads it while `wanted` is true. */
function useLazy<T>(module: LazyModule<T>, wanted: boolean): T | null {
  const [value, setValue] = useState<T | null>(() => module.loaded());
  useEffect(() => {
    if (!wanted || value !== null) return;
    let cancelled = false;
    void module.load().then(
      (loaded) => {
        if (!cancelled) setValue(() => loaded);
      },
      () => {
        // A failed load leaves the view hidden. No secret is involved.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [module, wanted, value]);
  return value ?? module.loaded();
}

/** The tags drawn in the new look by this component. */
const NEW_LOOK_TAGS: ReadonlySet<FlowState["tag"]> = new Set([
  "loading",
  "sealed",
  "openable",
  "awaiting_key",
  "unlocking",
]);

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
  const KeyStep = useLazy(
    keyStepModule,
    state.tag === "openable" || state.tag === "awaiting_key" || state.tag === "unlocking",
  );
  const Ceremony = useLazy(ceremonyModule, !newLook || state.tag === "unlocking");

  // The typed backup key lives here, not in the key step, so it survives the
  // move to `unlocking` and a wrong-key return to `awaiting_key` shows the same
  // text again.
  const [keyText, setKeyText] = useState(initialBackupKey ?? "");

  // The still-sealed countdown reaches zero once per page load: one automatic
  // re-check (R17.4). `onceOnly` makes the second zero a no-op; the view then
  // shows "Try again". The memo keeps the guard for this mount.
  const retryAtZero = useMemo(() => onceOnly(retry), [retry]);

  switch (state.tag) {
    case "loading":
    case "openable":
      return null;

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
          />
          {/* The still-sealed walk in tools/qa reads the page at its load event,
              while this flow is still `loading` and draws nothing, so it takes
              the old-look path and waits for data-ceremony="sealed". This
              hidden marker keeps that wait working until the walk waits for
              data-screen instead. It has no box, no text and no role. */}
          <span hidden data-ceremony={STILL_SEALED_STAGE} />
        </>
      );

    case "awaiting_key":
    case "unlocking": {
      if (KeyStep === null) return null;
      const header = envelopeLook(state.envelope);
      // The loaded module's own component, the same one every render, so
      // createElement keeps its state across renders.
      return createElement(KeyStep, {
        unlock: state.unlock,
        notice: state.tag === "awaiting_key" ? state.notice : null,
        controls: live.unlock,
        keyText: keyText,
        onKeyTextChange: setKeyText,
        sealedAt: header.sealedAt,
        wax: header.wax ?? look.wax,
        envelopeHash: state.envelopeHash,
        checking: state.tag === "unlocking",
      });
    }

    default:
      return Ceremony === null ? null : createElement(Ceremony, { flow, letterId });
  }
}
