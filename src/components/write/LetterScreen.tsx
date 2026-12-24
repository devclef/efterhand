"use client";

// The first screen of writing a letter: its name and its text (spec 22,
// design.md "Letter"). The parent owns the draft and what the prompts did, so
// both survive a visit to another step. Nothing here is stored or sent.

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { OCCASIONS, type OccasionId } from "@/components/live/occasions";
import type { WriteDraft, WriteDraftEvent } from "@/components/live/write-draft";
import { BottomBar } from "@/components/shell/BottomBar";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";

import { WRITE_COPY } from "./copy";
import { keepAboveBar, useGrowingField } from "./growing-field";
import { LetterField } from "./LetterField";
import {
  choosePrompt,
  hasAnythingTyped,
  letterProblem,
  type PromptMemory,
} from "./letter-rules";
import { onEscape, pressNext } from "./letter-screen-control";
import styles from "./LetterScreen.module.css";
import { useLeaving } from "./use-leaving";

const STEPS = [
  { id: "letter", label: WRITE_COPY.stepLetter },
  { id: "questions", label: WRITE_COPY.stepQuestions },
  { id: "seal", label: WRITE_COPY.stepSeal },
] as const;

export interface LetterScreenProps {
  draft: WriteDraft;
  /** For `reduceWriteDraft`, which also holds the name to its limit. */
  onDraftChange: (event: WriteDraftEvent) => void;
  promptMemory: PromptMemory;
  onPromptMemoryChange: (memory: PromptMemory) => void;
  /** Called only when the letter has no problem. */
  onNext: () => void;
}

export function LetterScreen({
  draft,
  onDraftChange,
  promptMemory,
  onPromptMemoryChange,
  onNext,
}: LetterScreenProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const problemText = useRef<HTMLParagraphElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const promptButton = useRef<HTMLButtonElement>(null);
  const firstPrompt = useRef<HTMLButtonElement>(null);

  const [promptsOpen, setPromptsOpen] = useState(false);
  const [showProblem, setShowProblem] = useState(false);

  const leaving = useLeaving(hasAnythingTyped(draft));

  const problem = letterProblem(draft.text);
  // Once fixed, a new problem waits for the next press of Next.
  if (showProblem && problem === null) setShowProblem(false);

  useGrowingField({ field, holder, column: heading, bar }, draft.text);

  useEffect(() => {
    if (!promptsOpen) return;
    return onEscape(document, () => {
      setPromptsOpen(false);
      promptButton.current?.focus();
    });
  }, [promptsOpen]);

  // The list comes before its button, so opening it moves focus there.
  // flushSync: only what is on the page can take focus or be scrolled to.
  function togglePrompts() {
    flushSync(() => setPromptsOpen(!promptsOpen));
    if (!promptsOpen) firstPrompt.current?.focus({ preventScroll: true });
  }

  function choose(occasion: OccasionId) {
    const { event, memory } = choosePrompt(draft, promptMemory, occasion);
    flushSync(() => {
      onDraftChange(event);
      onPromptMemoryChange(memory);
      setPromptsOpen(false);
    });
    field.current?.focus({ preventScroll: true });
  }

  function sayProblem() {
    flushSync(() => setShowProblem(true));
    field.current?.focus({ preventScroll: true });
    // Under a long letter the words can be below the window.
    if (problemText.current && bar.current) {
      keepAboveBar(problemText.current, bar.current, window);
    }
  }

  return (
    <Page
      screen="letter"
      layout="writing"
      header={<Header wordmark={leaving.wordmark} action={leaving.action} />}
      bottomBar={
        <div ref={bar}>
          <ul
            id={`${id}-prompts`}
            aria-label={WRITE_COPY.prompt}
            hidden={!promptsOpen}
            className={styles.prompts}
          >
            {OCCASIONS.map((occasion, index) => (
              <li key={occasion.id}>
                <TextButton
                  ref={index === 0 ? firstPrompt : undefined}
                  onClick={() => choose(occasion.id)}
                >
                  {occasion.label}
                </TextButton>
              </li>
            ))}
          </ul>
          <BottomBar
            steps={STEPS}
            current="letter"
            stepsLabel={WRITE_COPY.stepsLabel}
            action={
              <>
                <TextButton
                  ref={promptButton}
                  aria-expanded={promptsOpen}
                  aria-controls={`${id}-prompts`}
                  onClick={togglePrompts}
                >
                  {WRITE_COPY.prompt}
                </TextButton>
                <Button
                  variant="filled"
                  onClick={() => pressNext(draft.text, { onNext, onProblem: sayProblem })}
                >
                  {WRITE_COPY.next}
                </Button>
              </>
            }
          />
        </div>
      }
    >
      <h1 ref={heading} className={styles.heading}>
        <label htmlFor={`${id}-name`} className={styles.hidden}>
          {WRITE_COPY.nameLabel}
        </label>
        {/* No maxLength: it counts an emoji as two. The reducer has the limit. */}
        <input
          id={`${id}-name`}
          name="letter-name"
          type="text"
          autoComplete="off"
          placeholder={WRITE_COPY.nameLabel}
          value={draft.name}
          onChange={(event) =>
            onDraftChange({ type: "NAME_CHANGED", name: event.target.value })
          }
          className={styles.name}
        />
      </h1>
      <LetterField
        id={`${id}-letter`}
        text={draft.text}
        problem={showProblem ? problem : null}
        onChange={(text) => onDraftChange({ type: "TEXT_CHANGED", text })}
        fieldRef={field}
        holderRef={holder}
        problemRef={problemText}
      />
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
