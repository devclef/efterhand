// One question and its answer (spec 22, design.md "Questions").

import { useRef, type Ref, type RefCallback, type RefObject } from "react";

import { TextArea } from "@/components/shell/TextArea";
import { TextButton } from "@/components/shell/TextButton";

import { WRITE_COPY } from "./copy";
import { useGrowingField } from "./growing-field";
import { oneLine } from "./questions-rules";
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
  questionRef?: RefCallback<HTMLTextAreaElement>;
  answerRef?: Ref<HTMLTextAreaElement>;
  /** As wide as the panels at every window size, with a height of its own. */
  column: RefObject<HTMLElement | null>;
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
  column,
}: QuestionPanelProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  useGrowingField({ field, holder, column }, question);
  const numbered = (words: string) => words.replace("{n}", String(number));
  return (
    <div role="group" aria-label={numbered(WRITE_COPY.questionLabel)} className={styles.panel}>
      <div ref={holder}>
        {/* A textarea, so a long question wraps and can be read whole on a phone.
            Enter adds no line. No maxLength: it counts an emoji as two. Next has
            the limit. */}
        <textarea
          ref={(element) => {
            field.current = element;
            questionRef?.(element);
          }}
          name={`question-${number}`}
          rows={1}
          autoComplete="off"
          aria-label={numbered(WRITE_COPY.questionLabel)}
          aria-invalid={questionProblem ? true : undefined}
          aria-describedby={questionProblem ? `${id}-problem` : undefined}
          placeholder={WRITE_COPY.questionPlaceholder}
          value={question}
          onChange={(event) => onQuestionChange(oneLine(event.target.value))}
          onKeyDown={(event) => {
            // While composing, Enter picks a word.
            if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
          }}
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
