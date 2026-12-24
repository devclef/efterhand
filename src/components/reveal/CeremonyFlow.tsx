"use client";

/**
 * The part of the Opening_Flow that still has the old look: Remember, the
 * reveal and the flow errors, inside the plain Scene shell.
 *
 * `OpeningFlow` owns the flow hook and loads this module with a dynamic
 * `import()` only when one of these states is due (spec 22, design.md "Moving
 * over without breaking main"). So the Still sealed and Unlock screens, which
 * have the new look, never load the Scene, the Top_Bar or the ceremony code,
 * and the first load of `/l/[id]` does not carry them.
 *
 * View per tag:
 * - `recall` / `submitting` / `submit_failed` -> `RecallStep`, with the submit
 *   control disabled while posting and the submit-failed notice after a failed
 *   post (R8.7, R8.9).
 * - `reveal` -> `Reveal` (the staged reveal, stage 1 onward).
 * - every error tag -> `FlowError` with the matching kind.
 * - every other tag -> nothing. `OpeningFlow` draws those screens itself.
 *
 * Focus (R9.6): the region is `CeremonyRoot`. It keeps `tabIndex={-1}`,
 * `role="region"` and the `aria-label`, owns the focus effect (the newest Stage
 * heading), and carries `data-ceremony` and `data-ceremony-motion`.
 *
 * Crypto boundary (R14.6): this module imports no `@/lib/crypto`. Every string
 * comes from the copy modules (R15.1).
 */

import { useContext, useEffect } from "react";
import "@/components/ceremony/scene/tokens.css";
import { SceneShell } from "@/components/ceremony/scene/SceneShell";
import { SoundSlotContext } from "@/components/ceremony/scene/SoundSlotContext";
import { CeremonyRoot } from "@/components/ceremony/CeremonyRoot";
import { MotionProvider } from "@/components/ceremony/motion";
import { SkipProvider } from "@/components/ceremony/skip";
import { useSealBreak, type SealController } from "@/components/ceremony/seal/useSealBreak";
import { browserTimeZone } from "@/components/ui/letter-date";
import { LIVE_COPY } from "@/components/live/copy";
import liveStyles from "@/components/live/live.module.css";
import { StepTrack } from "@/components/live/stepper/StepTrack";
import { CEREMONY_COPY } from "@/components/ceremony/copy";
import type { OpeningFlow as OpeningFlowHandle } from "./useOpeningFlow";
import { RecallStep } from "./RecallStep";
import { REVEAL_COPY } from "./copy";
import { letterTrackStep } from "./letter-track";
import { Reveal } from "./Reveal";
import { FlowError, type FlowErrorKind } from "./FlowError";
import type { FlowState, OpenFailedKind } from "./opening-machine";
import styles from "./reveal.module.css";

export type CeremonyFlowProps = {
  /** The flow from `useOpeningFlow`, owned by `OpeningFlow`. */
  flow: OpeningFlowHandle;
  /** The letter's public ID, for the reveal. */
  letterId: string;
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

/** The plain Scene, with the Top_Bar's Calm and sound controls, around the region. */
export function CeremonyFlow({ flow, letterId }: CeremonyFlowProps) {
  return (
    <SceneShell variant="plain" demo={false} controls="calm" sound>
      <div className={liveStyles.letterColumn}>
        <CeremonyRegion flow={flow} letterId={letterId} />
      </div>
    </SceneShell>
  );
}

/** The Ceremony region: the step track and the one view for `state.tag`. */
export function CeremonyRegion({ flow, letterId }: CeremonyFlowProps) {
  const { state } = flow;
  // Tells the plain Scene that this flow has mounted, so its Top_Bar sound slot
  // shows (SoundSlotContext). Outside a plain Scene the default does nothing.
  const reportSoundSlot = useContext(SoundSlotContext);
  useEffect(() => {
    reportSoundSlot();
  }, [reportSoundSlot]);

  // The Seal_Break controller, passed to Reveal's SealBreak. Its ADVANCE and
  // SHOW_ALL go through the flow.
  const seal = useSealBreak({ onAdvance: flow.advance, onShowAll: flow.showAll });

  const step = letterTrackStep(state.tag);
  return (
    <MotionProvider>
      <SkipProvider>
        <CeremonyRoot
          state={state}
          personaName={LIVE_COPY.regionLabel}
          className={styles.flow}
          controls="host"
        >
          {step !== null ? (
            <StepTrack
              steps={REVEAL_COPY.letterTrackSteps}
              current={step}
              label={CEREMONY_COPY.stepsLabel}
              phoneTemplate={CEREMONY_COPY.stepTrackPhone}
            />
          ) : null}
          <div className={styles.view}>{selectView(state, flow, letterId, seal)}</div>
        </CeremonyRoot>
      </SkipProvider>
    </MotionProvider>
  );
}

/**
 * The sealing instant and zone for the recall counter's "sealed on" day:
 * the letter names its sealing day in the browser's zone.
 */
function writtenOnFor(sealedAt: string): { sealedAt: string; timeZone: string } {
  return { sealedAt, timeZone: browserTimeZone() };
}

/** Render the one view that belongs to the current `state.tag`. */
function selectView(
  state: FlowState,
  flow: OpeningFlowHandle,
  letterId: string,
  seal: SealController,
): React.ReactNode {
  switch (state.tag) {
    case "recall":
      // One RecallStep for recall, submitting and submit_failed, with the same
      // key, so the pager (and its question index) stays mounted across a failed
      // post.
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
      return (
        <Reveal
          opened={state.opened}
          record={state.record}
          letterId={letterId}
          stage={state.stage}
          onAdvance={flow.advance}
          onShowAll={flow.showAll}
          seal={seal}
        />
      );

    case "not_placed":
      return <FlowError kind="letterNotFound" onRetry={flow.retry} />;

    case "unreachable":
      return <FlowError kind="unreachable" onRetry={flow.retry} />;

    case "verification_failed":
      return <FlowError kind="verificationFailed" onRetry={flow.retry} />;

    case "open_failed":
      return <FlowError kind={OPEN_FAILED_KIND[state.kind]} onRetry={flow.retry} />;

    default:
      // Still sealed, Unlock and the steps between them are drawn by
      // OpeningFlow in the new look.
      return null;
  }
}
