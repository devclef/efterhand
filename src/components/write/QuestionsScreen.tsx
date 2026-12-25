"use client";

// The second screen of writing a letter: what the writer is asked again before
// the seal breaks (spec 22, design.md "Questions"). The parent owns the draft,
// so it survives a visit to another step. Nothing here is stored or sent.

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { AUTHOR_QUESTIONS_MAX, focusAfterRemove } from "@/components/live/author-questions";
import { hasSomethingToTestify } from "@/components/live/form";
import type { OccasionId } from "@/components/live/occasions";
import type { WriteDraft, WriteDraftEvent } from "@/components/live/write-draft";
import { BottomBar } from "@/components/shell/BottomBar";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import type { LoadedFigures } from "@/lib/figures";

import { WRITE_COPY } from "./copy";
import { questionToOffer } from "./letter-rules";
import { NumberList } from "./NumberList";
import { QuestionPanel } from "./QuestionPanel";
import {
  isSameProblem,
  numberLines,
  problemWords,
  questionsProblems,
  type NumberLine,
  type ProblemPlace,
  type QuestionsProblem,
} from "./questions-rules";
import styles from "./QuestionsScreen.module.css";
import { WRITE_STEPS } from "./steps";
import type { Leaving } from "./use-leaving";

/** What can take focus: a field of a row, a line's Remove or an add button. */
type Control = `${"question" | "answer" | "number"}-${number}` | "add-question" | "add-number";

export interface QuestionsScreenProps {
  draft: WriteDraft;
  /** For `reduceWriteDraft`, which also holds the questions to their limit. */
  onDraftChange: (event: WriteDraftEvent) => void;
  /** The prompt chosen on Letter (`PromptMemory`). Its question is offered. */
  occasion: OccasionId | null;
  /** The official figures, or null while they are not loaded. */
  figures: LoadedFigures | null;
  /** The writer's own day, YYYY-MM-DD. A number of their own may not be later. */
  sealingDay: string;
  /** From `useLeaving`, in the parent that stays through all the steps. */
  leaving: Leaving;
  onOpenNumbers: () => void;
  /** Back to Letter. */
  onBack: () => void;
  /** Called only when the questions and numbers have no problem. */
  onNext: () => void;
}

export function QuestionsScreen({
  draft,
  onDraftChange,
  occasion,
  figures,
  sealingDay,
  leaving,
  onOpenNumbers,
  onBack,
  onNext,
}: QuestionsScreenProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [controls] = useState(() => new Map<Control, HTMLElement>());
  /** The problem Next found, or null. */
  const [found, setFound] = useState<QuestionsProblem | null>(null);
  /** The last removal, for screen readers. */
  const [removed, setRemoved] = useState("");

  const { questions, answers } = draft;
  const problems = questionsProblems(draft, sealingDay);
  // Once fixed, another problem waits for the next press of Next.
  if (found && !problems.some((problem) => isSameProblem(problem, found))) setFound(null);

  const lines = numberLines(draft, figures);
  const offered = questionToOffer(occasion, questions);
  const canAdd = questions.length < AUTHOR_QUESTIONS_MAX;
  const nothingLeft =
    questions.length === 0 &&
    !hasSomethingToTestify({ questions, officialFigureCount: draft.metricIds.length });

  const hold = (control: Control) => (element: HTMLElement | null) => {
    if (element) controls.set(control, element);
    else controls.delete(control);
  };
  const focus = (control: Control) => controls.get(control)?.focus();

  /** The words to show at this place, or "". */
  const wordsAt = (place: ProblemPlace, index: number) =>
    found?.place === place && found.index === index
      ? problemWords(found, draft, sealingDay)
      : "";

  // flushSync: only what is on the page can take focus.
  function addQuestion(text: string) {
    flushSync(() => {
      setRemoved("");
      onDraftChange({ type: "QUESTION_ADDED", text });
    });
    focus(`${text === "" ? "question" : "answer"}-${questions.length}`);
  }

  function removeQuestion(index: number) {
    const next = focusAfterRemove(questions.length, index);
    flushSync(() => {
      // The rows after it move up, so what was found may point elsewhere.
      setFound(null);
      setRemoved(WRITE_COPY.questionRemoved.replace("{n}", String(index + 1)));
      onDraftChange({ type: "QUESTION_REMOVED", index });
    });
    focus(next.kind === "row" ? `question-${next.index}` : "add-question");
  }

  function removeNumber(line: NumberLine, position: number) {
    const next = focusAfterRemove(lines.length, position);
    flushSync(() => {
      setFound(null);
      setRemoved(WRITE_COPY.numberRemoved.replace("{n}", String(position + 1)));
      onDraftChange(line.remove);
    });
    focus(next.kind === "row" ? `number-${next.index}` : "add-number");
  }

  function pressNext() {
    const [first] = problems;
    if (!first) {
      onNext();
      return;
    }
    flushSync(() => setFound(first));
    const { place, index } = first;
    if (place === "none") focus("add-question");
    else if (place === "question" || place === "answer") focus(`${place}-${index}`);
    else focus(`number-${lines.findIndex((line) => line.place === place && line.index === index)}`);
  }

  return (
    <Page
      screen="questions"
      layout="writing"
      header={<Header wordmark={leaving.wordmark} action={leaving.action} />}
      bottomBar={
        <BottomBar
          steps={WRITE_STEPS}
          current="questions"
          stepsLabel={WRITE_COPY.stepsLabel}
          action={
            <>
              <TextButton onClick={onBack}>{WRITE_COPY.backToLetter}</TextButton>
              <Button variant="filled" onClick={pressNext}>
                {WRITE_COPY.next}
              </Button>
            </>
          }
        />
      }
    >
      <h1 ref={heading} className={styles.heading} data-step-heading="" tabIndex={-1}>
        {WRITE_COPY.questionsHeading}
      </h1>
      <p className={styles.intro}>{WRITE_COPY.questionsIntro}</p>
      <div className={styles.panels}>
        {questions.map((question, index) => (
          <QuestionPanel
            key={index}
            id={`${id}-question-${index}`}
            number={index + 1}
            question={question}
            answer={answers[index] ?? ""}
            questionProblem={wordsAt("question", index)}
            answerProblem={wordsAt("answer", index)}
            onQuestionChange={(text) => onDraftChange({ type: "QUESTION_CHANGED", index, text })}
            onAnswerChange={(text) => onDraftChange({ type: "ANSWER_CHANGED", index, text })}
            onRemove={() => removeQuestion(index)}
            questionRef={hold(`question-${index}`)}
            answerRef={hold(`answer-${index}`)}
            column={heading}
          />
        ))}
        {nothingLeft ? (
          <p id={`${id}-none`} className={styles.none}>
            {WRITE_COPY.nothingToAnswer}
          </p>
        ) : null}
      </div>
      <div className={styles.add}>
        {canAdd ? (
          <TextButton
            ref={hold("add-question")}
            aria-describedby={nothingLeft ? `${id}-none` : undefined}
            onClick={() => addQuestion("")}
          >
            {WRITE_COPY.addQuestion}
          </TextButton>
        ) : null}
        <TextButton ref={hold("add-number")} onClick={onOpenNumbers}>
          {WRITE_COPY.addNumber}
        </TextButton>
        {canAdd && offered ? (
          <TextButton onClick={() => addQuestion(offered)}>
            {WRITE_COPY.addPromptQuestion.replace("{text}", offered)}
          </TextButton>
        ) : null}
      </div>
      <NumberList
        id={`${id}-number`}
        lines={lines}
        problemOf={(line) => wordsAt(line.place, line.index)}
        onRemove={removeNumber}
        removeRef={(position) => hold(`number-${position}`)}
      />
      <p role="status" className={styles.hidden}>
        {removed}
      </p>
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
