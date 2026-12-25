// The rules of the Questions screen (spec 22, design.md "Questions"). They sit
// on the tested rules in `live/`, so no limit is written twice. Pure module.

import { MAX_FIGURES } from "@/components/live/constants";
import { LIVE_COPY, SELF_REPORTED_FIELD_NAMES } from "@/components/live/copy";
import { shortPublisher } from "@/components/live/desk/figure-row-text";
import {
  isEmptySelfReportedRow,
  missingSelfReportedFields,
  selfReportedRowProblems,
  validateWrite,
  type WriteProblem,
} from "@/components/live/form";
import type {
  SelfReportedRow,
  WriteDraft,
  WriteDraftEvent,
} from "@/components/live/write-draft";
import { REVEAL_COPY } from "@/components/reveal/copy";
import { displayFigureValue } from "@/components/reveal/display-figure";
import { shortNameFor } from "@/components/reveal/short-names";
import { formatShortDate } from "@/components/ui/letter-date";
import { isFixtureFigure, type LoadedFigures } from "@/lib/figures";

import { WRITE_COPY } from "./copy";

type Asked = Pick<
  WriteDraft,
  "questions" | "answers" | "metricIds" | "selfReported"
>;

/**
 * Where a problem shows. `none` is the text that stands in for the questions.
 * `official` and `own` are lines of the numbers list.
 */
export type ProblemPlace = "question" | "answer" | "none" | "official" | "own";

export interface QuestionsProblem {
  problem: WriteProblem;
  place: ProblemPlace;
  /** The row in the draft's own list. 0 for `none`. */
  index: number;
}

/** What this screen does not ask about, filled in so that it passes. */
const REST_PASSES = { text: "-", metricIds: ["-"], warningTicked: true } as const;

/**
 * Every problem that keeps the writer here, in page order. The letter was
 * checked on its own screen, and the warning belongs to Seal. `sealingDay` is
 * YYYY-MM-DD, as in `validateWrite`.
 */
export function questionsProblems(draft: Asked, sealingDay: string): QuestionsProblem[] {
  // `validateWrite` does not say which row is at fault, so it gets one at a time.
  const rows = draft.questions.flatMap((question, index) =>
    validateWrite({
      ...REST_PASSES,
      questions: [question],
      answers: [draft.answers[index] ?? ""],
    }).map(
      (problem): QuestionsProblem => ({
        problem,
        place: problem === "question_too_long" ? "question" : "answer",
        index,
      }),
    ),
  );
  const whole = validateWrite({
    ...REST_PASSES,
    metricIds: draft.metricIds,
    questions: draft.questions,
  }).flatMap((problem): QuestionsProblem[] => {
    if (problem === "nothing_to_testify") {
      return [{ problem, place: draft.questions.length > 0 ? "question" : "none", index: 0 }];
    }
    return problem === "figures_too_many" ? [{ problem, place: "official", index: 0 }] : [];
  });
  const own = draft.selfReported.flatMap((row, index) =>
    validateWrite({ ...REST_PASSES, selfReported: [row], sealingDay }).map(
      (problem): QuestionsProblem => ({ problem, place: "own", index }),
    ),
  );
  return [...rows, ...whole, ...own];
}

export function isSameProblem(a: QuestionsProblem, b: QuestionsProblem): boolean {
  return a.problem === b.problem && a.place === b.place && a.index === b.index;
}

/** What is wrong with a number of the writer's own, or "" when nothing is. */
function ownNumberWords(row: SelfReportedRow, sealingDay: string): string {
  const missing = missingSelfReportedFields(row);
  if (missing.length > 0) {
    const fields = missing.map((field) => SELF_REPORTED_FIELD_NAMES[field]).join(", ");
    return WRITE_COPY.numberMissing.replace("{fields}", fields);
  }
  const [problem] = Object.values(selfReportedRowProblems(row, sealingDay));
  return problem ? LIVE_COPY[problem] : "";
}

/** The words that show beside the field at fault. */
export function problemWords(
  { problem, index }: QuestionsProblem,
  draft: Asked,
  sealingDay: string,
): string {
  switch (problem) {
    case "question_too_long":
      return WRITE_COPY.questionTooLong;
    case "answer_missing":
      return WRITE_COPY.answerMissing.replace("{n}", String(index + 1));
    case "answer_too_long":
      return WRITE_COPY.answerTooLong;
    case "nothing_to_testify":
      return WRITE_COPY.nothingToAnswer;
    case "figures_too_many":
      return WRITE_COPY.figuresTooMany.replace("{max}", String(MAX_FIGURES));
    case "self_reported_invalid": {
      const row = draft.selfReported[index];
      return row ? ownNumberWords(row, sealingDay) : "";
    }
    // Not asked about here.
    case "letter_empty":
    case "letter_too_long":
    case "warning_unticked":
      return "";
  }
}

/** One number already in the letter, as its line shows it. */
export interface NumberLine {
  place: Extract<ProblemPlace, "official" | "own">;
  /** The row in the draft's own list. */
  index: number;
  text: string;
  /** Where to check an official figure. A number of one's own has none. */
  source?: { label: string; href: string };
  /** For `reduceWriteDraft`: takes the number out. */
  remove: WriteDraftEvent;
}

/** "Name, value · fact · fact", without the parts that are blank. */
const line = (name: string, value: string, facts: readonly string[]): string => {
  const written = (part: string) => part !== "";
  return [[name, value].filter(written).join(", "), ...facts].filter(written).join(" · ");
};

function officialLine(
  metricId: string,
  index: number,
  figures: LoadedFigures | null,
): NumberLine {
  const shared = {
    place: "official",
    index,
    remove: { type: "FIGURE_TOGGLED", metricId },
  } as const;
  const series = figures?.series.get(metricId);
  const figure = series?.figures.at(-1);
  const name = shortNameFor(metricId, series?.metric.display_name ?? metricId);
  if (!series || figure?.kind !== "official") {
    return { ...shared, text: WRITE_COPY.numberUnavailable.replace("{name}", () => name) };
  }
  const shown = displayFigureValue(figure.value, figure.unit, figure.region);
  const date = formatShortDate(figure.period) || figure.period;
  return {
    ...shared,
    text: line(name, `${shown.text} ${shown.unit}`, [
      series.period_type === "weekly" ? WRITE_COPY.numberWeek.replace("{date}", date) : date,
      figure.region,
      // Another unit than the source's is said, never only shown.
      shown.unit === figure.unit
        ? ""
        : REVEAL_COPY.asPublished
            .replace("{value}", figure.value)
            .replace("{unit}", figure.unit),
      isFixtureFigure(figure) ? WRITE_COPY.numberFixture : "",
    ]),
    source: {
      label: WRITE_COPY.numberSource.replace("{source}", shortPublisher(figure.source)),
      href: figure.source_url,
    },
  };
}

function ownLine(row: SelfReportedRow, index: number): NumberLine {
  const text = (field: keyof SelfReportedRow) => row[field].trim();
  return {
    place: "own",
    index,
    // As typed: nothing is rounded, grouped or put in another unit.
    text: line(text("name"), `${text("value")} ${text("unit")}`.trim(), [
      formatShortDate(text("period")) || text("period"),
      text("region"),
      WRITE_COPY.numberSelfReported,
    ]),
    remove: { type: "SELF_REPORTED_REMOVED", index },
  };
}

/**
 * The numbers in the letter, official ones first, each in the order it was
 * added. A row of one's own that is still blank is no number yet. `figures` is
 * null while they are not loaded.
 */
export function numberLines(
  draft: Pick<WriteDraft, "metricIds" | "selfReported">,
  figures: LoadedFigures | null,
): NumberLine[] {
  return [
    ...draft.metricIds.map((id, index) => officialLine(id, index, figures)),
    ...draft.selfReported.flatMap((row, index) =>
      isEmptySelfReportedRow(row) ? [] : [ownLine(row, index)],
    ),
  ];
}
