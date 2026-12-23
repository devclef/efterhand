// Static-markup tests for the Author_Question rows in WriteForm (spec 10, C2.1,
// C2.3, C2.13, C9.5). The project has no DOM test library, so these check the
// first render: which rows appear, when the too-long message shows, and
// which figure hint /seal shows.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DEMO_FIGURES } from "@/lib/figures/demo";

import { listPickableSeries } from "./catalogue-list";
import { LIVE_COPY, REAL_COPY } from "./copy";
import { DESK_COPY } from "./desk/copy";
import { figureLimit } from "./form";
import { DEFAULT_QUESTION } from "./occasions";
import type { SealState } from "./seal-machine";
import { INITIAL_TOUCHED, type TouchedState } from "./touched";
import { WriteForm, type WriteFormProps } from "./WriteForm";

const SERIES = listPickableSeries(DEMO_FIGURES);

function formProps(over: Partial<WriteFormProps> = {}): WriteFormProps {
  return {
    series: SERIES,
    state: { tag: "write" } as SealState,
    cryptoLoaded: true,
    onCreatePress: () => {},
    onConfirmPress: () => {},
    realDate: REAL_DATE,
    text: "",
    metricIds: [],
    warningTicked: false,
    backupCardTicked: false,
    onTextChange: () => {},
    onToggleFigure: () => {},
    onWarningChange: () => {},
    onBackupCardChange: () => {},
    ...over,
  };
}

const REAL_DATE = {
  value: null,
  min: "2027-01-01",
  timeZoneFallback: false,
  onChange: () => {},
};

const LONG_QUESTION = "a".repeat(201);

function render(over: Partial<WriteFormProps>): string {
  return renderToStaticMarkup(createElement(WriteForm, formProps(over)));
}

describe("Author_Question rows on the Write step", () => {
  it("shows the prefill row", () => {
    const html = render({ questions: [DEFAULT_QUESTION] });
    expect(html).toContain(LIVE_COPY.authorQuestionsLegend);
    // Static markup escapes the apostrophe in the prefill text.
    expect(html).toContain(DEFAULT_QUESTION.replace(/'/g, "&#x27;"));
  });

  it("shows an answer field under each question with the author's answer in it (spec 15, R7.1)", () => {
    const html = renderToStaticMarkup(
      createElement(WriteForm, {
        ...formProps({
          questions: [DEFAULT_QUESTION],
          answers: ["I was still unsure."],
        }),
        section: "write",
        onNext: () => {},
      }),
    );
    expect(html).toContain(DESK_COPY.answerLabel);
    expect(html).toContain("I was still unsure.</textarea>");
  });

  it("shows no question row when the draft holds none", () => {
    const html = render({ questions: [] });
    expect(html).toContain(LIVE_COPY.authorQuestionsLegend);
    expect(html).not.toContain(
      LIVE_COPY.authorQuestionLabel.replace("{n}", "1"),
    );
  });

  it("shows the too-long message only after the rows were touched", () => {
    const untouched = render({ questions: [LONG_QUESTION] });
    expect(untouched).not.toContain(LIVE_COPY.questionTooLong);
    expect(untouched).toContain(LONG_QUESTION);

    const touched: TouchedState = {
      touched: { questions: true },
      attempted: false,
    };
    const shown = render({ questions: [LONG_QUESTION], touched });
    expect(shown).toContain(LIVE_COPY.questionTooLong);
    expect(shown).toContain(LONG_QUESTION);
  });

  it("shows the too-long message after a seal attempt, even untouched", () => {
    const attempted: TouchedState = { ...INITIAL_TOUCHED, attempted: true };
    const html = render({ questions: [LONG_QUESTION], touched: attempted });
    expect(html).toContain(LIVE_COPY.questionTooLong);
  });
});

describe("the figure hint on /seal (C2.13)", () => {
  it("states that a question allows no figure", () => {
    const limit = figureLimit(SERIES.length);
    const expected =
      limit === 1
        ? REAL_COPY.figuresHintRealOne
        : REAL_COPY.figuresHintReal.replace("{max}", String(limit));
    const html = render({});
    expect(html).toContain(expected);
  });
});
