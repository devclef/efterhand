"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";

import { SceneShell } from "@/components/ceremony/scene/SceneShell";
import "@/components/ceremony/scene/tokens.css";
import { useFigures } from "@/components/reveal/figures-api";
import type { HeaderWordmark } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { BackupOnlyScreen } from "@/components/write/BackupOnlyScreen";
import { CannotLockScreen } from "@/components/write/CannotLockScreen";
import { ConfirmScreen } from "@/components/write/ConfirmScreen";
import { HOME, pressWordmark } from "@/components/write/leaving";
import { letterNameToSeal } from "@/components/write/letter-name";
import { hasAnythingTyped, INITIAL_PROMPT_MEMORY, type PromptMemory } from "@/components/write/letter-rules";
import { LetterScreen } from "@/components/write/LetterScreen";
import { NumbersScreen } from "@/components/write/NumbersScreen";
import { defaultOpening } from "@/components/write/opening-steps";
import { QuestionsScreen } from "@/components/write/QuestionsScreen";
import { backupChoiceFor, backupPlan, sealProblem } from "@/components/write/seal-rules";
import { SealedScreen } from "@/components/write/SealedScreen";
import { SealScreen, type SealStage } from "@/components/write/SealScreen";
import { startsWithExistingPasskey } from "@/components/write/starting-passkey";
import { useLeaving } from "@/components/write/use-leaving";
import type { WaxColour } from "@/components/wax/params";
import type { LoadedFigures } from "@/lib/figures";

import { sealApi, type SealApi } from "./api";
import { sealFiguresFrom } from "./catalogue-list";
import styles from "./live.module.css";
import { SealFailure } from "./SealFailure";
import { useLeaveGuard } from "./seal-step/leave-guard";
import type { FallbackOrigin, SealState } from "./seal-machine";
import type { AuthenticatorPort, SealDeps, SealDraft } from "./seal-runner";
import { useCryptoModule } from "./useCryptoModule";
import { useSealFlow } from "./useSealFlow";
import { sealingTimeZone } from "./real-opening";
import type { WriteDraftEvent } from "./write-draft";
import { LiveStepper } from "./stepper/LiveStepper";
import {
  initialStepperState,
  isWritingStep,
  reduceStepper,
  stepName,
  type StepperStep,
  type WritingStep,
} from "./stepper/live-steps";
import { startStep } from "./stepper/step-start";
import { localDayKey } from "@/components/ui/letter-date";

/** Figures used when the request has not resolved. Sealing is blocked then. */
const NO_FIGURES: LoadedFigures = { fixture: false, series: new Map() };

/**
 * The injectable parts of the flow (R11.5): the browser port, the routes, the
 * figures request and the clock. The QA stub passes its own port, api and
 * nowMs. The default port is the crypto module's own
 * `browserAuthenticatorPort`, taken from the dynamically loaded module so this
 * file never statically imports `@/lib/crypto` (the component import boundary
 * forbids that).
 *
 * The figures come only from GET /api/figures (issue #202). There is no bundled
 * fallback: `fetchFigures` replaces the browser `fetch` for that one request.
 */
export interface SealPageDeps {
  port: AuthenticatorPort;
  api: SealApi;
  fetchFigures?: typeof fetch;
  nowMs: () => number;
}

export interface SealPageProps {
  /** The passkey relying-party ID (RP_ID), read at request time by the page. */
  rpId: string;
  /** The app origin (APP_ORIGIN) without a trailing slash. */
  appOrigin: string;
  /**
   * The one injection point for the port, routes, figures and clock (R11.5).
   * Any field left out falls back to the real default: the loaded crypto
   * module's `browserAuthenticatorPort`, `sealApi`, the browser's `fetch` and
   * `Date.now`.
   */
  deps?: Partial<SealPageDeps>;
}

/**
 * The Seal_Page at `/seal`: the writing screens, the sealing flow and the result
 * views. The page owns useSealFlow, the draft and everything else that lasts
 * from one screen to the next; the screens report up. The crypto module loads
 * on mount (useCryptoModule); the two presses stay disabled until it has
 * (R15.3). The page root carries `data-live-step={state.tag}` for the QA agent.
 *
 * Letter, Questions, Numbers, Seal, Confirm, This device cannot lock, Backup key
 * only and Sealed are whole pages of the new look (spec 22), each with its own
 * header and `main`. The cancelled and failed screens still sit in the
 * Live_Stepper on the Scene shell. All state is above that switch.
 */
export function SealPage({ rpId, appOrigin, deps }: SealPageProps) {
  const crypto = useCryptoModule();
  const figuresState = useFigures(deps?.fetchFigures);
  const sealFigures = useMemo(() => sealFiguresFrom(figuresState), [figuresState]);
  const figuresReady = sealFigures.status === "ready";

  // The letter text, chosen figures and warning tick live in the stepper state,
  // which this page owns. That is the single copy of the draft: the stepper's
  // Back keeps it, and the cancelled, failed and cannot_lock screens and Try
  // again still show it. It is dropped once the seal is stored (SEALED below).
  // No passkey or key material is kept here.
  const [stepper, dispatchStepper] = useReducer(
    reduceStepper,
    "letter",
    initialStepperState,
  );
  const writeDraft = stepper.draft;
  const dispatchDraft = useCallback(
    (event: WriteDraftEvent) => dispatchStepper({ type: "DRAFT", event }),
    [],
  );
  // What the last prompt did on Letter, which Questions reads too. Memory only.
  const [promptMemory, setPromptMemory] = useState<PromptMemory>(INITIAL_PROMPT_MEMORY);
  // The port the seal uses: the injected one, or the crypto module's own.
  const activePort: AuthenticatorPort | null =
    deps?.port ?? crypto?.browserAuthenticatorPort ?? null;

  // SealDeps for the runner, built once the crypto module is loaded and the
  // active port is ready. Null until then, which keeps the flow's presses
  // disabled. The figures request does not enter this condition (spec 11, X2.1).
  const sealDeps: SealDeps | null = useMemo(() => {
    if (crypto === null || activePort === null) return null;
    return {
      crypto,
      port: activePort,
      api: deps?.api ?? sealApi,
      rpId,
      now: deps?.nowMs ?? Date.now,
    };
  }, [crypto, activePort, deps?.api, deps?.nowMs, rpId]);

  // The figures the seal uses. Until a press they are the response's figures, or
  // none when the response is not ready. The press freezes them in
  // `pressedFigures`, so a response that arrives after it never changes the seal
  // (spec 11, X2.6). Try again lets go of them.
  const [pressedFigures, setPressedFigures] = useState<LoadedFigures | null>(null);
  const liveFigures: LoadedFigures = figuresReady ? sealFigures.figures : NO_FIGURES;
  const sealedFigures = pressedFigures ?? liveFigures;
  // What the writer picks on Seal. Held here, so it survives a failure, Try
  // again and Back. The zone falls back to UTC when the browser's is unknown.
  const nowMs = deps?.nowMs ?? Date.now;
  const timeZone = useMemo(() => sealingTimeZone(), []);
  const [opensOn, setOpensOn] = useState(() => defaultOpening(nowMs(), timeZone.timeZone));
  const [wax, setWax] = useState<WaxColour>("red");
  const [existingPasskey, setExistingPasskey] = useState(startsWithExistingPasskey);
  const draft: SealDraft = useMemo(
    () => ({
      name: writeDraft.name,
      wax,
      text: writeDraft.text,
      metricIds: writeDraft.metricIds,
      questions: writeDraft.questions,
      answers: writeDraft.answers,
      selfReported: writeDraft.selfReported,
      figures: sealedFigures,
      backupCard: writeDraft.backupCardTicked,
      opensOn,
      timeZone: timeZone.timeZone,
    }),
    [writeDraft.name, writeDraft.text, writeDraft.metricIds, writeDraft.questions, writeDraft.answers, writeDraft.selfReported, writeDraft.backupCardTicked, sealedFigures, wax, opensOn, timeZone],
  );

  const flow = useSealFlow(sealDeps, draft);
  const { state } = flow;
  const { onCreatePress: flowCreatePress, onExistingPress: flowExistingPress, onRetry: flowRetry } = flow;
  const stage = sealStage(state);
  /** What the page shows. The failure screens are named after their state. */
  const screen =
    stepper.step !== "seal" || stage !== null
      ? stepper.step
      : state.tag === "created"
        ? "confirm"
        : state.tag;
  const oldLook = FAILURE_TAGS.has(screen);

  // Until the seal is stored, the draft is held only in this page, on every
  // step and failure screen, so leaving asks before it is lost. Called once,
  // here: the extra history entry it holds must outlive every screen.
  const leaving = useLeaving(
    state.tag !== "sealed" && hasAnythingTyped(writeDraft),
    oldLook,
  );

  // A stored letter's backup key is only in this page. Sealed has its own guard,
  // which goes on in the same commit that takes this one off.
  const keyAtRisk =
    state.tag === "sealed" &&
    state.factors !== "passkey" &&
    stepper.step === "seal" &&
    flow.getBackupKeyText() !== null;
  useLeaveGuard(keyAtRisk);

  // Both presses freeze the figures as they are on that press. A press the flow
  // refuses (crypto not loaded, or past the write state) freezes nothing.
  const freezeFigures = useCallback(() => {
    if (crypto !== null && state.tag === "write") setPressedFigures(liveFigures);
  }, [crypto, state.tag, liveFigures]);
  const onCreatePress = useCallback(() => {
    freezeFigures();
    flowCreatePress();
  }, [freezeFigures, flowCreatePress]);
  const onExistingPress = useCallback(() => {
    freezeFigures();
    flowExistingPress();
  }, [freezeFigures, flowExistingPress]);

  // The next press takes the figures of its own moment, not the failed one's.
  const onRetry = useCallback(() => {
    setPressedFigures(null);
    flowRetry();
  }, [flowRetry]);

  const rootRef = useRef<HTMLDivElement>(null);

  // The name the letter was sealed with, for Sealed. Only in this page's memory,
  // and read when the seal is stored, so a name changed after a failure counts.
  const [sealedName, setSealedName] = useState("");

  // Once the seal is stored, the draft is dropped from the stepper state and
  // Back is no longer offered (spec 09, D2.3). The Seal screen stays, with the
  // letter's pattern, until Continue.
  useEffect(() => {
    if (state.tag !== "sealed" || stepper.sealed) return;
    // As the runner named it. An unnamed letter is named for its sealing day.
    setSealedName(letterNameToSeal(writeDraft.name, new Date(state.sealedAt), timeZone.timeZone));
    dispatchStepper({ type: "SEALED" });
  }, [state, stepper.sealed, writeDraft.name, timeZone]);

  // Every new screen starts at its top, with focus on its heading. A page load
  // takes no focus.
  const shownScreen = useRef(screen);
  useLayoutEffect(() => {
    if (shownScreen.current === screen) return;
    shownScreen.current = screen;
    startStep(rootRef.current, window);
  }, [screen]);

  const sealingDay = localDayKey(nowMs(), timeZone.timeZone);

  return (
    // data-seal-mode is fixed. tools/qa/layout-check.mjs and
    // tools/qa/journey-check.mjs read it to tell that the sealing flow is here.
    <div
      ref={rootRef}
      data-rp-id={rpId}
      data-app-origin={appOrigin}
      data-seal-mode="real"
      data-live-step={state.tag}
    >
      {isWritingStep(stepper.step) ? (
        writingScreen(stepper.step)
      ) : screen === "confirm" ? (
        <ConfirmScreen wax={wax} onConfirm={flow.onConfirmPress} leaving={leaving} />
      ) : state.tag === "cannot_lock" && screen === "cannot_lock" ? (
        <CannotLockScreen
          wax={wax}
          passkeyCreated={state.passkeyCreated}
          onFallbackStart={flow.onFallbackStart}
          leaving={leaving}
        />
      ) : state.tag === "fallback_key" && screen === "fallback_key" ? (
        backupOnlyScreen(state.origin)
      ) : stepper.step === "seal" && stage !== null ? (
        sealScreen(stage)
      ) : state.tag === "sealed" ? (
        <SealedScreen
          state={state}
          name={sealedName}
          wax={wax}
          timeZone={timeZone.timeZone}
          appOrigin={appOrigin}
          backupKeyText={flow.getBackupKeyText()}
          leaving={leaving}
        />
      ) : (
        <>
          <SceneShell variant="plain" demo={false} backdrop>
            <LiveStepper
              state={stepper}
              dispatch={dispatchStepper}
              renderStep={renderStep}
            />
          </SceneShell>
          {/* The dialog is in the new look, whose tokens and QA rules start at
              data-look. The old step is not, so it is set only while open. */}
          <div data-look={leaving.dialog.open ? "22" : undefined}>
            <LeaveDialog {...leaving.dialog} />
          </div>
        </>
      )}
    </div>
  );

  /** Letter, Questions or Numbers: a whole page, with its own header and main. */
  function writingScreen(step: WritingStep) {
    const shared = { draft: writeDraft, onDraftChange: dispatchDraft, leaving };
    const next = () => dispatchStepper({ type: "NEXT" });
    const back = () => dispatchStepper({ type: "BACK" });
    switch (step) {
      case "letter":
        return (
          <LetterScreen
            {...shared}
            promptMemory={promptMemory}
            onPromptMemoryChange={setPromptMemory}
            onNext={next}
          />
        );
      case "questions":
        return (
          <QuestionsScreen
            {...shared}
            occasion={promptMemory.occasion}
            figures={sealFigures.status === "ready" ? sealFigures.figures : null}
            sealingDay={sealingDay}
            onOpenNumbers={() => dispatchStepper({ type: "OPEN_NUMBERS" })}
            onBack={back}
            onNext={next}
          />
        );
      case "numbers":
        return (
          <NumbersScreen
            {...shared}
            figures={sealFigures}
            sealingDay={sealingDay}
            onDone={back}
          />
        );
    }
  }

  /** The Seal screen, from the first choice to the stored letter. */
  function sealScreen(shownStage: SealStage) {
    return (
      <SealScreen
        stage={shownStage}
        loaded={crypto !== null}
        problem={shownStage.kind === "ready" ? sealProblem(writeDraft, sealingDay) : ""}
        opensOn={opensOn}
        nowMs={nowMs()}
        zone={timeZone}
        onOpensOnChange={setOpensOn}
        wax={wax}
        onWaxChange={setWax}
        backup={backupPlan(writeDraft.backupChoice)}
        onBackupChange={(plan) =>
          dispatchDraft({ type: "BACKUP_CHOICE_CHANGED", choice: backupChoiceFor(plan) })
        }
        existingPasskey={existingPasskey}
        onExistingPasskeyChange={setExistingPasskey}
        onCreatePress={onCreatePress}
        onExistingPress={onExistingPress}
        onBack={() => dispatchStepper({ type: "BACK" })}
        onContinue={() => dispatchStepper({ type: "NEXT" })}
        leaving={keyAtRisk ? { ...leaving, wordmark: { ...leaving.wordmark, onClick: loadHome } } : leaving}
      />
    );
  }

  /**
   * One screen in the old look: cancelled or failed. Only `failed` has no title of
   * its own, so it gets the step's name as its h1.
   */
  function renderStep() {
    return (
      <>
        {state.tag === "failed" ? stepHeading(stepper.step) : null}
        {failureScreen()}
      </>
    );
  }

  /** The failure screens still in the old look: cancelled and failed. */
  function failureScreen() {
    switch (state.tag) {
      case "cancelled":
      case "failed":
        return <SealFailure state={state} onRetry={onRetry} />;
    }
    return null;
  }

  /** Backup key only: a whole page, after cannot_lock or the old Backup_Only_Start. */
  function backupOnlyScreen(origin: FallbackOrigin) {
    // The key is generated on FALLBACK_START, so it is present here. The null
    // guard only covers a state that should never reach this branch.
    const fallbackKeyText = flow.getBackupKeyText();
    if (fallbackKeyText === null) return null;
    return (
      <BackupOnlyScreen
        keyText={fallbackKeyText}
        onSealPress={flow.onFallbackSealPress}
        onDecline={flow.onFallbackDecline}
        origin={origin}
        leaving={leaving}
      />
    );
  }
}

/** Home by a full page load, so the browser asks while the backup key is not saved. */
const loadHome: HeaderWordmark["onClick"] = (event) =>
  pressWordmark(event, () => window.location.assign(HOME));

/** What the Seal screen shows for a seal state, or null when another screen shows. */
function sealStage(state: SealState): SealStage | null {
  switch (state.tag) {
    case "write":
      return { kind: "ready" };
    case "creating":
    case "using_existing":
    case "confirming":
      return { kind: "waiting" };
    case "preparing":
    case "sealing":
      return { kind: "sealing" };
    case "sealed":
      return { kind: "stored", envelopeHash: state.envelopeHash };
    default:
      return null;
  }
}

/** The seal states whose failure screen is still in the old look. */
const FAILURE_TAGS: ReadonlySet<string> = new Set(["cancelled", "failed"]);

/**
 * The step's name in an h1 that takes focus when the step opens, for the one
 * screen with no title of its own. It sits on the desk.
 */
function stepHeading(step: StepperStep) {
  return (
    <h1
      className={styles.liveHeading}
      data-step-heading=""
      tabIndex={-1}
    >
      {stepName(step)}
    </h1>
  );
}
