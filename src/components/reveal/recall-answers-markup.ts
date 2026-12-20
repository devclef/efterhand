// Test helper: renders the recalled answers of a record through AnswerList,
// the component the reveal uses for "Your testimony". It maps number answers
// the same way Reveal.tsx does (metric name, unit, the stored value and the
// Kept_Sample flag), so the tests read the markup the judge sees.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { displayUnitFor } from "@/components/ceremony/recall/unit-ranges";
import type { RecallRecordV1, RecallRecordV2 } from "@/lib/recall";

import { AnswerList, type AnswerListItem } from "./AnswerList";
import { isKeptSample } from "./kept-sample";
import type { Opened } from "./opening-machine";

export function recallAnswerItems(
  opened: Opened,
  record: RecallRecordV1 | RecallRecordV2,
): AnswerListItem[] {
  const unitByMetricId = new Map<string, string>();
  const nameByMetricId = new Map<string, string>();
  for (const metric of opened.payload.metrics) {
    unitByMetricId.set(metric.id, metric.unit);
    nameByMetricId.set(metric.id, metric.display_name);
  }
  const answerByQuestionId = new Map(
    record.answers.map((answer) => [answer.question_id, answer] as const),
  );
  return opened.payload.recall_questions.flatMap((question): AnswerListItem[] => {
    if (question.answer_type !== "number") return [];
    const unit = unitByMetricId.get(question.metric_id);
    if (unit === undefined) return [];
    const answer = answerByQuestionId.get(question.id);
    return [
      {
        kind: "number",
        name: nameByMetricId.get(question.metric_id) ?? unit,
        markValue:
          answer !== undefined && answer.kind === "number"
            ? answer.value
            : undefined,
        unit: displayUnitFor(unit),
        sample: isKeptSample(answer),
      },
    ];
  });
}

/** The recalled answers for one opened letter and record, as an element. */
export function recallAnswersElement(
  opened: Opened,
  record: RecallRecordV1 | RecallRecordV2,
) {
  return createElement(AnswerList, { items: recallAnswerItems(opened, record) });
}

/** The markup of the recalled answers for one opened letter and record. */
export function renderRecallAnswers(
  opened: Opened,
  record: RecallRecordV1 | RecallRecordV2,
): string {
  return renderToStaticMarkup(recallAnswersElement(opened, record));
}
