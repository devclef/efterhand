"use client";

// When the letter opens (spec 22, design.md "Seal"): sooner, later, or any
// allowed date. The parent holds the date and gets allowed dates only.

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { formatCalendarDate } from "@/components/ui/letter-date";
import { Field } from "@/components/shell/Field";
import { TextButton } from "@/components/shell/TextButton";

import { WRITE_COPY } from "./copy";
import { openNativePicker } from "./native-picker";
import { laterStep, openingLength, openingSteps, soonerStep, typedDateProblem } from "./opening-steps";
import styles from "./OpeningPicker.module.css";

export interface OpeningPickerProps {
  /** The picked date, `YYYY-MM-DD`. Starts as `defaultOpening`. */
  opensOn: string;
  nowMs: number;
  /** From `sealingTimeZone`. With `fallback`, it says the letter opens at midnight UTC. */
  zone: { timeZone: string; fallback: boolean };
  onChange: (opensOn: string) => void;
  /**
   * True while the field holds a date that can't be used, so `opensOn` is not
   * what the writer typed last. Don't let them seal meanwhile.
   */
  onUnfinished?: (unfinished: boolean) => void;
}

export function OpeningPicker({ opensOn, nowMs, zone, onChange, onUnfinished }: OpeningPickerProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const dateButton = useRef<HTMLButtonElement>(null);
  /** The field is on the page. Until then the native picker opens from it unseen. */
  const [shown, setShown] = useState(false);
  /** What the field holds while it can't be used, or null. */
  const [typed, setTyped] = useState<string | null>(null);
  /** Whether to say what is wrong. Not while a year is still being typed. */
  const [told, setTold] = useState(false);
  const [said, setSaid] = useState("");

  const { timeZone } = zone;
  const steps = openingSteps(nowMs, timeZone);
  const first = steps[0] ?? "";
  const sooner = soonerStep(steps, opensOn);
  const later = laterStep(steps, opensOn);
  const length = openingLength(opensOn, nowMs, timeZone);
  const date = formatCalendarDate(opensOn);

  const problemWith = (value: string | null): string => {
    const problem = value === null ? null : typedDateProblem(value, nowMs, timeZone);
    if (problem === null) return "";
    return problem === "too_early"
      ? WRITE_COPY.openingTooSoon.replace("{date}", formatCalendarDate(first))
      : WRITE_COPY.openingInvalid;
  };

  const pick = (day: string) => {
    setTyped(null);
    setTold(false);
    onUnfinished?.(false);
    if (day !== opensOn) onChange(day);
    setSaid(
      WRITE_COPY.openingSaid
        .replace("{length}", openingLength(day, nowMs, timeZone))
        .replace("{date}", formatCalendarDate(day)),
    );
  };

  const step = (day: string | null) => {
    if (day === null) return;
    setShown(false);
    pick(day);
  };

  const tell = (value: string) => {
    setShown(true);
    setTold(true);
    setSaid(problemWith(value));
  };

  const type = (value: string) => {
    if (problemWith(value) === "") return pick(value);
    setTyped(value);
    onUnfinished?.(true);
    // From the unseen field this is a finished choice: some phones let the
    // picker go below `min`.
    if (!shown) tell(value);
  };

  // flushSync: only what is on the page can take focus.
  const openField = () => {
    if (openNativePicker(field.current)) return;
    flushSync(() => setShown(true));
    field.current?.focus();
  };

  const finish = () => {
    if (typed !== null) return tell(typed);
    flushSync(() => setShown(false));
    dateButton.current?.focus();
  };

  return (
    <div role="group" aria-labelledby={`${id}-opens`} className={styles.picker}>
      <p id={`${id}-opens`} className={styles.opens}>
        {WRITE_COPY.opensIn}
      </p>
      <div className={styles.steps}>
        {/* aria-disabled keeps the focus on a button that reaches its end. */}
        <button
          type="button"
          className={styles.step}
          aria-label={WRITE_COPY.openSooner}
          aria-disabled={sooner === null}
          onClick={() => step(sooner)}
        >
          <span aria-hidden="true">−</span>
        </button>
        <p className={styles.length}>{length}</p>
        <button
          type="button"
          className={styles.step}
          aria-label={WRITE_COPY.openLater}
          aria-disabled={later === null}
          onClick={() => step(later)}
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>
      <div className={styles.date}>
        <TextButton
          ref={dateButton}
          aria-label={WRITE_COPY.changeDate.replace("{date}", date)}
          onClick={openField}
        >
          {date}
        </TextButton>
        <div className={shown ? styles.field : styles.unseen} aria-hidden={!shown}>
          <Field
            ref={field}
            type="date"
            name="opens-on"
            label={WRITE_COPY.openingDate}
            autoComplete="off"
            tabIndex={shown ? undefined : -1}
            min={first}
            // Four digits, so the year ends by itself.
            max="9999-12-31"
            error={told ? problemWith(typed) : undefined}
            value={typed ?? opensOn}
            onChange={(event) => type(event.target.value)}
            onBlur={() => typed !== null && tell(typed)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              // Or the same Enter would press the date button that gets the focus.
              event.preventDefault();
              finish();
            }}
          />
        </div>
      </div>
      {zone.fallback ? <p className={styles.note}>{WRITE_COPY.utcNote}</p> : null}
      <p role="status" className={styles.hidden}>
        {said}
      </p>
    </div>
  );
}
