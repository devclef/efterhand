"use client";

import { localDayKey } from "@/components/ui/letter-date";

import type { PickableSeries } from "./catalogue-list";
import { LIVE_COPY, REAL_COPY } from "./copy";
import {
  figureLimit,
  validateWrite,
  type WriteProblem,
} from "./form";
import styles from "./live.module.css";
import { type PrfHint } from "./prf-hint";
import { RealDatePicker } from "./RealDatePicker";
import { sealingTimeZone } from "./real-opening";
import { INITIAL_TOUCHED, showsFieldMessage, type TouchedState } from "./touched";
import type { SealState } from "./seal-machine";
import { SealStep } from "./seal-step/SealStep";
import sealStepStyles from "./seal-step/seal-step.module.css";
import type { PressStatusTag } from "./seal-step/press-status";
import type { BackupChoiceValue, SelfReportedRow } from "./write-draft";

export interface WriteFormProps {
  /** The figures the visitor can pick from. */
  series: readonly PickableSeries[];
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
  /**
   * The Author_Question rows, in order (spec 10, C2). Held by the page. Defaults
   * to no rows, so callers without questions need not pass it.
   */
  questions?: readonly string[];
  /**
   * The author's answer to each question row, index-aligned with `questions`
   * (spec 15, R7.1). Held by the page.
   */
  answers?: readonly string[];
  /**
   * The visitor's own numbers, in order (spec 08 later-tasks, R26.1). Held by
   * the page. Defaults to no rows.
   */
  selfReported?: readonly SelfReportedRow[];
  /**
   * The sealing day as YYYY-MM-DD, which a self-reported period may not pass.
   * Defaults to today in the author's zone (see `sealingTimeZone`).
   */
  sealingDay?: string;
  /**
   * The Backup_Choice on the Seal step (spec 13, P7). Null until the visitor
   * picks one.
   */
  backupChoice?: BackupChoiceValue | null;
  /** The visitor picked a Backup_Choice option. */
  onBackupChoice?: (choice: BackupChoiceValue) => void;
  /** Moves back one step. Omit where Back is not offered. */
  onBack?: () => void;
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
const TOUCH_FIELDS = { warning: "warning", date: "date" } as const;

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
 * The Seal step of the Seal_Page: the rest of the form is on the writing
 * screens (`components/write/`, spec 22). Nothing here reaches the network: the
 * two presses are the page's flow handlers. The press is blocked until the
 * crypto module has loaded (R15.3) and until the input is valid.
 */
export function WriteForm({
  series,
  state,
  cryptoLoaded,
  text,
  metricIds,
  prfHint = "none",
  onBackupStart,
  warningTicked,
  backupCardTicked,
  touched = INITIAL_TOUCHED,
  onTouch = () => {},
  onAttempt = () => {},
  backupChoice = null,
  onBackupChoice = () => {},
  onBack,
  onCreatePress,
  onConfirmPress,
  realDate,
  questions = [],
  answers,
  selfReported = [],
  sealingDay,
}: WriteFormProps) {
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
  // A field's message shows only once the writer has touched it or tried to seal.
  const warningProblem =
    problems.includes("warning_unticked") &&
    showsFieldMessage(touched, TOUCH_FIELDS.warning);
  const dateMissing = realDate.value === null && state.tag === "write";
  const dateProblem =
    dateMissing && showsFieldMessage(touched, TOUCH_FIELDS.date)
      ? REAL_COPY.dateMissing
      : "";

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

  /** The opening date picker (spec 19). */
  const datePicker = (
    <RealDatePicker
      surface="dark"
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
        onCreatePress={onCreatePress}
        onConfirmPress={onConfirmPress}
        onAttempt={onAttempt}
        needsDate={dateMissing}
        fieldProblem={cryptoLoaded && state.tag === "write" && !buttonLive(state, problems)}
        opening={
          <>
            <p className={sealStepStyles.intro}>{REAL_COPY.intro}</p>
            {datePicker}
          </>
        }
      />
    </div>
  );
}
