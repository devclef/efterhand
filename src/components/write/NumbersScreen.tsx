"use client";

// Adding a number from today (spec 22, design.md "Numbers"). Part of the
// Questions step, so Done goes back there. The parent owns the draft and the
// figures. Nothing typed here is stored or sent.

import { useId, useState } from "react";
import { flushSync } from "react-dom";

import type { SealFigures } from "@/components/live/catalogue-list";
import type {
  SelfReportedField,
  WriteDraft,
  WriteDraftEvent,
} from "@/components/live/write-draft";
import { BottomBar } from "@/components/shell/BottomBar";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { Page } from "@/components/shell/Page";

import { WRITE_COPY } from "./copy";
import {
  officialMessage,
  officialView,
  ownNumberProblems,
  shownOwnNumber,
} from "./numbers-rules";
import styles from "./NumbersScreen.module.css";
import { OfficialFigures } from "./OfficialFigures";
import { OwnNumber } from "./OwnNumber";
import { WRITE_STEPS } from "./steps";
import type { Leaving } from "./use-leaving";

/** What can take focus: a figure's box, its Source details or an own field. */
type Control = `${"box" | "details" | "own"}-${string}`;

export interface NumbersScreenProps {
  draft: WriteDraft;
  /** For `reduceWriteDraft`, which also holds the figures to their limit. */
  onDraftChange: (event: WriteDraftEvent) => void;
  /** From `sealFiguresFrom`. */
  figures: SealFigures;
  /** The writer's own day, YYYY-MM-DD. A number of their own may not be later. */
  sealingDay: string;
  /** From `useLeaving`, in the parent that stays through all the steps. */
  leaving: Leaving;
  /** Back to Questions. Never called with a number that is half filled in. */
  onDone: () => void;
}

export function NumbersScreen({
  draft,
  onDraftChange,
  figures,
  sealingDay,
  leaving,
  onDone,
}: NumbersScreenProps) {
  const id = useId();
  const [controls] = useState(() => new Map<Control, HTMLElement>());
  const [open, setOpen] = useState(false);
  /** Ticked when the screen opened. Unticking one does not hide it. */
  const [tickedBefore] = useState(draft.metricIds);
  const [periodEmptied, setPeriodEmptied] = useState(false);
  /** Done was pressed with a problem that is still there. */
  const [showProblems, setShowProblems] = useState(false);

  const view = officialView(figures, [...tickedBefore, ...draft.metricIds], open);
  const [ownRow] = draft.selfReported;
  const own = shownOwnNumber(ownRow, sealingDay, periodEmptied);
  const problems = ownNumberProblems(ownRow, sealingDay);
  // Once fixed, a new problem waits for the next press of Done.
  if (showProblems && problems === null) setShowProblems(false);

  const hold = (control: Control) => (element: HTMLElement | null) => {
    if (element) controls.set(control, element);
    else controls.delete(control);
  };

  // flushSync: only what is on the page can take focus.
  function showMore() {
    const [first] = view.hidden;
    flushSync(() => setOpen(true));
    // The button is gone. At the limit the box is disabled and takes no focus.
    const atLimit = draft.metricIds.length >= view.limit;
    controls.get(`${atLimit ? "details" : "box"}-${first}`)?.focus();
  }

  function changeOwn(field: SelfReportedField, text: string) {
    if (field === "period") setPeriodEmptied(text.trim() === "");
    onDraftChange({ type: "OWN_NUMBER_TYPED", row: { ...own, [field]: text }, sealingDay });
  }

  function pressDone() {
    if (!problems) {
      onDone();
      return;
    }
    flushSync(() => setShowProblems(true));
    controls.get(`own-${problems.fields[0]}`)?.focus();
  }

  return (
    <Page
      screen="numbers"
      layout="writing"
      header={<Header wordmark={leaving.wordmark} action={leaving.action} />}
      bottomBar={
        <BottomBar
          steps={WRITE_STEPS}
          current="questions"
          stepsLabel={WRITE_COPY.stepsLabel}
          action={
            <Button variant="filled" onClick={pressDone}>
              {WRITE_COPY.done}
            </Button>
          }
        />
      }
    >
      <h1 className={styles.heading} data-step-heading="" tabIndex={-1}>
        {WRITE_COPY.numbersHeading}
      </h1>
      <p className={styles.intro}>{WRITE_COPY.numbersIntro}</p>
      <OfficialFigures
        id={`${id}-official`}
        view={view}
        message={officialMessage(figures.status, view.limit, draft.metricIds.length)}
        ticked={draft.metricIds}
        onToggle={(metricId) =>
          onDraftChange({ type: "FIGURE_TOGGLED", metricId, limit: view.limit })
        }
        onShowMore={showMore}
        boxRef={(metricId) => hold(`box-${metricId}`)}
        detailsRef={(metricId) => hold(`details-${metricId}`)}
      />
      <OwnNumber
        id={`${id}-own`}
        row={own}
        problems={showProblems ? problems : null}
        onChange={changeOwn}
        fieldRef={(field) => hold(`own-${field}`)}
      />
      <LeaveDialog {...leaving.dialog} />
    </Page>
  );
}
