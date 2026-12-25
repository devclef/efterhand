// The numbers already in the letter, one line each (spec 22, design.md
// "Questions").

import type { Ref } from "react";

import { TextButton } from "@/components/shell/TextButton";

import { WRITE_COPY } from "./copy";
import type { NumberLine } from "./questions-rules";
import styles from "./QuestionsScreen.module.css";

export interface NumberListProps {
  id: string;
  lines: readonly NumberLine[];
  /** What to say under a line, or "". */
  problemOf: (line: NumberLine) => string;
  onRemove: (line: NumberLine, position: number) => void;
  /** For the Remove of the line at `position`. */
  removeRef?: (position: number) => Ref<HTMLButtonElement>;
}

export function NumberList({ id, lines, problemOf, onRemove, removeRef }: NumberListProps) {
  if (lines.length === 0) return null;
  return (
    <ul aria-label={WRITE_COPY.numbersLabel} className={styles.numbers}>
      {lines.map((line, position) => {
        const problem = problemOf(line);
        const textId = `${id}-${position}`;
        return (
          <li key={`${line.place}-${line.index}`} className={styles.number}>
            <div className={styles.numberText}>
              <p id={textId} className={styles.numberLine}>
                {line.text}
              </p>
              {problem ? (
                <p id={`${textId}-problem`} className={styles.problem}>
                  {problem}
                </p>
              ) : null}
            </div>
            <div className={styles.numberEnd}>
              {line.source ? (
                // Another tab: this page holds writing that is saved nowhere.
                <TextButton
                  href={line.source.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-describedby={textId}
                >
                  {line.source.label}
                </TextButton>
              ) : null}
              <TextButton
                ref={removeRef?.(position)}
                aria-label={WRITE_COPY.removeNumber.replace("{n}", String(position + 1))}
                aria-describedby={problem ? `${textId} ${textId}-problem` : textId}
                onClick={() => onRemove(line, position)}
              >
                {WRITE_COPY.remove}
              </TextButton>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
