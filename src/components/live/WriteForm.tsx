"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { DemoLabel } from "@/components/demo/DemoLabel";
import { KeepGroup } from "@/components/ui/KeepGroup";

import type { PickableSeries } from "./catalogue-list";
import { AuthorQuestions } from "./AuthorQuestions";
import { QuestionSection } from "./desk/QuestionSection";
import { SuggestionPills } from "./desk/SuggestionPills";
import type { WriteCheckInput } from "./desk/write-check";
import { answerProblem, questionRowProblem } from "./author-questions";
import { LETTER_FIELD_ROWS } from "./constants";
import { LIVE_COPY, REAL_COPY } from "./copy";
import { BackupChoice } from "./BackupChoice";
import type { BackupChoiceValue } from "./write-draft";
import { FigurePicker, type FigureDetail } from "./FigurePicker";
import { ReceiptsDisclosure } from "./ReceiptsDisclosure";
import {
  countCodePoints,
  figureLimit,
  validateWrite,
  type WriteMode,
  type WriteProblem,
} from "./form";
import styles from "./live.module.css";
import letterField from "./letter-field.module.css";
import { OccasionPicker } from "./OccasionPicker";
import { OccasionPills } from "./desk/OccasionPills";
import { WriteDesk } from "./desk/WriteDesk";
import { useLocalDay } from "./desk/use-local-day";
import { PressEnvelope } from "./press/PressEnvelope";
import { PRESS_COPY } from "./press/copy";
import {
  applyOccasion,
  applyOccasionQuestions,
  occasionPlaceholder,
  type OccasionDraft,
  type OccasionId,
} from "./occasions";
import { letterFieldHeightPx } from "./phone";
import { type PrfHint } from "./prf-hint";
import { RealDatePicker } from "./RealDatePicker";
import { INITIAL_TOUCHED, showsFieldMessage, type TouchedState } from "./touched";
import type { SealState } from "./seal-machine";
import { SelfReportedRows } from "./SelfReportedRows";
import { StepStatus } from "./StepStatus";
import { SealStep, type SimulateControl } from "./seal-step/SealStep";
import sealStepStyles from "./seal-step/seal-step.module.css";
import type { PressStatusTag } from "./seal-step/press-status";
import {
  DEFAULT_QUESTION,
  emptySelfReportedRow,
  type OwnNumberField,
  type SelfReportedField,
  type SelfReportedRow,
} from "./write-draft";

/**
 * Which part of the write flow a WriteForm renders (spec 09, D2). `all` is the
 * whole form, as on the page before the Live_Stepper. The other three render
 * one step each inside the stepper, with that step's Next or Back control.
 */
export type WriteSection = "all" | "write" | "seal";

export interface WriteFormProps {
  /** The figures the visitor can pick from. */
  series: readonly PickableSeries[];
  /**
   * The state of the figures request (issue #202). Only `ready` shows the
   * picker. `loading` and `failed` never disable Next or the passkey press; they
   * only lower the minimum to one non-empty question (spec 11, X2.1, X2.4).
   * Defaults to `ready` so callers with a list already in hand need not pass it.
   */
  figuresStatus?: "loading" | "ready" | "failed";
  /** The current sealing state, from useSealFlow in the page. */
  state: SealState;
  /** True once useCryptoModule() has loaded the crypto module (R15.3). */
  cryptoLoaded: boolean;
  /** The letter text, held by the page (controlled). */
  text: string;
  /** The chosen figure IDs, held by the page (controlled). */
  metricIds: string[];
  /** The PRF_Hint from usePrfHint in the page. `missing` shows a note; it blocks nothing. */
  prfHint?: PrfHint;
  /** Whether the warning box is ticked, held by the page (controlled). */
  warningTicked: boolean;
  /** Whether the backup key card box is ticked, held by the page (controlled). */
  backupCardTicked: boolean;
  /**
   * Which fields the writer has changed or left, and whether they tried to seal
   * (spec 09, A4.4). A validation message shows only when its field is touched
   * or the seal was attempted. Held by the page. Defaults to nothing touched,
   * so no message shows on first load.
   */
  touched?: TouchedState;
  /** Records that the writer changed or left `field` (see touched.ts). */
  onTouch?: (field: string) => void;
  /** Records that the writer pressed the create or confirm button while it could not act. */
  onAttempt?: () => void;
  /** The visitor typed in the letter. */
  onTextChange: (text: string) => void;
  /**
   * The Author_Question rows, in order (spec 10, C2). Held by the page. Defaults
   * to no rows, so callers without questions need not pass it.
   */
  questions?: readonly string[];
  /** The visitor typed in question row `index`. */
  onQuestionChange?: (index: number, text: string) => void;
  /**
   * The author's answer to each question row, index-aligned with `questions`
   * (spec 15, R7.1). Held by the page.
   */
  answers?: readonly string[];
  /** The visitor typed an answer in question row `index` (spec 15, R7.1). */
  onAnswerChange?: (index: number, text: string) => void;
  /** The visitor added an empty question row. */
  onQuestionAdd?: (text: string) => void;
  /** The visitor removed question row `index`. */
  onQuestionRemove?: (index: number) => void;
  /**
   * The visitor chose an Occasion (L2.2). The page receives the letter text and
   * the question rows the Occasion produced. The choice itself is not passed on.
   */
  onOccasionApplied?: (text: string, questions: string[]) => void;
  /**
   * The visitor's own numbers, in order (spec 08 later-tasks, R26.1). Held by
   * the page. Defaults to no rows.
   */
  selfReported?: readonly SelfReportedRow[];
  /** The visitor added a self-reported row. */
  onSelfReportedAdd?: () => void;
  /** The visitor typed in one field of self-reported row `index`. */
  onSelfReportedChange?: (
    index: number,
    field: SelfReportedField,
    text: string,
  ) => void;
  /** The visitor typed in one own number field, with the sealing day (W12). */
  onOwnNumberChange?: (
    field: OwnNumberField,
    text: string,
    sealingDay: string,
  ) => void;
  /** The visitor removed self-reported row `index`. */
  onSelfReportedRemove?: (index: number) => void;
  /**
   * The sealing day as YYYY-MM-DD, which a self-reported period may not pass.
   * Defaults to today in UTC.
   */
  sealingDay?: string;
  /** The visitor picked or unpicked a figure. */
  onToggleFigure: (metricId: string) => void;
  /** The visitor ticked or unticked the warning box. */
  onWarningChange: (ticked: boolean) => void;
  /** The visitor ticked or unticked the backup key card box. */
  onBackupCardChange: (ticked: boolean) => void;
  /**
   * The Backup_Choice on the Seal step (spec 13, P7). Null until the visitor
   * picks one. Used in the `seal` section; the `all` form keeps the checkboxes.
   */
  backupChoice?: BackupChoiceValue | null;
  /** The visitor picked a Backup_Choice option. */
  onBackupChoice?: (choice: BackupChoiceValue) => void;
  /**
   * Which part to render. Defaults to `all`, the whole form. The stepper passes
   * `write` or `seal` (spec 09, D2; spec 11, L1.6).
   */
  section?: WriteSection;
  /** False when the page holds the step's heading (any step but Seal). Default true. */
  sealHeading?: boolean;
  /**
   * Section mode `write` only: shows the Rehearsal_Line under the Fold_Button.
   * SealPage sets it on /demo/live only.
   */
  rehearsal?: boolean;
  /** Section mode: moves to the next step once this step is valid. */
  onNext?: () => void;
  /** Section mode: moves back one step. Omit where Back is not offered. */
  onBack?: () => void;
  /**
   * Value and source per metric id, from the figures response. Passed to the
   * picker, which shows nothing extra for a figure with no entry.
   */
  figureDetails?: ReadonlyMap<string, FigureDetail>;
  /**
   * Starts the backup-key path. Shown as the first option, beside the passkey
   * press, only when prfHint is `missing`. Omit it and no backup option shows.
   */
  onBackupStart?: () => void;
  /** Demo_Mode only: the Simulate_Control on the Seal step (spec 20, Part B). */
  simulate?: SimulateControl;
  /** The Create_Press: starts the first passkey prompt. */
  onCreatePress: () => void;
  /** The Confirm_Press: starts the second prompt and the seal. */
  onConfirmPress: () => void;
  /**
   * Real_Letter mode only (`/seal`). The opening date picker and the test
   * notice. Absent in demo mode, which shows neither.
   */
  realDate?: {
    value: string | null;
    min: string;
    timeZoneFallback: boolean;
    onChange: (date: string | null) => void;
  };
}

/** Field names used with `touched` and `onTouch`. */
export const TOUCH_FIELDS = {
  letter: "letter",
  questions: "questions",
  figures: "figures",
  warning: "warning",
  date: "date",
  selfReported: "self-reported",
} as const;

/** The message shown for each write problem that the form renders. */
export const PROBLEM_COPY: Partial<Record<WriteProblem, string>> = {
  letter_empty: LIVE_COPY.letterEmpty,
  letter_too_long: LIVE_COPY.letterTooLong,
  nothing_to_testify: LIVE_COPY.nothingToTestify,
  warning_unticked: LIVE_COPY.warningUnticked,
};

/**
 * Whether the create/confirm button may be pressed in this state. `write` needs
 * valid input; `created` needs nothing more; every other state is mid-flow or
 * terminal, so the button stays disabled.
 */
export function buttonLive(
  state: SealState,
  problems: readonly WriteProblem[],
): boolean {
  if (state.tag === "created") return true;
  if (state.tag === "write") return problems.length === 0;
  return false;
}

/**
 * The write step of the live Seal_Page. Holds the form state (letter text,
 * chosen figures, warning checkbox) as React state and reports the draft up to
 * the page. Nothing here reaches the network: typing and picking only update
 * local state (R12.7); the two presses are the page's flow handlers.
 *
 * The create button is disabled until the crypto module has loaded (R15.3) and
 * until the write input is valid. In the `write` state it is labelled "Press
 * the seal with your passkey"; once the passkey is created it becomes "Confirm
 * your passkey" (R15.10). The step line below it is a `role="status"` region
 * (StepStatus).
 *
 * In section mode (spec 09, D2) only the fields of that step render, with the
 * step's Next and Back. The stepper supplies the heading, so the form drops
 * its own heading and the Demo label.
 */
export function WriteForm({
  series,
  figuresStatus = "ready",
  state,
  cryptoLoaded,
  text,
  metricIds,
  prfHint = "none",
  figureDetails,
  onBackupStart,
  simulate,
  warningTicked,
  backupCardTicked,
  touched = INITIAL_TOUCHED,
  onTouch = () => {},
  onAttempt = () => {},
  onTextChange,
  onToggleFigure,
  onWarningChange,
  onBackupCardChange,
  backupChoice = null,
  onBackupChoice = () => {},
  section = "all",
  sealHeading = true,
  rehearsal = false,
  onNext,
  onBack,
  onCreatePress,
  onConfirmPress,
  realDate,
  questions = [],
  onQuestionChange = () => {},
  answers,
  onAnswerChange = () => {},
  onQuestionAdd = () => {},
  onQuestionRemove = () => {},
  onOccasionApplied = () => {},
  selfReported = [],
  onSelfReportedAdd = () => {},
  onSelfReportedChange = () => {},
  onSelfReportedRemove = () => {},
  onOwnNumberChange = () => {},
  sealingDay,
}: WriteFormProps) {
  const letterCount = countCodePoints(text);
  const letterRef = useRef<HTMLTextAreaElement>(null);
  // The visitor's local day for the /demo/live Write step (spec 14, W4.2). It
  // is the UTC day until mount, so the server markup and the first client
  // render agree. /seal ignores it and keeps the UTC day.
  const localDay = useLocalDay();
  // The Occasion last chosen and the rows it applied (L2.2). Memory only: it
  // is never sent, stored, put in the URL or in cookies (L2.5). A fresh form
  // treats the default question as the untouched row, so the first Occasion
  // replaces it. Blank is the default Occasion until the visitor picks another.
  const [occasionMemory, setOccasionMemory] = useState<OccasionDraft | null>(
    null,
  );
  const chosenOccasion: OccasionId = occasionMemory?.occasion ?? "blank";
  // The own number is one row, so the receipt card reads the first row (W12).
  const ownNumberRow: SelfReportedRow =
    selfReported[0] ?? emptySelfReportedRow();
  function chooseOccasion(id: OccasionId) {
    const base: OccasionDraft = occasionMemory ?? {
      text: "",
      questions: [],
      occasion: id,
      appliedStarter: "",
      appliedQuestions: [DEFAULT_QUESTION],
    };
    const next = applyOccasion({ ...base, text, questions: [...questions] }, id);
    setOccasionMemory(next);
    onOccasionApplied(next.text, next.questions);
  }

  // /demo/live (spec 14, W3.3, W3.4): an Occasion changes only the question
  // rows. The letter text is passed through unchanged, so no starter is
  // written into the letter.
  function chooseOccasionQuestions(id: OccasionId) {
    const applied = applyOccasionQuestions(
      {
        questions: [...questions],
        occasion: chosenOccasion,
        appliedQuestions: occasionMemory?.appliedQuestions ?? [
          DEFAULT_QUESTION,
        ],
      },
      id,
    );
    setOccasionMemory({
      text,
      questions: applied.questions,
      occasion: applied.occasion,
      appliedStarter: occasionMemory?.appliedStarter ?? "",
      appliedQuestions: applied.appliedQuestions,
    });
    onOccasionApplied(text, applied.questions);
  }
  const limit = figureLimit(series.length);
  // A real letter (`/seal`) is the one that carries the date picker (spec 08).
  const mode: WriteMode = realDate === undefined ? "demo" : "real";
  // Only the live demo Write step gets the Writing_Column class (spec 11, W1):
  // one column at most 44 rem wide. /seal keeps the plain panel.
  const panelClass =
    mode === "demo" ? `${styles.panel} ${styles.liveWrite}` : styles.panel;
  // The sealing day for the self-reported period rule. On /demo/live it is the
  // visitor's local day (spec 14, W9.4); /seal keeps the UTC day.
  const today =
    sealingDay ??
    (mode === "demo"
      ? localDay.day
      : new Date().toISOString().slice(0, 10));
  // The answers are checked only when the caller passes them: /seal and /demo/live
  // both do, so the press waits for an answer on every question (spec 15, R7.4).
  const problems = validateWrite({
    text,
    metricIds,
    warningTicked,
    backupCardTicked,
    maxFigures: limit,
    questions,
    answers,
    selfReported,
    sealingDay: today,
  });
  const answerRows = answers ?? [];
  const atLimit = metricIds.length >= limit;
  const all = section === "all";
  /** True when this part of the form renders in the current section. */
  const shows = (part: WriteSection) => all || section === part;

  // Grow the letter field with its text, up to half the visual viewport (P9).
  // Past the cap the field scrolls inside itself.
  useLayoutEffect(() => {
    const field = letterRef.current;
    if (field === null) return;
    field.style.height = "auto";
    const viewportHeight =
      window.visualViewport?.height ?? window.innerHeight;
    field.style.height = `${letterFieldHeightPx(field.scrollHeight, viewportHeight)}px`;
  }, [text, section]);

  /** The message for a problem, or "" when validateWrite does not report it. */
  function problemText(problem: WriteProblem): string {
    return problems.includes(problem) ? (PROBLEM_COPY[problem] ?? "") : "";
  }
  /** A field's message shows only once the writer has touched it or tried to seal. */
  function shownFor(field: string, text: string): string {
    return showsFieldMessage(touched, field) ? text : "";
  }
  const letterProblem = shownFor(
    TOUCH_FIELDS.letter,
    problemText("letter_empty") || problemText("letter_too_long"),
  );
  // The block message names what is missing: a question or a receipt (L1.2).
  // It shows once the question rows or the receipts were touched, or after a
  // seal attempt. Self-reported numbers never count toward it.
  const nothingToTestifyProblem =
    showsFieldMessage(touched, TOUCH_FIELDS.questions) ||
    showsFieldMessage(touched, TOUCH_FIELDS.figures)
      ? problemText("nothing_to_testify")
      : "";
  const warningProblem = shownFor(
    TOUCH_FIELDS.warning,
    problemText("warning_unticked"),
  );
  // A row over 200 code points names its own message, and only once the rows
  // were touched or a seal was attempted. The text stays as typed (C2.3).
  const tooLongIndices = showsFieldMessage(touched, TOUCH_FIELDS.questions)
    ? questions.flatMap((row, index) =>
        questionRowProblem(row) !== null ? [index] : [],
      )
    : [];
  // An answer over 1,000 code points names its own message, on the same rule
  // as the questions (spec 15, R7.3). The text stays as typed.
  const answerTooLongIndices = showsFieldMessage(
    touched,
    TOUCH_FIELDS.questions,
  )
    ? answerRows.flatMap((row, index) =>
        answerProblem(row) !== null ? [index] : [],
      )
    : [];
  // A question with no answer names its own message once the rows were touched
  // or a seal was attempted (spec 15, R7.4). A blank question needs no answer.
  const missingAnswerIndices =
    answers !== undefined && showsFieldMessage(touched, TOUCH_FIELDS.questions)
      ? questions.flatMap((row, index) =>
        row.trim() !== "" && (answerRows[index] ?? "").trim() === ""
          ? [index]
          : [],
      )
    : [];
  const dateMissing =
    realDate !== undefined && realDate.value === null && state.tag === "write";
  const dateProblem = shownFor(
    TOUCH_FIELDS.date,
    dateMissing ? REAL_COPY.dateMissing : "",
  );

  // In `created` the button confirms the passkey; everywhere else it creates
  // one. The button is only live in `write` (Create, blocked while the input is
  // invalid) and `created` (Confirm, not blocked by the input, which was valid
  // when the passkey was created). In every other state it is disabled.
  const inCreated = state.tag === "created";
  const buttonLabel = inCreated
    ? LIVE_COPY.confirmButton
    : LIVE_COPY.createButton;
  // Hard blocks (crypto not loaded, mid-flow state) use the disabled attribute.
  // The figures request never blocks here (spec 11, X2.9). Input problems use
  // aria-disabled, so a press still registers as an attempt and the messages
  // then show (spec 09, A4.4).
  const formReady =
    cryptoLoaded && (state.tag === "write" || inCreated);
  const inputBlocked =
    formReady && !inCreated && (!buttonLive(state, problems) || dateMissing);
  const onButtonPress = inCreated ? onConfirmPress : onCreatePress;
  function handleButtonPress() {
    if (inputBlocked) {
      onAttempt();
      return;
    }
    onButtonPress();
  }

  // Section mode: Next checks only this step's own input. A failed check shows
  // The write step's Next checks the letter, the question rows, the nothing-to-
  // testify rule (L1.2) and the self-reported rows, so an invalid one keeps the
  // writer on the step where its messages show. The figures request never blocks
  // here (spec 11, X2.4).
  // The Fold_Button reads the Write_Check (spec 14, W13.2). The desk runs the
  // same check, so the card's seal and the fold always agree.
  const checkInput: WriteCheckInput = {
    text,
    questions,
    answers,
    metricIds,
    selfReported,
    maxFigures: limit,
    sealingDay: today,
  };

  // The Seal step's press (P1). It is disabled until a Backup_Choice is made
  // (P1.5). In `created` it is the Setting_State press, which confirms the
  // passkey with one plain press (P5). Input problems also disable it, and its
  // attempt then shows the field messages (A4.4).
  const pressMode = inCreated ? "setting" : "write";
  // A running passkey prompt or sealing keeps the wax whole (press.module.css).
  const pressRunning =
    state.tag === "creating" ||
    state.tag === "confirming" ||
    state.tag === "preparing" ||
    state.tag === "sealing";
  const pressBlocked =
    !inCreated && (!formReady || backupChoice === null || inputBlocked);
  // The Backup_Only_Start is blocked by the letter, question, answer, figure and
  // date checks, but not by the unticked warning or the Backup_Choice: it is the
  // path that skips both (spec 13, P7).
  const backupOnlyProblems = problems.filter(
    (problem) => problem !== "warning_unticked",
  );
  const backupOnlyBlocked =
    !formReady || (!inCreated && (backupOnlyProblems.length > 0 || dateMissing));
  // Only the choose-first line shows while no option is picked (P1.5). Once an
  // option is picked and the press is blocked by the fields, the fix-fields line
  // shows instead, so the status line is never blank and never reads as "choose
  // first". Setting_State keeps its own line.
  const pressLine =
    !inCreated && backupChoice !== null && pressBlocked
      ? PRESS_COPY.fixFields
      : undefined;

  const pressButton = (
    <button
      type="button"
      className={styles.primary}
      disabled={!formReady}
      aria-disabled={inputBlocked ? true : undefined}
      onClick={handleButtonPress}
    >
      {buttonLabel}
    </button>
  );

  // The backup option comes first, beside the passkey press (D6.1). It only
  // starts the backup path. Whether a backup key is required is still decided
  // by the PRF_Check when the letter is sealed (R15.9).
  const backupButton =
    prfHint === "missing" && onBackupStart !== undefined ? (
      <button
        type="button"
        className={styles.secondary}
        onClick={onBackupStart}
      >
        {LIVE_COPY.fallbackButton}
      </button>
    ) : null;

  // The pieces the Write desk places (spec 14, W1). The `all` form renders the
  // same pieces inside its single panel. The desk's P.S. section takes the
  // rows, the nothing-to-testify line and the suggestion pills (W6, W8).
  const authorQuestions = (
    <AuthorQuestions
      questions={questions}
      tooLongIndices={tooLongIndices}
      answers={answerRows}
      answerTooLongIndices={answerTooLongIndices}
      missingAnswerIndices={missingAnswerIndices}
      onAnswerChange={(index, next) => {
        onTouch(TOUCH_FIELDS.questions);
        onAnswerChange(index, next);
      }}
      onAdd={() => {
        onTouch(TOUCH_FIELDS.questions);
        onQuestionAdd("");
      }}
      onChange={(index, next) => {
        onTouch(TOUCH_FIELDS.questions);
        onQuestionChange(index, next);
      }}
      onRemove={(index) => {
        onTouch(TOUCH_FIELDS.questions);
        onQuestionRemove(index);
      }}
    />
  );

  const deskQuestions = (missingAnswer: number | null) => (
    <QuestionSection
      questions={questions}
      tooLongIndices={tooLongIndices}
      answers={answerRows}
      answerTooLongIndices={answerTooLongIndices}
      missingAnswerIndex={missingAnswer}
      onAnswerChange={(index, next) => {
        onTouch(TOUCH_FIELDS.questions);
        onAnswerChange(index, next);
      }}
      nothingToTestify={nothingToTestifyProblem !== ""}
      onChange={(index, next) => {
        onTouch(TOUCH_FIELDS.questions);
        onQuestionChange(index, next);
      }}
      onRemove={(index) => {
        onTouch(TOUCH_FIELDS.questions);
        onQuestionRemove(index);
      }}
      pills={
        <SuggestionPills
          occasion={chosenOccasion}
          questions={questions}
          onAdd={(text) => {
            onTouch(TOUCH_FIELDS.questions);
            onQuestionAdd(text);
          }}
        />
      }
    />
  );

  const receiptsDisclosure = (
    <>
      <ReceiptsDisclosure
        status={figuresStatus}
        picker={
          <FigurePicker
            series={series}
            selected={metricIds}
            atLimit={atLimit}
            details={figureDetails}
            mode={mode}
            onToggle={(metricId) => {
              onTouch(TOUCH_FIELDS.figures);
              onToggleFigure(metricId);
            }}
          />
        }
        selfReported={
          <SelfReportedRows
            rows={selfReported}
            sealingDay={today}
            touched={touched}
            onTouch={onTouch}
            onAdd={() => {
              onTouch(TOUCH_FIELDS.selfReported);
              onSelfReportedAdd();
            }}
            onChange={(index, field, next) => {
              onSelfReportedChange(index, field, next);
            }}
            onRemove={(index) => {
              onTouch(TOUCH_FIELDS.selfReported);
              onSelfReportedRemove(index);
            }}
          />
        }
      />
    </>
  );

  const receipts = (
    <>
      {receiptsDisclosure}
      <p id="live-figures-problem" className={styles.problem}>
        {nothingToTestifyProblem}
      </p>
    </>
  );

  // The receipt card of the Write desk (W10). The public view offers the
  // figures; the own view holds the one own number (W12).
  const deskReceipt = {
    series,
    figuresStatus,
    selected: metricIds,
    real: mode === "real",
    onToggleFigure: (metricId: string) => {
      onTouch(TOUCH_FIELDS.figures);
      onToggleFigure(metricId);
    },
    details: figureDetails,
    ownNumber: ownNumberRow,
    sealingDay: today,
    touched,
    onTouch,
    onOwnNumberChange: (field: OwnNumberField, text: string) =>
      onOwnNumberChange(field, text, today),
  };

  if (section === "write") {
    return (
      <WriteDesk
        chosenOccasion={chosenOccasion}
        onChooseOccasion={(id) => {
          onTouch(TOUCH_FIELDS.letter);
          chooseOccasionQuestions(id);
        }}
        placeholder={occasionPlaceholder(chosenOccasion)}
        text={text}
        letterProblem={letterProblem}
        onLetterChange={(value) => {
          onTouch(TOUCH_FIELDS.letter);
          onTextChange(value);
        }}
        onLetterBlur={() => onTouch(TOUCH_FIELDS.letter)}
        letterRef={letterRef}
        authorQuestions={deskQuestions}
        receipt={deskReceipt}
        check={checkInput}
        rehearsal={rehearsal}
        real={realDate !== undefined}
        onFoldPass={() => onNext?.()}
        onFoldFail={() => {
          onTouch(TOUCH_FIELDS.letter);
          onTouch(TOUCH_FIELDS.questions);
          onTouch(TOUCH_FIELDS.figures);
          onTouch(TOUCH_FIELDS.selfReported);
          onAttempt();
        }}
      />
    );
  }

  /** The opening date picker of a real letter, on the given surface (spec 19). */
  const datePicker = (surface: "paper" | "dark") =>
    realDate === undefined ? null : (
      <RealDatePicker
        surface={surface}
        value={realDate.value}
        min={realDate.min}
        timeZoneFallback={realDate.timeZoneFallback}
        problem={dateProblem}
        onChange={(date) => {
          onTouch(TOUCH_FIELDS.date);
          realDate.onChange(date);
        }}
        onTouch={() => onTouch(TOUCH_FIELDS.date)}
      />
    );

  const body = (
    <>
      {all && realDate === undefined ? <DemoLabel /> : null}
      {all ? (
        <h1 id="live-seal-heading" className={styles.heading}>
          {LIVE_COPY.heading}
        </h1>
      ) : null}
      {shows("write") && realDate !== undefined ? (
        <p className={styles.intro}>{REAL_COPY.intro}</p>
      ) : null}

      {shows("write") && mode === "demo" ? (
        <OccasionPills
          chosen={chosenOccasion}
          onChoose={(id) => {
            onTouch(TOUCH_FIELDS.letter);
            chooseOccasionQuestions(id);
          }}
        />
      ) : null}

      {shows("write") && mode === "real" ? (
        <OccasionPicker
          chosen={chosenOccasion}
          onChoose={(id) => {
            onTouch(TOUCH_FIELDS.letter);
            chooseOccasion(id);
          }}
        />
      ) : null}

      {shows("write") ? (
        <KeepGroup as="div" className={styles.field}>
          <label htmlFor="live-letter" className={styles.label}>
            {LIVE_COPY.letterLabel}
          </label>
          <textarea
            id="live-letter"
            ref={letterRef}
            className={`${styles.textarea} ${letterField.letterField}`}
            rows={LETTER_FIELD_ROWS}
            placeholder={occasionPlaceholder(chosenOccasion)}
            value={text}
            aria-describedby="live-letter-count live-letter-problem"
            onChange={(event) => {
              onTouch(TOUCH_FIELDS.letter);
              onTextChange(event.target.value);
            }}
            onBlur={() => onTouch(TOUCH_FIELDS.letter)}
          />
          <p id="live-letter-count" className={styles.count}>
            {LIVE_COPY.letterCount.replace("{count}", String(letterCount))}
          </p>
          <p id="live-letter-problem" className={styles.problem}>
            {letterProblem}
          </p>
        </KeepGroup>
      ) : null}

      {shows("write") ? authorQuestions : null}

      {shows("write") ? receipts : null}
      {all && realDate !== undefined ? datePicker("paper") : null}

      {all && prfHint === "missing" ? (
        <p className={styles.hint} role="status">
          {LIVE_COPY.prfHint}
        </p>
      ) : null}

      {all ? (
        <div className={styles.sealStep}>
        {realDate === undefined ? (
          <p className={styles.explain}>{LIVE_COPY.intro}</p>
        ) : null}
        <div className={styles.explain}>
          <p>{LIVE_COPY.passkeySteps}</p>
          <details className={styles.more}>
            <summary className={styles.moreSummary}>
              {LIVE_COPY.crossDeviceSummary}
            </summary>
            <p>{LIVE_COPY.crossDevice}</p>
          </details>
        </div>

        <div className={styles.warning}>
          <p>{LIVE_COPY.warning}</p>
          {all ? (
            <>
          <label className={styles.warningLabel}>
            <input
              id="live-warning"
              type="checkbox"
              className={styles.checkbox}
              checked={warningTicked}
              aria-describedby="live-warning-problem"
              onChange={(event) => {
                onTouch(TOUCH_FIELDS.warning);
                onWarningChange(event.target.checked);
              }}
            />
            <span>{LIVE_COPY.warningLabel}</span>
          </label>
          <p id="live-warning-problem" className={styles.problem}>
            {warningProblem}
          </p>
            </>
          ) : null}
        </div>

        {all ? (
        <div className={styles.warning}>
          <label className={styles.warningLabel}>
            <input
              id="live-backup-card"
              type="checkbox"
              className={styles.checkbox}
              checked={backupCardTicked}
              aria-describedby="live-backup-card-hint"
              onChange={(event) => {
                onTouch(TOUCH_FIELDS.warning);
                onBackupCardChange(event.target.checked);
              }}
            />
            <span>{LIVE_COPY.backupCardOption}</span>
          </label>
          <p id="live-backup-card-hint" className={styles.hint}>
            {LIVE_COPY.backupCardOptionHint}
          </p>
        </div>
        ) : (
          <BackupChoice
            value={backupChoice}
            onChange={(choice) => {
              onTouch(TOUCH_FIELDS.warning);
              onBackupChoice(choice);
            }}
            problem={warningProblem ? LIVE_COPY.backupChoiceUnchosen : undefined}
          />
        )}
        {all ? null : (
          <div className={styles.pressSlot}>
            <PressEnvelope
              mode={pressMode}
              disabled={pressBlocked}
              running={pressRunning}
              line={pressLine}
              onCreatePress={onCreatePress}
              onConfirmPress={onConfirmPress}
              onAttempt={onAttempt}
            />
          </div>
        )}
        </div>
      ) : null}

      {section === "seal" ? (
        <SealStep
          tag={state.tag as PressStatusTag}
          backupChoice={backupChoice}
          onBackupChoice={(choice) => {
            onTouch(TOUCH_FIELDS.warning);
            onBackupChoice(choice);
          }}
          backupChoiceProblem={warningProblem ? LIVE_COPY.backupChoiceUnchosen : undefined}
          pressBlocked={pressBlocked}
          ready={!pressBlocked}
          mode={pressMode}
          questionCount={questions.filter((row) => row.trim() !== "").length}
          prfMissing={prfHint === "missing"}
          onBackupStart={onBackupStart}
          backupOnlyBlocked={backupOnlyBlocked}
          simulate={simulate}
          onBack={onBack}
          showHeading={sealHeading}
          onCreatePress={onCreatePress}
          onConfirmPress={onConfirmPress}
          onAttempt={onAttempt}
          real={mode === "real"}
          needsDate={dateMissing}
          fieldProblem={cryptoLoaded && state.tag === "write" && !buttonLive(state, problems)}
          opening={
            realDate !== undefined ? (
              <>
                <p className={sealStepStyles.intro}>{REAL_COPY.intro}</p>
                {datePicker("dark")}
              </>
            ) : undefined
          }
        />
      ) : null}

      {all ? (
        <div className={styles.actions}>
          {backupButton}
          {pressButton}
          <StepStatus state={state} />
        </div>
      ) : null}

    </>
  );

  if (all) {
    return (
      <form
        data-card="live-write"
        className={panelClass}
        aria-labelledby="live-seal-heading"
        onSubmit={(event) => event.preventDefault()}
      >
        {body}
      </form>
    );
  }
  return (
    <div
      data-card={`live-step-${section}`}
      className={section === "seal" ? styles.sealPanel : panelClass}
    >
      {body}
    </div>
  );
}
