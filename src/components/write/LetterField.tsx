// The letter itself: the field, its count and what to do about a problem
// (spec 22, design.md "Letter").

import type { RefObject } from "react";

import { WRITE_COPY } from "./copy";
import { letterCount, type LetterProblem } from "./letter-rules";
import styles from "./LetterScreen.module.css";

const PROBLEM_WORDS: Record<LetterProblem, string> = {
  letter_empty: WRITE_COPY.letterEmpty,
  letter_too_long: WRITE_COPY.letterTooLong,
};

export interface LetterFieldProps {
  id: string;
  text: string;
  /** The problem to show, or null. */
  problem: LetterProblem | null;
  onChange: (text: string) => void;
  fieldRef?: RefObject<HTMLTextAreaElement | null>;
  holderRef?: RefObject<HTMLDivElement | null>;
  problemRef?: RefObject<HTMLParagraphElement | null>;
}

export function LetterField({
  id,
  text,
  problem,
  onChange,
  fieldRef,
  holderRef,
  problemRef,
}: LetterFieldProps) {
  const count = letterCount(text);
  const describedBy = [problem ? `${id}-problem` : "", count ? `${id}-count` : ""];
  return (
    <div ref={holderRef} className={styles.holder}>
      <textarea
        ref={fieldRef}
        id={id}
        name="letter"
        rows={1}
        autoComplete="off"
        aria-label={WRITE_COPY.stepLetter}
        aria-invalid={problem ? true : undefined}
        aria-describedby={describedBy.filter(Boolean).join(" ") || undefined}
        placeholder={WRITE_COPY.letterPlaceholder}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        className={styles.letter}
      />
      {count ? (
        <p id={`${id}-count`} className={styles.count}>
          {count}
        </p>
      ) : null}
      {problem ? (
        <p ref={problemRef} id={`${id}-problem`} className={styles.problem}>
          {PROBLEM_WORDS[problem]}
        </p>
      ) : null}
    </div>
  );
}
