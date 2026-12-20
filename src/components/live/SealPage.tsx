"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import Link from "next/link";

import "@/components/ceremony/scene/tokens.css";
import { StageReportContext } from "@/components/ceremony/stage-context";
import type { Stage } from "@/components/ceremony/stages";
import { useFigures, type FiguresState } from "@/components/reveal/figures-api";
import type { LoadedFigures } from "@/lib/figures";

import { realLetterSealApi, realSealApi, type SealApi } from "./api";
import { sealFiguresFrom } from "./catalogue-list";
import { LIVE_COPY } from "./copy";
import { BackupFallback, type BackupFallbackOrigin } from "./BackupFallback";
import styles from "./live.module.css";
import { SealedView } from "./SealedView";
import { SealFailure } from "./SealFailure";
import type { AuthenticatorPort, SealDeps, SealDraft } from "./seal-runner";
import { useCryptoModule } from "./useCryptoModule";
import { useSealFlow } from "./useSealFlow";
import { WriteForm, type WriteSection } from "./WriteForm";
import type { FigureDetail } from "./FigurePicker";
import { usePrfHint } from "./prf-hint";
import { resolveTimeZone } from "./real-opening";
import type { WriteDraftEvent } from "./write-draft";
import {
  INITIAL_TOUCHED,
  markAttempted,
  markTouched,
  type TouchedState,
} from "./touched";
import { figureLimit } from "./form";
import {
  simulatedChoice,
  simulatedToggleEvent,
  IGNORE_CHOICE,
} from "./seal-step/simulated-mode";
import { LiveStepper, type StepView } from "./stepper/LiveStepper";
import { LiveWaitStep } from "./stepper/LiveWaitStep";
import {
  initialStepperState,
  reduceStepper,
  stepName,
  type StepperStep,
} from "./stepper/live-steps";
import { browserTimeZone } from "@/components/ui/letter-date";
import { earliestOpeningDate } from "@/lib/seal-format";

/** Figures used when the request has not resolved. Sealing is blocked then. */
const NO_FIGURES: LoadedFigures = { fixture: false, series: new Map() };

/**
 * The value and source of each official figure in a ready response, keyed by
 * metric id, in the response's (catalogue) order. The value is the string the
 * response carries, unchanged. A self-reported figure has no source_url, so it
 * gets no entry and the picker shows it without a value.
 */
function figureDetailsFrom(state: FiguresState): ReadonlyMap<string, FigureDetail> {
  const details = new Map<string, FigureDetail>();
  if (state.status !== "ready") return details;
  for (const entry of state.figures.series) {
    const figure = entry.figure;
    if (figure === null || figure.kind !== "official") continue;
    details.set(entry.metric.id, {
      value: figure.value,
      sourceName: figure.source,
      seriesId: figure.series_id,
      sourceUrl: figure.source_url,
      retrievedAt: figure.retrieved_at,
      period: figure.period,
      unit: figure.unit,
      region: figure.region,
    });
  }
  return details;
}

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

/**
 * Which sealing mode the page runs in. `demo` is the Live_Letter Seal_Page at
 * `/demo/live`. `real` is the Real_Seal_Page at `/seal` (spec 08, task 22).
 * The two run the same Sealing_Flow steps in the same order; only the routes
 * differ.
 */
export type SealPageMode = "demo" | "real";

/**
 * The seal API for a mode. An injected `deps.api` always wins. Otherwise demo
 * mode uses `realSealApi` (the Live_Letter routes) and real mode uses
 * `realLetterSealApi` (the Real_Letter routes), so a real seal never posts to a
 * demo route.
 */
export function sealApiFor(mode: SealPageMode, injected?: SealApi): SealApi {
  if (injected) return injected;
  return mode === "real" ? realLetterSealApi : realSealApi;
}

export interface SealPageProps {
  /** The passkey relying-party ID (RP_ID), read at request time by the page. */
  rpId: string;
  /** The app origin (APP_ORIGIN) without a trailing slash. */
  appOrigin: string;
  /** `demo` (default) for `/demo/live`; `real` for `/seal`. */
  mode?: SealPageMode;
  /**
   * True only on `/demo/live`. It shows the rehearsal line under the Write
   * heading and beside the Wait countdown (spec 11, L4).
   */
  rehearsal?: boolean;
  /**
   * The one injection point for the port, routes, figures and clock (R11.5).
   * Any field left out falls back to the real default: the loaded crypto
   * module's `browserAuthenticatorPort`, the mode's seal API, `DEMO_FIGURES` and
   * `Date.now`.
   */
  deps?: Partial<SealPageDeps>;
}

/** How the write form is shown for one stepper step (spec 09, D2). */
interface WriteNav {
  section?: WriteSection;
  /** False when the page holds the step heading (every step but Seal). */
  sealHeading?: boolean;
  onNext?: () => void;
  onBack?: () => void;
}

/**
 * The live Seal_Page: the write step, the sealing flow and the result views.
 * The page owns useSealFlow; WriteForm stays presentational and reports its
 * draft up. The crypto module loads on mount (useCryptoModule); the two presses
 * stay disabled until it has (R15.3). The page root carries
 * `data-live-step={state.tag}` for the QA agent.
 *
 * Demo mode (`/demo/live`) runs inside the Live_Stepper (spec 09, D2). Real
 * mode (`/seal`) keeps the single form.
 */
export function SealPage({ rpId, appOrigin, mode = "demo", rehearsal = false, deps }: SealPageProps) {
  const crypto = useCryptoModule();
  const prfHint = usePrfHint();
  const figuresState = useFigures(deps?.fetchFigures);
  const sealFigures = useMemo(() => sealFiguresFrom(figuresState), [figuresState]);
  const figureDetails = useMemo(() => figureDetailsFrom(figuresState), [figuresState]);
  const figuresReady = sealFigures.status === "ready";
  const pickable = sealFigures.status === "ready" ? sealFigures.pickable : [];
  const figureMax = figureLimit(pickable.length);

  // The letter text, chosen figures and warning tick live in the stepper state,
  // which this page owns. That is the single copy of the draft: the stepper's
  // Back keeps it, and the cancelled, failed and cannot_lock screens and Try
  // again still show it. It is dropped once the seal is stored (SEALED below).
  // No passkey or key material is kept here.
  const [stepper, dispatchStepper] = useReducer(
    reduceStepper,
    mode,
    (initialMode: SealPageMode) => initialStepperState("write", initialMode),
  );
  const writeDraft = stepper.draft;
  const dispatchDraft = useCallback(
    (event: WriteDraftEvent) => dispatchStepper({ type: "DRAFT", event }),
    [],
  );
  // The reveal's Ceremony reports its Stage through StageReportContext. Each
  // report moves the stepper (issue #385): the seal break at marks and seal,
  // and See the receipts at letter, figures and close. The callback is stable,
  // so the Ceremony's report effect runs only when the Stage changes.
  const reportStage = useCallback(
    (stage: Stage) => dispatchStepper({ type: "STAGE", stage }),
    [],
  );

  // Simulated_Mode (spec 20, Part B). Only the demo page can turn it on, and it
  // is off on every mount. The port is made by the loaded crypto module's
  // createSimulatedPort, and only while the mode is on.
  const [simulateOn, setSimulateOn] = useState(false);
  const simulated = mode === "demo" && simulateOn;
  const [simPort, setSimPort] = useState<AuthenticatorPort | null>(null);
  const [simUnavailable, setSimUnavailable] = useState(false);

  useEffect(() => {
    if (!simulated || crypto === null) {
      setSimPort(null);
      return;
    }
    let active = true;
    crypto.createSimulatedPort().then(
      (port) => {
        if (active) setSimPort(port);
      },
      () => {
        if (active) {
          setSimulateOn(false);
          setSimUnavailable(true);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [simulated, crypto]);

  // The port the seal and the in-page unlock use: the Simulated_Port while the
  // mode is on, otherwise the injected or browser port.
  const activePort: AuthenticatorPort | null = simulated
    ? simPort
    : (deps?.port ?? crypto?.browserAuthenticatorPort ?? null);

  // SealDeps for the runner, built once the crypto module is loaded and the
  // active port is ready. Null until then, which keeps the flow's presses
  // disabled. The figures request does not enter this condition (spec 11, X2.1).
  const sealDeps: SealDeps | null = useMemo(() => {
    if (crypto === null || activePort === null) return null;
    return {
      crypto,
      port: activePort,
      api: sealApiFor(mode, deps?.api),
      rpId,
      now: deps?.nowMs ?? Date.now,
    };
  }, [crypto, activePort, deps?.api, deps?.nowMs, rpId, mode]);

  // The figures the seal uses. Until the Create_Press they are the response's
  // figures, or none when the response is not ready. The Create_Press freezes
  // them in `pressedFigures`, so a response that arrives after the press never
  // changes the seal (spec 11, X2.6).
  const [pressedFigures, setPressedFigures] = useState<LoadedFigures | null>(null);
  const liveFigures: LoadedFigures = figuresReady ? sealFigures.figures : NO_FIGURES;
  const sealedFigures = pressedFigures ?? liveFigures;
  // Real mode only: the opening date (held here, so Try again keeps it) and the
  // zone it opens in. The zone falls back to UTC when the browser's is unknown.
  const [opensOn, setOpensOn] = useState<string | null>(null);
  // Which fields the judge has touched, and whether they tried to seal. Held
  // here so the messages survive the failed and cannot_lock screens (spec 09, A4.4).
  const [touched, setTouched] = useState<TouchedState>(INITIAL_TOUCHED);
  const onTouch = useCallback(
    (field: string) => setTouched((prev) => markTouched(prev, field)),
    [],
  );
  const onAttempt = useCallback(() => setTouched(markAttempted), []);
  const timeZone = useMemo(() => resolveTimeZone(browserTimeZone()), []);
  const draft: SealDraft = useMemo(
    () => ({
      text: writeDraft.text,
      metricIds: writeDraft.metricIds,
      questions: writeDraft.questions,
      answers: writeDraft.answers,
      selfReported: writeDraft.selfReported,
      figures: sealedFigures,
      backupCard: writeDraft.backupCardTicked,
      ...(mode === "real" ? { real: { opensOn, timeZone: timeZone.timeZone } } : {}),
    }),
    [writeDraft.text, writeDraft.metricIds, writeDraft.questions, writeDraft.answers, writeDraft.selfReported, writeDraft.backupCardTicked, sealedFigures, mode, opensOn, timeZone],
  );

  const flow = useSealFlow(sealDeps, draft);
  const { state } = flow;
  const flowCreatePress = flow.onCreatePress;

  // The Create_Press is the seal control's press. It freezes the figures as
  // they are on that press. A press the flow refuses (crypto not loaded, or the
  // flow is past the write step) freezes nothing.
  const onCreatePress = useCallback(() => {
    if (crypto !== null && state.tag === "write") {
      setPressedFigures(liveFigures);
    }
    flowCreatePress();
  }, [crypto, state.tag, liveFigures, flowCreatePress]);

  // Where the current fallback_key screen started. Not now returns the Seal
  // step only for the Backup_Only_Start; a cannot_lock fallback is unchanged.
  const [fallbackOrigin, setFallbackOrigin] = useState<BackupFallbackOrigin>("cannot_lock");
  const rootRef = useRef<HTMLDivElement>(null);
  const flowFallbackStart = flow.onFallbackStart;
  const flowBackupOnlyStart = flow.onBackupOnlyStart;
  const flowFallbackDecline = flow.onFallbackDecline;

  const onFallbackStart = useCallback(() => {
    setFallbackOrigin("cannot_lock");
    flowFallbackStart();
  }, [flowFallbackStart]);

  // Backup_Only_Start freezes the figures the way the Create_Press does, once
  // the flow has accepted the start. A refused start freezes nothing.
  const onBackupOnlyStart = useCallback(() => {
    if (!flowBackupOnlyStart()) return;
    setFallbackOrigin("seal_step");
    setPressedFigures(liveFigures);
  }, [flowBackupOnlyStart, liveFigures]);

  // Not now from a Seal_Step fallback drops the frozen figures, so the Seal
  // step seals with the live figures again, and moves focus to the step heading
  // once the frame has painted. A cannot_lock fallback keeps its figures.
  const onFallbackDecline = useCallback(() => {
    const origin = fallbackOrigin;
    flowFallbackDecline();
    if (origin !== "seal_step") return;
    setPressedFigures(null);
    window.requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLElement>("[data-step-heading]")?.focus();
    });
  }, [fallbackOrigin, flowFallbackDecline]);

  // Once the seal is stored, the draft is dropped from the stepper state and
  // Back is no longer offered (spec 09, D2.3). Every mode does this once. In
  // Real_Mode the stepper then moves to the sealed step (Keep). Demo_Mode moves
  // from Seal to Wait through SealedStep instead.
  useEffect(() => {
    if (state.tag === "sealed" && !stepper.sealed) {
      dispatchStepper({ type: "SEALED" });
      if (mode === "real") dispatchStepper({ type: "GOTO", step: "sealed" });
    }
  }, [state.tag, stepper.sealed, mode]);

  return (
    <div
      ref={rootRef}
      data-rp-id={rpId}
      data-app-origin={appOrigin}
      data-seal-mode={mode}
      data-live-step={state.tag}
    >
      {mode === "demo" ? (
        <p className={styles.backToDemo}>
          <Link href="/demo">{LIVE_COPY.backToDemo}</Link>
        </p>
      ) : null}
      <StageReportContext.Provider value={reportStage}>
        <LiveStepper
          state={stepper}
          dispatch={dispatchStepper}
          renderStep={renderStep}
        />
      </StageReportContext.Provider>
    </div>
  );

  /**
   * One stepper step: its heading, then its content. The Write step's h1 is
   * inside its desk, and the Seal step gets a temporary h1 (see stepHeading).
   * Every other step shows the page heading, so each step has exactly one h1.
   * Demo_Mode and Real_Mode pick the heading rule for their own steps.
   */
  function renderStep(view: StepView) {
    // The Seal step's own h1 (SealStep, spec 14 S3.2) is the step's heading
    // while the seal form shows, so the temporary Seal h1 is not rendered.
    const demoSealOwnsHeading =
      view.step === "seal" &&
      (SEAL_FORM_TAGS.has(state.tag) || state.tag === "fallback_key");
    const ownsHeading =
      mode === "real"
        ? realOwnsHeading(view.step, state.tag)
        : demoSealOwnsHeading;
    return (
      <>
        {ownsHeading ? null : stepHeading(view.step)}
        {stepContent(view)}
      </>
    );
  }

  /**
   * The content of one stepper step, in this order: the sealed view once the
   * seal is stored, then the failure and fallback screens, then the write
   * form, which shows the part of the form the step needs.
   */
  function stepContent(view: StepView) {
    if (state.tag === "sealed") {
      if (mode === "real") {
        return (
          <SealedView
            state={state}
            appOrigin={appOrigin}
            nowMs={deps?.nowMs ?? Date.now}
            getBackupKeyText={flow.getBackupKeyText}
            real
          />
        );
      }
      // Wait, Testify and Receipts share one card: the countdown, then the
      // embedded Opening_Flow (spec 09, D5). The seal's own state stays
      // `sealed` for the rest of the page.
      return (
        <SealedStep view={view}>
          <LiveWaitStep
            state={state}
            appOrigin={appOrigin}
            step={view.step}
            advanceTo={view.advanceTo}
            nowMs={deps?.nowMs ?? Date.now}
            getBackupKeyText={flow.getBackupKeyText}
            port={simulated ? (simPort ?? undefined) : deps?.port}
            rehearsal={rehearsal}
            host={view.host}
            simulated={simulated}
          />
        </SealedStep>
      );
    }
    if (FAILURE_TAGS.has(state.tag)) return failureScreen();
    const section: WriteSection = view.step === "write" ? "write" : "seal";
    // The Rehearsal_Line no longer sits under the Write step's action row. It
    // moves under the Fold_Button on the desk (spec 14, W9.3 and task 3).
    return writeForm({
      section,
      sealHeading: view.step === "seal",
      onNext: view.next,
      // Back is offered only before a passkey prompt has started (spec 09, D2.2).
      onBack: view.canGoBack && state.tag === "write" ? view.back : undefined,
    });
  }

  /** The failure and fallback screens: cannot_lock, cancelled, failed, fallback_key. */
  function failureScreen() {
    switch (state.tag) {
      case "cannot_lock":
      case "cancelled":
      case "failed":
        return (
          <SealFailure
            state={state}
            onRetry={flow.onRetry}
            onFallbackStart={onFallbackStart}
            real={mode === "real"}
            simulated={simulated}
          />
        );
      case "fallback_key": {
        // The key is generated on FALLBACK_START, so it is present here. The
        // null guard only covers a state that should never reach this branch.
        const fallbackKeyText = flow.getBackupKeyText();
        if (fallbackKeyText === null) return null;
        return (
          <BackupFallback
            keyText={fallbackKeyText}
            onSealPress={flow.onFallbackSealPress}
            onDecline={onFallbackDecline}
            real={mode === "real"}
            origin={fallbackOrigin}
            focusOnMount={fallbackOrigin === "seal_step"}
          />
        );
      }
    }
    return null;
  }

  /** The write form. `nav` is set only by the stepper, to show one step. */
  function writeForm(nav?: WriteNav) {
    return (
      <WriteForm
        section={nav?.section}
        sealHeading={nav?.sealHeading}
        rehearsal={rehearsal}
        onNext={nav?.onNext}
        onBack={nav?.onBack}
        series={pickable}
        figureDetails={figureDetails}
        figuresStatus={sealFigures.status}
        prfHint={prfHint}
        state={state}
        cryptoLoaded={crypto !== null}
        text={writeDraft.text}
        metricIds={writeDraft.metricIds}
        warningTicked={writeDraft.warningTicked}
        backupCardTicked={writeDraft.backupCardTicked}
        touched={touched}
        onTouch={onTouch}
        onAttempt={onAttempt}
        onTextChange={(text) => dispatchDraft({ type: "TEXT_CHANGED", text })}
        questions={writeDraft.questions}
        answers={writeDraft.answers}
        onAnswerChange={(index, text) =>
          dispatchDraft({ type: "ANSWER_CHANGED", index, text })
        }
        onQuestionChange={(index, text) =>
          dispatchDraft({ type: "QUESTION_CHANGED", index, text })
        }
        onQuestionAdd={(text) =>
          dispatchDraft({ type: "QUESTION_ADDED", text })
        }
        onQuestionRemove={(index) =>
          dispatchDraft({ type: "QUESTION_REMOVED", index })
        }
        onOccasionApplied={(text, questions) =>
          dispatchDraft({ type: "OCCASION_APPLIED", text, questions })
        }
        selfReported={writeDraft.selfReported}
        onSelfReportedAdd={() => dispatchDraft({ type: "SELF_REPORTED_ADDED" })}
        onSelfReportedChange={(index, field, text) =>
          dispatchDraft({ type: "SELF_REPORTED_CHANGED", index, field, text })
        }
        onSelfReportedRemove={(index) =>
          dispatchDraft({ type: "SELF_REPORTED_REMOVED", index })
        }
        onOwnNumberChange={(field, text, sealingDay) =>
          dispatchDraft({
            type: "OWN_NUMBER_CHANGED",
            field,
            text,
            sealingDay,
          })
        }
        onToggleFigure={(metricId) =>
          dispatchDraft({ type: "FIGURE_TOGGLED", metricId, limit: figureMax })
        }
        onWarningChange={(ticked) =>
          dispatchDraft({ type: "WARNING_CHANGED", ticked })
        }
        onBackupCardChange={(ticked) =>
          dispatchDraft({ type: "BACKUP_CARD_CHANGED", ticked })
        }
        backupChoice={writeDraft.backupChoice}
        onBackupChoice={(choice) => {
          // While Simulated_Mode is on, a change other than "card" is dropped.
          const next = simulatedChoice(simulated, choice);
          if (next === IGNORE_CHOICE) return;
          dispatchDraft({ type: "BACKUP_CHOICE_CHANGED", choice: next });
        }}
        onCreatePress={onCreatePress}
        onConfirmPress={flow.onConfirmPress}
        onBackupStart={onBackupOnlyStart}
        simulate={
          mode === "demo"
            ? {
                on: simulated,
                disabled: state.tag !== "write",
                unavailable: simUnavailable,
                onChange: (on: boolean) => {
                  // Turning it on selects the backup card through the same
                  // draft event as a hand pick (Requirement 12.1). Turning it
                  // off changes no draft value.
                  setSimulateOn(on);
                  if (on) setSimUnavailable(false);
                  const event = simulatedToggleEvent(on);
                  if (event !== null) dispatchDraft(event);
                },
              }
            : undefined
        }
        realDate={
          mode === "real"
            ? {
                value: opensOn,
                min: earliestOpeningDate((deps?.nowMs ?? Date.now)(), timeZone.timeZone),
                timeZoneFallback: timeZone.fallback,
                onChange: setOpensOn,
              }
            : undefined
        }
      />
    );
  }
}

/** The seal states that render the Seal step form (WriteForm section seal). */
const SEAL_FORM_TAGS: ReadonlySet<string> = new Set([
  "write",
  "creating",
  "created",
  "confirming",
  "preparing",
  "sealing",
]);

/** The seal states that replace the step content with a failure or fallback screen. */
const FAILURE_TAGS: ReadonlySet<string> = new Set([
  "cannot_lock",
  "cancelled",
  "failed",
  "fallback_key",
]);

/**
 * Real_Mode: whether the step's content already holds its own heading, so the
 * temporary page h1 is not drawn. The Write desk, every seal form state and the
 * screens with their own title (Keep, cannot_lock, cancelled, fallback_key) do.
 * Only `failed` has no title of its own and keeps the temporary "Press the seal" h1.
 */
function realOwnsHeading(step: StepperStep, tag: string): boolean {
  return (
    step === "write" ||
    SEAL_FORM_TAGS.has(tag) ||
    tag === "sealed" ||
    tag === "cannot_lock" ||
    tag === "cancelled" ||
    tag === "fallback_key"
  );
}

/**
 * The one h1 of a demo step. The Write step's h1 is the desk's StepHeader
 * (spec 14, W2.3), so it has none here. The Seal step holds its step name in a
 * temporary h1 that takes focus when the step opens. The other steps hold the
 * page's liveHeading.
 */
function stepHeading(step: StepperStep): ReactNode {
  if (step === "write") return null;
  if (step === "wait") {
    // Wait's one heading is the page h1, focusable so the stepper can move
    // focus to it on a step change (issue #710, A5).
    return (
      <h1 className={styles.liveHeading} data-step-heading="" tabIndex={-1}>
        {LIVE_COPY.liveHeading}
      </h1>
    );
  }
  if (step === "seal") {
    return (
      <h1
        className={`${styles.liveHeading} ${styles.cardHeading}`}
        data-step-heading=""
        tabIndex={-1}
      >
        {stepName(step)}
      </h1>
    );
  }
  return <h1 className={styles.liveHeading}>{LIVE_COPY.liveHeading}</h1>;
}

/**
 * Moves the stepper from Seal to Wait once the seal is stored (spec 09, D2.2).
 * It runs the advance only while the step is still Seal, so the visitor is
 * never moved past Wait. The sealed content renders as the children.
 */
function SealedStep({ view, children }: { view: StepView; children: ReactNode }) {
  const { step, advanceTo } = view;
  useEffect(() => {
    if (step === "seal") advanceTo("wait");
  }, [step, advanceTo]);
  return <>{children}</>;
}
