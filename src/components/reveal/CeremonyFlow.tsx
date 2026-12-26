"use client";

/**
 * The part of the Opening_Flow after the key: Remember and the Reveal, both in
 * the spec 22 look.
 *
 * `OpeningFlow` owns the flow hook and loads this module with a dynamic
 * `import()` only when one of these states is due (spec 22, design.md "Moving
 * over without breaking main"). So Still sealed, Unlock and the errors never
 * load this code, and the first load of `/l/[id]` does not carry it.
 *
 * View per tag, in `CeremonyFlow`:
 * - `recall` / `submitting` / `submit_failed` -> `open/Remember`, on its own
 *   new-look `Page` (`data-look="22"`). One element with one key for all three
 *   states, so the question index and the typed numbers survive a failed post.
 *   `recall` breaks the seal with `flow.submit`; `submit_failed` with
 *   `flow.retryPost`, which posts the same stored bytes again (R8.7, R8.9).
 * - `reveal` -> `open/Reveal` (`data-look="22"`). The seal breaks once
 *   (requirements R11.1): the wax parts as the Reveal first mounts after the
 *   record is stored. The mount then moves the reducer to its last stage, so a
 *   Reveal that mounts again for the same opening (the page drawn again from a
 *   finished opening) draws the wax already parted, with no motion.
 * - every other tag, the errors included -> nothing. `OpeningFlow` draws those
 *   screens itself.
 *
 * `CeremonyRegion` is the old reveal (Scene stages and SealBreak). The page no
 * longer reaches it; the ceremony tests render it directly and keep it until
 * the old look is deleted (spec 22 tasks 25 and 26).
 *
 * Crypto boundary (R14.6): this module imports no `@/lib/crypto`. Every string
 * comes from the copy modules (R15.1).
 */

import { useContext, useEffect, useState } from "react";
import "@/components/ceremony/scene/tokens.css";
import { SoundSlotContext } from "@/components/ceremony/scene/SoundSlotContext";
import { CeremonyRoot } from "@/components/ceremony/CeremonyRoot";
import { MotionProvider } from "@/components/ceremony/motion";
import { SkipProvider } from "@/components/ceremony/skip";
import { useSealBreak, type SealController } from "@/components/ceremony/seal/useSealBreak";
import { browserTimeZone } from "@/components/ui/letter-date";
import { LIVE_COPY } from "@/components/live/copy";
import { StepTrack } from "@/components/live/stepper/StepTrack";
import { CEREMONY_COPY } from "@/components/ceremony/copy";
import type { OpeningFlow as OpeningFlowHandle } from "./useOpeningFlow";
import { RecallStep } from "./RecallStep";
import { REVEAL_COPY } from "./copy";
import { letterTrackStep } from "./letter-track";
import { Reveal } from "./Reveal";
import { Remember } from "@/components/open/Remember";
import { Reveal as OpenReveal } from "@/components/open/Reveal";
import type { FlowState } from "./opening-machine";
import styles from "./reveal.module.css";

export type CeremonyFlowProps = {
  /** The flow from `useOpeningFlow`, owned by `OpeningFlow`. */
  flow: OpeningFlowHandle;
  /** The letter's public ID, for the reveal. */
  letterId: string;
};

/**
 * Remember while the record is not stored yet; after that, the Reveal. Every
 * other tag draws nothing here.
 */
export function CeremonyFlow({ flow }: CeremonyFlowProps) {
  const remember = rememberFor(flow);
  if (remember !== null) return remember;
  if (flow.state.tag !== "reveal") return null;
  return <RevealScreen flow={flow} />;
}

/**
 * The Reveal for the `reveal` state. Whether the break was already seen is
 * read once, as this mounts: the reducer enters `reveal` at stage 1 and only
 * this mount moves it on, so a later stage means the wax has parted before.
 * The move happens after the first paint and does not change this mount's
 * reading, so the parting that has started runs to its end.
 */
function RevealScreen({ flow }: { flow: OpeningFlowHandle }) {
  const state = flow.state as Extract<FlowState, { tag: "reveal" }>;
  const [breakSeen] = useState(() => state.stage > 1);
  const { showAll } = flow;
  useEffect(() => {
    if (!breakSeen) showAll();
  }, [breakSeen, showAll]);
  return (
    <OpenReveal
      opened={state.opened}
      record={state.record}
      wax={flow.look?.wax ?? null}
      breakSeen={breakSeen}
      focusOnMount={!breakSeen}
    />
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
 * Remember for `recall`, `submitting` and `submit_failed`, or null otherwise.
 * The same element type and key in all three, so React keeps its state.
 */
function rememberFor(flow: OpeningFlowHandle): React.ReactNode {
  const { state } = flow;
  if (state.tag !== "recall" && state.tag !== "submitting" && state.tag !== "submit_failed") {
    return null;
  }
  return (
    <Remember
      key="remember"
      opened={state.opened}
      drafts={state.drafts}
      invalid={state.tag === "recall" ? state.invalid : []}
      submitting={state.tag === "submitting"}
      failed={state.tag === "submit_failed"}
      onEdit={flow.editDraft}
      onToggleNoAnswer={flow.toggleNoAnswer}
      onSubmit={state.tag === "submit_failed" ? flow.retryPost : flow.submit}
      writtenOn={writtenOnFor(state.opened.header.sealedAt)}
      wax={flow.look?.wax ?? null}
    />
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

    default:
      // Still sealed, Unlock, the steps between them and the errors are drawn
      // by OpeningFlow in the new look.
      return null;
  }
}
