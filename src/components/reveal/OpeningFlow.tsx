"use client";

/**
 * The Opening_Flow view selector (design.md "Opening_Flow and Reveal",
 * Components table row `OpeningFlow.tsx`).
 *
 * This client component is the single seam between the effect runner
 * (`useOpeningFlow`) and the views. It calls the hook once, reads the current
 * `state.tag`, and renders exactly one view for that tag, handing each view the
 * slice of state and the handlers it needs. It holds no flow state of its own:
 * everything lives in the reducer, so this file stays a pure switch over
 * `state.tag`.
 *
 * View per tag (design.md state machine):
 * - `sealed`             -> `StillSealed` (the opening date and countdown).
 * - `loading` /
 *   `openable` /
 *   `awaiting_key` /
 *   `unlocking`          -> `EnvelopeView` (design.md "Envelope and seal"): the
 *                           envelope Stage carries the "Bringing the letter into
 *                           the light." statement (`loading`), the key step
 *                           (`awaiting_key`) and the "Checking the seal."
 *                           statement (`openable` / `unlocking`). There is no pick-up step (spec 10 C1):
 *                           a letter that opens goes straight to `recall`.
 * - `recall`             -> `RecallStep` (answer the sealed questions).
 * - `submitting` /
 *   `submit_failed`      -> `RecallStep`, with the submit control disabled while
 *                           posting (`submitting`) and the submit-failed notice
 *                           shown after a failed post (R8.7, R8.9).
 * - `reveal`             -> `Reveal` (the staged reveal, stage 1 onward).
 * - every error tag      -> `FlowError` with the matching kind.
 *
 * Focus (R9.6, accessibility): when the view or the Stage changes, focus moves
 * to the newest Stage heading (`<h1>`/`<h2>`) in the region, so a keyboard or
 * screen-reader user lands on the fresh content instead of a control that no
 * longer exists. A view with no heading (the loading and checking statements,
 * the envelope) takes focus on the region itself. The region is `CeremonyRoot`
 * (design.md "OpeningFlow changes"): it keeps the same `tabIndex={-1}`,
 * `role="region"` and `aria-label` as the old plain root `div`, owns the focus
 * effect, and additionally carries `data-ceremony` (the Stage) and
 * `data-ceremony-motion` (`full` or `calm`), announcing each new Stage in a
 * polite live region.
 *
 * Motion and skip contexts (design.md "Final state first"): the tree is wrapped
 * in `MotionProvider` and `SkipProvider` so `useMotion` and `useSequence`
 * resolve inside `CeremonyRoot` and the views. The providers resolve `full`
 * motion and no active sequence on the server and first render, so the static
 * render is unchanged.
 *
 * Crypto boundary (R14.6): this module imports no `@/lib/crypto`, statically or
 * otherwise. Crypto is reached only through the dynamic `import()` inside
 * `useOpeningFlow`, so the demo route never pulls crypto into a static import
 * graph. The import-boundary test enforces this.
 *
 * Every string comes from the copy modules (R15.1); this component holds no
 * inline user-facing literal.
 */

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { SoundSlotContext } from "@/components/ceremony/scene/SoundSlotContext";
import { CeremonyRoot } from "@/components/ceremony/CeremonyRoot";
import { MotionProvider } from "@/components/ceremony/motion";
import { SkipProvider } from "@/components/ceremony/skip";
import {
  EnvelopeView,
  type EnvelopeViewVariant,
} from "@/components/ceremony/envelope/EnvelopeView";
import { useSealBreak, type SealController } from "@/components/ceremony/seal/useSealBreak";
import { DemoChipReportContext } from "@/components/ceremony/scene/DemoChipContext";
import { browserTimeZone } from "@/components/ui/letter-date";
import { useOpeningFlow } from "./useOpeningFlow";
import { LIVE_COPY } from "@/components/live/copy";
import { onceOnly, type AuthenticatorPort } from "@/components/live/unlock";
import { RecallStep } from "./RecallStep";
import { StillSealed } from "./StillSealed";
import { StepTrack } from "@/components/live/stepper/StepTrack";
import { CEREMONY_COPY } from "@/components/ceremony/copy";
import { REVEAL_COPY } from "./copy";
import { letterTrackStep } from "./letter-track";
import { Reveal } from "./Reveal";
import { FlowError, type FlowErrorKind } from "./FlowError";
import type { FlowState, OpenFailedKind } from "./opening-machine";
import styles from "./reveal.module.css";

/** The key step's component type, from its own module. */
type KeyStepComponent = typeof import("@/components/live/UnlockView").UnlockView;

/**
 * Load the key step on demand, so its chunk stays out of the letter page's
 * first-load JavaScript. A plain `import()` is used rather than `next/dynamic`,
 * which would add its own runtime.
 */
function useKeyStep(awaitingKey: boolean): KeyStepComponent | null {
  const [keyStep, setKeyStep] = useState<KeyStepComponent | null>(null);
  useEffect(() => {
    if (!awaitingKey || keyStep !== null) return;
    let cancelled = false;
    void import("@/components/live/UnlockView").then(
      (mod) => {
        if (!cancelled) setKeyStep(() => mod.UnlockView);
      },
      () => {
        // A failed load leaves the key step hidden. No secret is involved.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [awaitingKey, keyStep]);
  return keyStep;
}

export type OpeningFlowProps = {
  /**
   * The letter's public ID. Passed straight to `useOpeningFlow`, which uses it
   * for every API call and as the recall record's AAD. This component never
   * reads it from the URL (R16.5).
   */
  letterId: string;
  /** The authenticator port. Defaults to the browser's. */
  port?: AuthenticatorPort;
  /**
   * The backup key read from the `#k=` fragment. It pre-fills
   * the key field. The reader still submits it by hand (R21.6).
   */
  initialBackupKey?: string;
  /**
   * Set when the flow sits inside the live stepper (spec 09, D5). The flow then
   * drops its own Demo label, because the stepper card shows it, and reports
   * each phase change so the stepper can move to Testify or Receipts. It is the
   * only embedding hook; the flow's states and requests are unchanged.
   */
  embedded?: { onPhase: (tag: FlowState["tag"]) => void };
};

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

export function OpeningFlow({
  letterId,
  port,
  initialBackupKey,
  embedded,
}: OpeningFlowProps) {
  const flow = useOpeningFlow(letterId, { port });
  const { state, retry } = flow;
  // Tells the plain Scene that this flow has mounted, so its Top_Bar sound slot
  // shows (SoundSlotContext). Outside a plain Scene the default does nothing.
  const reportSoundSlot = useContext(SoundSlotContext);
  useEffect(() => {
    reportSoundSlot();
  }, [reportSoundSlot]);
  const KeyStep = useKeyStep(state.tag === "awaiting_key");
  // An embedded flow is the Live_Reveal inside the stepper (spec X2).
  const isEmbedded = embedded !== undefined;

  // A live demo letter turns the Top_Bar's Demo chip on once its header says so
  // (spec 15, A3). An embedded flow never reports: the stepper card shows the
  // demo label. A real letter never reports, so its page shows no chip.
  const reportDemoChip = useContext(DemoChipReportContext);
  const showsDemoChip = flow.live.demo && !isEmbedded;
  useEffect(() => {
    if (showsDemoChip) reportDemoChip?.(true);
  }, [showsDemoChip, reportDemoChip]);

  // Reports each phase to the embedding stepper. The latest callback is read
  // through a ref, so the effect runs only when the phase changes.
  const onPhaseRef = useRef(embedded?.onPhase);
  onPhaseRef.current = embedded?.onPhase;
  useEffect(() => {
    onPhaseRef.current?.(state.tag);
  }, [state.tag]);

  // The Seal_Break controller (task 5). Called once here, in reveal stage 1, and
  // passed to Reveal's SealBreak. Its ADVANCE and SHOW_ALL go through the flow.
  const seal = useSealBreak({ onAdvance: flow.advance, onShowAll: flow.showAll });

  // The typed backup key lives here, not in the key step, so it survives the
  // `unlocking` view (which unmounts the key step) and a wrong-key return to
  // `awaiting_key` shows the same text again.
  const [keyText, setKeyText] = useState(initialBackupKey ?? "");

  // The still-sealed countdown reaches zero once per page load: one automatic
  // re-check (R17.4). `onceOnly` makes the second zero a no-op; the view then
  // shows "Try again" (StillSealed). The memo keeps the guard for this mount.
  const retryAtZero = useMemo(() => onceOnly(retry), [retry]);

  // The root is `CeremonyRoot`: it keeps the region role, the label and the -1
  // tab stop, owns the focus effect (the Stage heading), and derives
  // `data-ceremony` / `data-ceremony-motion` plus the live-region announcement
  // from the current flow state. It carries `controls="host"`, so the page's one
  // Top_Bar holds the only Calm and Skip (spec X2).
  // `MotionProvider` and `SkipProvider` wrap it so
  // `useMotion` and `useSequence` resolve for the root and the views; both
  // resolve `full` motion and no active sequence on the server and first
  // render, so the static markup is unchanged (design.md "Final state first").
  return (
    <MotionProvider>
      <SkipProvider>
        <CeremonyRoot
          state={state}
          personaName={LIVE_COPY.regionLabel}
          className={isEmbedded ? `${styles.flow} ${styles.flowLive}` : styles.flow}
          controls="host"
        >
          {/* The three-step track of `/l/{id}` (spec 15, R10.1). It is drawn for
              a live letter that is not embedded in the stepper, which has its
              own track. The still-sealed state draws none (R10.2). */}
          {!isEmbedded && letterTrackStep(state.tag) !== null ? (
            <StepTrack
              steps={REVEAL_COPY.letterTrackSteps}
              current={letterTrackStep(state.tag)}
              label={CEREMONY_COPY.stepsLabel}
              phoneTemplate={CEREMONY_COPY.stepTrackPhone}
            />
          ) : null}
          <div className={styles.view}>
            {selectView(state, flow, letterId, retryAtZero, KeyStep, {
              keyText,
              onKeyTextChange: setKeyText,
            }, seal)}
          </div>
        </CeremonyRoot>
      </SkipProvider>
    </MotionProvider>
  );
}

/** The typed key text and its setter, owned by `OpeningFlow`. */
type KeyEntry = {
  keyText: string;
  onKeyTextChange: (text: string) => void;
};

/**
 * The sealing instant and zone for the recall counter's "sealed on" day (spec
 * 14, T1.2): the letter names its sealing day in the browser's zone.
 */
function writtenOnFor(sealedAt: string): { sealedAt: string; timeZone: string } {
  return { sealedAt, timeZone: browserTimeZone() };
}

/** Render the one view that belongs to the current `state.tag`. */
function selectView(
  state: FlowState,
  flow: ReturnType<typeof useOpeningFlow>,
  letterId: string,
  retryAtZero: () => void,
  KeyStep: KeyStepComponent | null,
  keyEntry: KeyEntry,
  seal: SealController,
): React.ReactNode {
  const { live } = flow;

  /** Render the shared EnvelopeView for one of the envelope-group variants. */
  const envelopeView = (
    variant: EnvelopeViewVariant,
    children?: React.ReactNode,
  ): React.ReactNode => (
    <EnvelopeView variant={variant} frameWidth="min(84vw, 22rem)">
      {children}
    </EnvelopeView>
  );

  switch (state.tag) {
    case "loading":
      return envelopeView("loading");

    case "sealed":
      // The sealed notice and the countdown alone, with no envelope frame (spec
      // 15, R10.2). The countdown makes one automatic re-check at zero.
      return (
        <StillSealed
          opensAt={state.opensAt}
          onRetry={flow.retry}
          onZero={retryAtZero}
        />
      );

    case "openable":
      // `openable` is a brief transition into checking the seal; it shows the
      // same "Checking the seal." scene as `unlocking`.
      return envelopeView("verifying");

    case "awaiting_key":
      // The reader's key step: the passkey control, the key field or both,
      // from the released envelope's wraps (R17.2, R17.10).
      return envelopeView(
        "unlock",
        KeyStep === null ? null : (
          <KeyStep
            unlock={state.unlock}
            notice={state.notice}
            controls={live.unlock}
            keyText={keyEntry.keyText}
            onKeyTextChange={keyEntry.onKeyTextChange}
          />
        ),
      );

    case "unlocking":
      // The key has been given and the letter is being checked.
      return envelopeView("verifying");

    case "recall":
      // One RecallStep for recall, submitting and submit_failed, with the same
      // key, so the pager (and its question index) stays mounted across a failed
      // post (R11.12).
      return (
        <RecallStep
          key="recall"
          opened={state.opened}
          drafts={state.drafts}
          invalid={state.invalid}
          submitting={false}
          onEdit={flow.editDraft}
          onToggleNoAnswer={flow.toggleNoAnswer}
          onSubmit={flow.submit}
          writtenOn={writtenOnFor(state.opened.header.sealedAt)}
        />
      );

    case "submitting":
      return (
        <RecallStep
          key="recall"
          opened={state.opened}
          drafts={state.drafts}
          invalid={[]}
          submitting={true}
          onEdit={flow.editDraft}
          onToggleNoAnswer={flow.toggleNoAnswer}
          onSubmit={flow.submit}
          writtenOn={writtenOnFor(state.opened.header.sealedAt)}
        />
      );

    case "submit_failed":
      return (
        <RecallStep
          key="recall"
          opened={state.opened}
          drafts={state.drafts}
          invalid={[]}
          submitting={false}
          onEdit={flow.editDraft}
          onToggleNoAnswer={flow.toggleNoAnswer}
          onSubmit={flow.retryPost}
          failed={true}
          writtenOn={writtenOnFor(state.opened.header.sealedAt)}
        />
      );

    case "reveal":
      // The close (design.md "Close"): the live note for a demo letter, nothing
      // for a real one. Reveal shows it only once the figures have settled.
      return (
        <Reveal
          opened={state.opened}
          record={state.record}
          letterId={letterId}
          stage={state.stage}
          onAdvance={flow.advance}
          onShowAll={flow.showAll}
          seal={seal}
          close={{ kind: live.demo ? "live" : "real" }}
        />
      );

    case "not_placed":
      return <FlowError kind="letterNotFound" onRetry={flow.retry} />;

    case "unreachable":
      return <FlowError kind="unreachable" onRetry={flow.retry} />;

    case "verification_failed":
      return <FlowError kind="verificationFailed" onRetry={flow.retry} />;

    case "open_failed":
      return (
        <FlowError kind={OPEN_FAILED_KIND[state.kind]} onRetry={flow.retry} />
      );

    default:
      // Exhaustiveness guard: a new tag must add a case above. This path is
      // unreachable for the FlowState union.
      return null;
  }
}
