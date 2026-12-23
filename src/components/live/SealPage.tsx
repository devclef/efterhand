"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import "@/components/ceremony/scene/tokens.css";
import { useFigures, type FiguresState } from "@/components/reveal/figures-api";
import type { LoadedFigures } from "@/lib/figures";

import { sealApi, type SealApi } from "./api";
import { sealFiguresFrom } from "./catalogue-list";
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
import { sealingTimeZone } from "./real-opening";
import type { WriteDraftEvent } from "./write-draft";
import {
  INITIAL_TOUCHED,
  markAttempted,
  markTouched,
  type TouchedState,
} from "./touched";
import { figureLimit } from "./form";
import { hasUnsavedWriting, useLeaveGuard } from "./seal-step/leave-guard";
import { LiveStepper, type StepView } from "./stepper/LiveStepper";
import {
  initialStepperState,
  reduceStepper,
  stepName,
  type StepperStep,
} from "./stepper/live-steps";
import { localDayKey } from "@/components/ui/letter-date";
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

/** How the write form is shown for one stepper step (spec 09, D2). */
interface WriteNav {
  section?: WriteSection;
  /** False when the page holds the step heading (every step but Seal). */
  sealHeading?: boolean;
  onNext?: () => void;
  onBack?: () => void;
}

/**
 * The Seal_Page at `/seal`: the write step, the sealing flow and the result views.
 * The page owns useSealFlow; WriteForm stays presentational and reports its
 * draft up. The crypto module loads on mount (useCryptoModule); the two presses
 * stay disabled until it has (R15.3). The page root carries
 * `data-live-step={state.tag}` for the QA agent.
 *
 * It runs inside the Live_Stepper (spec 09, D2), one step per screen.
 */
export function SealPage({ rpId, appOrigin, deps }: SealPageProps) {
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
    "write",
    initialStepperState,
  );
  const writeDraft = stepper.draft;
  const dispatchDraft = useCallback(
    (event: WriteDraftEvent) => dispatchStepper({ type: "DRAFT", event }),
    [],
  );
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

  // The figures the seal uses. Until the Create_Press they are the response's
  // figures, or none when the response is not ready. The Create_Press freezes
  // them in `pressedFigures`, so a response that arrives after the press never
  // changes the seal (spec 11, X2.6).
  const [pressedFigures, setPressedFigures] = useState<LoadedFigures | null>(null);
  const liveFigures: LoadedFigures = figuresReady ? sealFigures.figures : NO_FIGURES;
  const sealedFigures = pressedFigures ?? liveFigures;
  // The opening date (held here, so Try again keeps it) and the
  // zone it opens in. The zone falls back to UTC when the browser's is unknown.
  const [opensOn, setOpensOn] = useState<string | null>(null);
  // Which fields the writer has touched, and whether they tried to seal. Held
  // here so the messages survive the failed and cannot_lock screens (spec 09, A4.4).
  const [touched, setTouched] = useState<TouchedState>(INITIAL_TOUCHED);
  const onTouch = useCallback(
    (field: string) => setTouched((prev) => markTouched(prev, field)),
    [],
  );
  const onAttempt = useCallback(() => setTouched(markAttempted), []);
  const timeZone = useMemo(() => sealingTimeZone(), []);
  const draft: SealDraft = useMemo(
    () => ({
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
    [writeDraft.text, writeDraft.metricIds, writeDraft.questions, writeDraft.answers, writeDraft.selfReported, writeDraft.backupCardTicked, sealedFigures, opensOn, timeZone],
  );

  const flow = useSealFlow(sealDeps, draft);
  const { state } = flow;
  const flowCreatePress = flow.onCreatePress;

  // Until the seal is stored, the draft is held only in this page, on every
  // step and failure screen, so the browser asks before it is lost.
  useLeaveGuard(state.tag !== "sealed" && hasUnsavedWriting(writeDraft));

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

  // Once the seal is stored, the draft is dropped from the stepper state, Back
  // is no longer offered (spec 09, D2.3) and the stepper moves to Keep.
  useEffect(() => {
    if (state.tag === "sealed" && !stepper.sealed) {
      dispatchStepper({ type: "SEALED" });
      dispatchStepper({ type: "GOTO", step: "sealed" });
    }
  }, [state.tag, stepper.sealed]);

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
      <LiveStepper
        state={stepper}
        dispatch={dispatchStepper}
        renderStep={renderStep}
      />
    </div>
  );

  /**
   * One stepper step: its heading, then its content. Most steps hold their own
   * h1 (see ownsHeading); the others get stepHeading's, so each step has exactly
   * one h1.
   */
  function renderStep(view: StepView) {
    return (
      <>
        {ownsHeading(view.step, state.tag) ? null : stepHeading(view.step)}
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
      return (
        <SealedView
          state={state}
          appOrigin={appOrigin}
          nowMs={deps?.nowMs ?? Date.now}
          getBackupKeyText={flow.getBackupKeyText}
        />
      );
    }
    if (FAILURE_TAGS.has(state.tag)) return failureScreen();
    const section: WriteSection = view.step === "write" ? "write" : "seal";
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
        sealingDay={localDayKey((deps?.nowMs ?? Date.now)(), timeZone.timeZone)}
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
        onBackupChoice={(choice) =>
          dispatchDraft({ type: "BACKUP_CHOICE_CHANGED", choice })
        }
        onCreatePress={onCreatePress}
        onConfirmPress={flow.onConfirmPress}
        onBackupStart={onBackupOnlyStart}
        realDate={{
          value: opensOn,
          min: earliestOpeningDate((deps?.nowMs ?? Date.now)(), timeZone.timeZone),
          timeZoneFallback: timeZone.fallback,
          onChange: setOpensOn,
        }}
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
 * Whether the step's content already holds its own heading, so the
 * temporary page h1 is not drawn. The Write desk, every seal form state and the
 * screens with their own title (Keep, cannot_lock, cancelled, fallback_key) do.
 * Only `failed` has no title of its own and keeps the temporary "Press the seal" h1.
 */
function ownsHeading(step: StepperStep, tag: string): boolean {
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
 * The step's name in an h1 that takes focus when the step opens, for the one
 * screen with no title of its own (see ownsHeading). It sits on the desk.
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
