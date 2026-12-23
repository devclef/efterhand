"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { localDayKey } from "@/components/ui/letter-date";

import type { PickableSeries } from "./catalogue-list";
import { QuestionSection } from "./desk/QuestionSection";
import { SuggestionPills } from "./desk/SuggestionPills";
import type { WriteCheckInput } from "./desk/write-check";
import { answerProblem, questionRowProblem } from "./author-questions";
import { LIVE_COPY, REAL_COPY } from "./copy";
import type { BackupChoiceValue } from "./write-draft";
import type { FigureDetail } from "./FigurePicker";
import {
  figureLimit,
  validateWrite,
  type WriteProblem,
} from "./form";
import styles from "./live.module.css";
import { WriteDesk } from "./desk/WriteDesk";
import {
  applyOccasionQuestions,
  occasionPlaceholder,
  type OccasionDraft,
  type OccasionId,
} from "./occasions";
import { letterFieldHeightPx } from "./phone";
import { type PrfHint } from "./prf-hint";
import { RealDatePicker } from "./RealDatePicker";
import { sealingTimeZone } from "./real-opening";
import { INITIAL_TOUCHED, showsFieldMessage, type TouchedState } from "./touched";
import type { SealState } from "./seal-machine";
import { SealStep } from "./seal-step/SealStep";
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
 * Which step of the write flow a WriteForm renders (spec 09, D2). Each one
 * renders inside the stepper, with that step's Next or Back control.
 */
export type WriteSection = "write" | "seal";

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
  /**
   * The visitor added a self-reported row.
   * Not read since the whole-form layout went; SealPage still passes it.
   */
  onSelfReportedAdd?: () => void;
  /**
   * The visitor typed in one field of self-reported row `index`.
   * Not read since the whole-form layout went; SealPage still passes it.
   */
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
  /**
   * The visitor removed self-reported row `index`.
   * Not read since the whole-form layout went; SealPage still passes it.
   */
  onSelfReportedRemove?: (index: number) => void;
  /**
   * The sealing day as YYYY-MM-DD, which a self-reported period may not pass.
   * Defaults to today in the author's zone (see `sealingTimeZone`).
   */
  sealingDay?: string;
  /** The visitor picked or unpicked a figure. */
  onToggleFigure: (metricId: string) => void;
  /**
   * The visitor ticked or unticked the warning box.
   * Not read since the whole-form layout went; SealPage still passes it.
   */
  onWarningChange: (ticked: boolean) => void;
  /**
   * The visitor ticked or unticked the backup key card box.
   * Not read since the whole-form layout went; SealPage still passes it.
   */
  onBackupCardChange: (ticked: boolean) => void;
  /**
   * The Backup_Choice on the Seal step (spec 13, P7). Null until the visitor
   * picks one. Used in the `seal` section.
   */
  backupChoice?: BackupChoiceValue | null;
  /** The visitor picked a Backup_Choice option. */
  onBackupChoice?: (choice: BackupChoiceValue) => void;
  /**
   * Which step to render. The stepper passes `write` or `seal` (spec 09, D2;
   * spec 11, L1.6).
   */
  section: WriteSection;
  /** False when the page holds the step's heading (any step but Seal). Default true. */
  sealHeading?: boolean;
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
  /** The Create_Press: starts the first passkey prompt. */
  onCreatePress: () => void;
  /** The Confirm_Press: starts the second prompt and the seal. */
  onConfirmPress: () => void;
  /**
   * The opening date picker, held by the page. `value` is null until the visitor
   * picks a date, and an unset date blocks the press.
   */
  realDate: {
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
 * The Write and Seal steps of the Seal_Page. Holds the Occasion memory as
 * React state and reports the draft up to the page. Nothing here reaches the
 * network: typing and picking only update local state (R12.7); the two presses
 * are the page's flow handlers.
 *
 * `write` renders the Write desk and `seal` renders the Seal step (spec 09,
 * D2), each with that step's Next and Back. The press is blocked until the
 * crypto module has loaded (R15.3) and until the input is valid.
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
  warningTicked,
  backupCardTicked,
  touched = INITIAL_TOUCHED,
  onTouch = () => {},
  onAttempt = () => {},
  onTextChange,
  onToggleFigure,
  backupChoice = null,
  onBackupChoice = () => {},
  section,
  sealHeading = true,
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
  onOwnNumberChange = () => {},
  sealingDay,
}: WriteFormProps) {
  const letterRef = useRef<HTMLTextAreaElement>(null);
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
  // The Write desk (spec 14, W3.3, W3.4): an Occasion changes only the question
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
  // The sealing day for the self-reported period rule: the author's local
  // calendar day, in the same zone as the opening date.
  const today =
    sealingDay ?? localDayKey(new Date().getTime(), sealingTimeZone().timeZone);
  // The answers are checked only when the caller passes them. SealPage
  // does, so the press waits for an answer on every question (spec 15, R7.4).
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
  const dateMissing = realDate.value === null && state.tag === "write";
  const dateProblem = shownFor(
    TOUCH_FIELDS.date,
    dateMissing ? REAL_COPY.dateMissing : "",
  );

  // In `created` the press confirms the passkey; everywhere else it creates
  // one. The press is only live in `write` (Create, blocked while the input is
  // invalid) and `created` (Confirm, not blocked by the input, which was valid
  // when the passkey was created). In every other state it is disabled.
  const inCreated = state.tag === "created";
  // Hard blocks (crypto not loaded, mid-flow state) use the disabled attribute.
  // The figures request never blocks here (spec 11, X2.9). Input problems use
  // aria-disabled, so a press still registers as an attempt and the messages
  // then show (spec 09, A4.4).
  const formReady =
    cryptoLoaded && (state.tag === "write" || inCreated);
  const inputBlocked =
    formReady && !inCreated && (!buttonLive(state, problems) || dateMissing);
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

  // The receipt card of the Write desk (W10). The public view offers the
  // figures; the own view holds the one own number (W12).
  const deskReceipt = {
    series,
    figuresStatus,
    selected: metricIds,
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

  /** The opening date picker, on the given surface (spec 19). */
  const datePicker = (surface: "paper" | "dark") => (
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

  return (
    <div data-card="live-step-seal" className={styles.sealPanel}>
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
        onBack={onBack}
        showHeading={sealHeading}
        onCreatePress={onCreatePress}
        onConfirmPress={onConfirmPress}
        onAttempt={onAttempt}
        needsDate={dateMissing}
        fieldProblem={cryptoLoaded && state.tag === "write" && !buttonLive(state, problems)}
        opening={
          <>
            <p className={sealStepStyles.intro}>{REAL_COPY.intro}</p>
            {datePicker("dark")}
          </>
        }
      />
    </div>
  );
}
