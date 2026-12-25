// One question and its answer (spec 22, design.md "Questions").

import type { Ref } from "react";

import { TextArea } from "@/components/shell/TextArea";
import { TextButton } from "@/components/shell/TextButton";

import { WRITE_COPY } from "./copy";
import styles from "./QuestionsScreen.module.css";

export interface QuestionPanelProps {
  id: string;
  /** From 1, as in the field names `question-1` and `answer-1`. */
  number: number;
  question: string;
  answer: string;
  /** What to say under each field, or "". */
  questionProblem: string;
  answerProblem: string;
  onQuestionChange: (text: string) => void;
  onAnswerChange: (text: string) => void;
  onRemove: () => void;
  questionRef?: Ref<HTMLInputElement>;
  answerRef?: Ref<HTMLTextAreaElement>;
}

export function QuestionPanel({
  id,
  number,
  question,
  answer,
  questionProblem,
  answerProblem,
  onQuestionChange,
  onAnswerChange,
  onRemove,
  questionRef,
  answerRef,
}: QuestionPanelProps) {
  const numbered = (words: string) => words.replace("{n}", String(number));
  return (
    <div role="group" aria-label={numbered(WRITE_COPY.questionLabel)} className={styles.panel}>
      <div>
        {/* No maxLength: it counts an emoji as two. Next has the limit. */}
        <input
          ref={questionRef}
          name={`question-${number}`}
          type="text"
          autoComplete="off"
          aria-label={numbered(WRITE_COPY.questionLabel)}
          aria-invalid={questionProblem ? true : undefined}
          aria-describedby={questionProblem ? `${id}-problem` : undefined}
          placeholder={WRITE_COPY.questionPlaceholder}
          value={question}
          onChange={(event) => onQuestionChange(event.target.value)}
          className={styles.question}
        />
        {questionProblem ? (
          <p id={`${id}-problem`} className={styles.problem}>
            {questionProblem}
          </p>
        ) : null}
      </div>
      <TextArea
        ref={answerRef}
        name={`answer-${number}`}
        rows={3}
        autoComplete="off"
        label={WRITE_COPY.answerLabel}
        error={answerProblem || undefined}
        value={answer}
        onChange={(event) => onAnswerChange(event.target.value)}
      />
      <div className={styles.panelEnd}>
        <TextButton aria-label={numbered(WRITE_COPY.removeQuestion)} onClick={onRemove}>
          {WRITE_COPY.remove}
        </TextButton>
      </div>
    </div>
  );
}
