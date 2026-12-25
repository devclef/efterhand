"use client";

// Remember (spec 22, design.md "Screens > Remember", mockups/remember.png).
//
// One sealed question at a time, with the letter's wax still whole. The reader
// writes what they remember before anything sealed is shown. The screen shows
// no sealed answer, no figure, no hint and no sample answer, and it never says
// anything about what the reader writes (neutrality.md).
//
// The props are RecallStep's. The only state here is the view-local question
// index, the number fields as typed and the focus request. Drafts change only
// through `onEdit` and `onToggleNoAnswer`, and the effect runner builds the
// record from the final drafts, so the order of visits does not matter.

import { useEffect, useRef, useState } from "react";

import {
  canAdvance,
  canAdvanceText,
  checkField,
  draftTextFor,
  initialField,
  pickReading,
  textValidity,
  typeText,
  unreadableShown,
  type FieldState,
  type Reading,
} from "@/components/ceremony/recall/recall-field";
import {
  firstInvalidIndex,
  isLastIndex,
  nextIndex,
  previousIndex,
} from "@/components/ceremony/recall/recall-pager";
import { displayUnitFor, rescaleNoteFor } from "@/components/ceremony/recall/unit-ranges";
import type { Opened } from "@/components/reveal/opening-machine";
import { Button } from "@/components/shell/Button";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { calendarDayIn } from "@/components/ui/letter-date";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";
import { formatPeriod } from "@/lib/figures/format-change";
import type { Draft } from "@/lib/recall";

import { OPEN_COPY } from "./copy";
import { focusHeading } from "./heading-focus";
import { agoText, whatDidYouAnswer } from "./remember-words";
import styles from "./Remember.module.css";

const WAX_SIZE = 64;
const EMPTY_DRAFT: Draft = { text: "", noAnswer: false };

export type RememberProps = {
  /** The opened letter; its payload holds the sealed questions and metrics. */
  opened: Opened;
  /** The reader's answers so far, keyed by question ID. */
  drafts: Readonly<Record<string, Draft>>;
  /** The question IDs that failed validation on the last submit. */
  invalid: readonly string[];
  /** True while the record is being stored. Every control is disabled. */
  submitting: boolean;
  onEdit: (id: string, text: string) => void;
  onToggleNoAnswer: (id: string, noAnswer: boolean) => void;
  /** Breaks the seal: submits, or in `submit_failed` stores the same record again. */
  onSubmit: () => void;
  /** True in `submit_failed`. */
  failed?: boolean;
  /** The sealing instant (ISO, UTC) and the reader's zone. */
  writtenOn?: { sealedAt: string; timeZone: string };
  /** The letter's wax colour, or null for formats 1 and 2 (shown red). */
  wax?: WaxColour | null;
  /** The clock for "a year ago". Defaults to Date.now; a test fixes it. */
  nowMs?: () => number;
};

function fill(template: string, values: Record<string, string | number>): string {
  let text = template;
  for (const [name, value] of Object.entries(values)) {
    text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}

/**
 * The lead split after each full stop, so each sentence starts its own line
 * as in remember.png, instead of wrapping wherever the column ends.
 */
export function leadSentences(lead: string): string[] {
  return lead.split(/(?<=\.) +/).filter((sentence) => sentence !== "");
}

/** The sealing month in the reader's zone, as "YYYY-MM", or null for a bad instant. */
function sealingMonth({ sealedAt, timeZone }: { sealedAt: string; timeZone: string }): string | null {
  const day = calendarDayIn(new Date(sealedAt), timeZone);
  return day === "" ? null : day.slice(0, 7);
}

export function Remember({
  opened,
  drafts,
  invalid,
  submitting,
  onEdit,
  onToggleNoAnswer,
  onSubmit,
  failed = false,
  writtenOn,
  wax = null,
  nowMs = Date.now,
}: RememberProps) {
  const { payload, envelopeHash } = opened;
  const questions = payload.recall_questions;
  const total = questions.length;

  const [index, setIndex] = useState(0);
  const [fields, setFields] = useState<Record<string, FieldState>>({});
  // The question whose move on was refused, so its message shows.
  const [refusedId, setRefusedId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [now] = useState(() => nowMs());
  const heading = useRef<HTMLHeadingElement>(null);
  // Set by a submit. The next change to `invalid` answers it: the screen goes
  // to the first question that did not validate.
  const pendingCheck = useRef(false);

  // The heading takes focus when the screen arrives (it replaces Unlock) and
  // whenever the question changes.
  useEffect(() => {
    focusHeading(heading.current);
  }, [index, focusRequest]);

  useEffect(() => {
    if (!pendingCheck.current) return;
    pendingCheck.current = false;
    const target = firstInvalidIndex(
      questions.map((question) => question.id),
      invalid,
    );
    if (target < 0) return;
    setIndex(target);
    setRefusedId(questions[target]?.id ?? null);
    setFocusRequest((request) => request + 1);
  }, [invalid, questions]);

  const question = questions[Math.min(index, total - 1)];
  if (question === undefined) return null;

  const draft = drafts[question.id] ?? EMPTY_DRAFT;
  const isNumber = question.answer_type === "number";
  const field = isNumber ? (fields[question.id] ?? initialField(draft)) : null;
  const isLast = isLastIndex(index, total);
  const locked = submitting || failed;

  function goTo(next: number) {
    setIndex(next);
    setRefusedId(null);
  }

  function setField(id: string, next: FieldState) {
    setFields((previous) => ({ ...previous, [id]: next }));
    const text = draftTextFor(next);
    if (text !== (drafts[id] ?? EMPTY_DRAFT).text) onEdit(id, text);
  }

  function onType(text: string) {
    if (draft.noAnswer) onToggleNoAnswer(question.id, false);
    if (field === null) onEdit(question.id, text);
    else setField(question.id, typeText(field, text));
  }

  function onMain() {
    if (submitting) return;
    if (failed) {
      onSubmit();
      return;
    }
    if (field !== null) {
      const checked = checkField(field);
      setFields((previous) => ({ ...previous, [question.id]: checked }));
      if (!canAdvance(checked, draft.noAnswer)) {
        setRefusedId(question.id);
        return;
      }
    } else if (!canAdvanceText(draft.text, draft.noAnswer)) {
      setRefusedId(question.id);
      return;
    }
    if (!isLast) {
      goTo(nextIndex(index, total));
      return;
    }
    pendingCheck.current = true;
    onSubmit();
  }

  const ids = {
    heading: `remember-${question.id}-heading`,
    line: `remember-${question.id}-line`,
    unit: `remember-${question.id}-unit`,
    note: `remember-${question.id}-note`,
    message: `remember-${question.id}-message`,
  };

  // The line under the question: how long ago for an author question, the
  // region and the sealing month for a number question. The month is the
  // header's sealing instant, never the sealed figure's period: that period is
  // part of the record and shows only in the reveal.
  let line: string;
  let unit: string | null = null;
  let note: string | null = null;
  if (question.answer_type === "number") {
    const metric = payload.metrics.find((one) => one.id === question.metric_id);
    const region = metric?.region ?? "";
    const month = writtenOn === undefined ? null : sealingMonth(writtenOn);
    line =
      month === null
        ? region
        : fill(OPEN_COPY.regionPeriod, { region, period: formatPeriod(month, region) });
    if (metric !== undefined) {
      unit = displayUnitFor(metric.unit);
      note = rescaleNoteFor(metric.unit);
    }
  } else {
    line = whatDidYouAnswer(
      writtenOn === undefined ? "" : agoText(writtenOn.sealedAt, now, writtenOn.timeZone),
    );
  }

  // What the field says is missing, only after a move on was refused (or the
  // check ran on an unreadable number).
  let message: string | null = null;
  const refused = refusedId === question.id || invalid.includes(question.id);
  if (field !== null) {
    if (!draft.noAnswer && unreadableShown(field)) message = OPEN_COPY.numberUnreadable;
    else if (refused && !canAdvance(field, draft.noAnswer)) message = OPEN_COPY.numberOrNoAnswer;
  } else if (refused && !canAdvanceText(draft.text, draft.noAnswer)) {
    message =
      textValidity(draft.text) === "too-long"
        ? OPEN_COPY.answerTooLong
        : OPEN_COPY.writeOrDontRemember;
  }

  const describedBy = [ids.line, unit === null ? null : ids.unit, note === null ? null : ids.note]
    .concat(message === null ? [] : [ids.message])
    .filter((id): id is string => id !== null)
    .join(" ");

  const reading = field !== null && field.parse.kind === "ambiguous" ? field.parse : null;
  const pickTo = (which: Reading) => field !== null && setField(question.id, pickReading(field, which));

  const value = field === null ? draft.text : field.typed;
  const fieldDisabled = locked || draft.noAnswer;

  return (
    <Page screen="remember" layout="phone" fits>
      <div className={styles.top}>
        <Wax hash={envelopeHash} wax={wax ?? "red"} state="sealed" size={WAX_SIZE} alt="" />
        <p className={styles.lead}>
          {leadSentences(OPEN_COPY.stillUnbroken).map((sentence, i) => (
            <span key={i} className={styles.leadLine}>
              {i > 0 ? " " : null}
              {sentence}
            </span>
          ))}
        </p>
        <p className={styles.count} aria-live="polite" aria-atomic="true">
          {total > 1 ? fill(OPEN_COPY.questionCount, { n: index + 1, total }) : ""}
        </p>
      </div>

      <h1 ref={heading} id={ids.heading} tabIndex={-1} className={styles.heading}>
        <span data-user-content="">{question.text}</span>
      </h1>
      <p id={ids.line} className={styles.line}>
        {line}
      </p>

      {isNumber ? (
        <div className={styles.numberRow}>
          <input
            key={question.id}
            name="remember"
            className={styles.numberField}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            disabled={fieldDisabled}
            aria-labelledby={ids.heading}
            aria-describedby={describedBy}
            aria-invalid={message === null ? undefined : true}
            onBlur={() => field !== null && setFields((all) => ({ ...all, [question.id]: checkField(field) }))}
            onChange={(event) => onType(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onMain();
              }
            }}
          />
          {unit === null ? null : (
            <span id={ids.unit} className={styles.unit}>
              {unit}
            </span>
          )}
        </div>
      ) : (
        <textarea
          key={question.id}
          name="remember"
          className={styles.textField}
          value={value}
          disabled={fieldDisabled}
          aria-labelledby={ids.heading}
          aria-describedby={describedBy}
          aria-invalid={message === null ? undefined : true}
          onChange={(event) => onType(event.target.value)}
        />
      )}

      {note === null ? null : (
        <p id={ids.note} className={styles.note}>
          {note}
        </p>
      )}

      {reading === null ? null : (
        <fieldset className={styles.readings} disabled={locked}>
          <legend className={styles.legend}>{OPEN_COPY.readingLegend}</legend>
          {(["decimal", "grouping"] as const).map((which) => (
            <label key={which} className={styles.reading}>
              <input
                type="radio"
                name={`remember-${question.id}-reading`}
                value={which}
                checked={field?.pick === which}
                onChange={() => pickTo(which)}
              />
              {which === "decimal"
                ? fill(OPEN_COPY.readingDecimal, { head: reading.head, tail: reading.tail })
                : fill(OPEN_COPY.readingGrouping, {
                    head: reading.head,
                    rest: reading.tail.replace(/^0+/, ""),
                  }).trimEnd()}
            </label>
          ))}
        </fieldset>
      )}

      {message === null ? null : (
        <p id={ids.message} className={styles.message}>
          {message}
        </p>
      )}

      <div className={styles.actions}>
        <p className={styles.status} role="status">
          {submitting ? OPEN_COPY.recording : ""}
        </p>
        {failed ? (
          <p className={styles.status} role="alert">
            {OPEN_COPY.recordFailed}
          </p>
        ) : null}
        <Button variant="filled" disabled={submitting} onClick={onMain}>
          {failed ? OPEN_COPY.tryAgain : isLast ? OPEN_COPY.breakTheSeal : OPEN_COPY.next}
        </Button>
        <div className={styles.textButtons}>
          <TextButton
            aria-pressed={draft.noAnswer}
            disabled={locked}
            onClick={() => {
              setRefusedId(null);
              onToggleNoAnswer(question.id, !draft.noAnswer);
            }}
          >
            {isNumber ? OPEN_COPY.noAnswer : OPEN_COPY.dontRemember}
          </TextButton>
          {index > 0 ? (
            <TextButton disabled={locked} onClick={() => goTo(previousIndex(index))}>
              {OPEN_COPY.back}
            </TextButton>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
