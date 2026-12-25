// The rules of the Numbers screen (spec 22, design.md "Numbers"). They sit on
// the tested rules in `live/`, so no limit is written twice. Pure module.

import {
  groupPickable,
  regionGroupFor,
  type RegionGroup,
  type SealFigures,
} from "@/components/live/catalogue-list";
import { pickerHint } from "@/components/live/figure-hint";
import {
  SELF_REPORTED_FIELDS,
  figureLimit,
  isEmptySelfReportedRow,
  missingSelfReportedFields,
  selfReportedRowProblems,
  type SelfReportedProblem,
} from "@/components/live/form";
import {
  emptySelfReportedRow,
  type SelfReportedField,
  type SelfReportedRow,
} from "@/components/live/write-draft";
import { shortNameFor } from "@/components/reveal/short-names";
import { formatShortDate } from "@/components/ui/letter-date";

import { WRITE_COPY } from "./copy";
import { figureFacts, type OfficialFigure } from "./figure-facts";

/** The rows that show before "Show {n} more" is pressed. */
export const FIRST_ROWS = 2;

/** One official figure, as its row shows it. */
export interface OfficialRow {
  metricId: string;
  name: string;
  /** Value with unit, period, region and publisher, then what applies only to some. */
  facts: string;
  /** The figure as published, for Source details. */
  figure: OfficialFigure;
}

export interface OfficialGroup {
  key: RegionGroup | "other";
  /** Set when both regions show. */
  heading: string | null;
  rows: OfficialRow[];
}

export interface OfficialView {
  groups: OfficialGroup[];
  /** The rows behind "Show {n} more", in page order. */
  hidden: string[];
  /** The most figures a letter may have here. */
  limit: number;
  /** Whether to say that newer figures are not fetched yet. */
  hasFallback: boolean;
}

const HEADING: Record<RegionGroup, string> = {
  us: WRITE_COPY.regionUs,
  eu: WRITE_COPY.regionEu,
};

/**
 * The rows to show. `shown` are the figures that never hide: the ticked ones,
 * and those ticked when the screen opened, so a row does not go away under the
 * writer who unticks it.
 */
export function officialView(
  figures: SealFigures,
  shown: readonly string[],
  open: boolean,
): OfficialView {
  const ready = figures.status === "ready" ? figures : null;
  // Without its source a value may not show, so such a figure is not offered.
  const official = new Map<string, OfficialFigure>();
  for (const [id, { figures: its }] of ready?.figures.series ?? []) {
    const latest = its.at(-1);
    if (latest?.kind === "official") official.set(id, latest);
  }
  const pickable = (ready?.pickable ?? []).filter(({ metricId }) => official.has(metricId));
  const hasFallback = pickable.some((item) => item.fallbackRetrievedAt !== undefined);

  const inOrder = [
    ...groupPickable(pickable).flatMap(({ series }) => series),
    ...pickable.filter(({ region }) => regionGroupFor(region) === null),
  ];
  const isShown = (id: string, index: number) => open || index < FIRST_ROWS || shown.includes(id);
  const visible = inOrder.filter(({ metricId }, index) => isShown(metricId, index));

  const rowsOf = (items: typeof pickable): OfficialRow[] =>
    items.flatMap(({ metricId, displayName, periodType }) => {
      const figure = official.get(metricId);
      if (!figure) return [];
      const facts = figureFacts({ period_type: periodType }, figure);
      const retrieved = WRITE_COPY.figureRetrieved.replace(
        "{date}",
        formatShortDate(figure.retrieved_at),
      );
      return {
        metricId,
        name: shortNameFor(metricId, displayName),
        facts: [
          facts.value,
          facts.period,
          facts.region,
          facts.publisher,
          facts.published,
          // The note says that each figure shows it.
          hasFallback ? retrieved : "",
          facts.fixture,
        ]
          .filter(Boolean)
          .join(" · "),
        figure,
      };
    });

  const regions = groupPickable(visible);
  const other = visible.filter(({ region }) => regionGroupFor(region) === null);
  return {
    groups: [
      ...regions.map(({ group, series }) => ({
        key: group,
        heading: regions.length > 1 ? HEADING[group] : null,
        rows: rowsOf(series),
      })),
      // A region without a heading of its own gets none made up. Its rows say it.
      ...(other.length > 0 ? [{ key: "other" as const, heading: null, rows: rowsOf(other) }] : []),
    ],
    hidden: inOrder
      .filter(({ metricId }, index) => !isShown(metricId, index))
      .map(({ metricId }) => metricId),
    limit: figureLimit(pickable.length),
    hasFallback,
  };
}

/** The one line about the figures as a whole, or "". */
export function officialMessage(
  status: SealFigures["status"],
  limit: number,
  tickedCount: number,
): string {
  if (status === "loading") return WRITE_COPY.figuresLoading;
  if (status === "failed") return WRITE_COPY.figuresFailed;
  const hint = pickerHint(limit);
  if (hint.key === "none") return WRITE_COPY.figuresNone;
  if (tickedCount < limit) return "";
  return hint.key === "one"
    ? WRITE_COPY.figuresLimitOne
    : WRITE_COPY.figuresLimit.replace("{max}", String(hint.max));
}

/**
 * The own number as its fields show it. A blank one shows the sealing day as
 * its period, unless the writer emptied that field themselves.
 */
export function shownOwnNumber(
  row: SelfReportedRow | undefined,
  sealingDay: string,
  periodEmptied: boolean,
): SelfReportedRow {
  const typed = row ?? emptySelfReportedRow();
  const prefill = isEmptySelfReportedRow(typed) && !periodEmptied;
  return prefill ? { ...typed, period: sealingDay } : typed;
}

const FIELD_WORDS: Record<SelfReportedProblem, string> = {
  selfReportedTextLength: WRITE_COPY.ownText,
  selfReportedValue: WRITE_COPY.ownValue,
  selfReportedPeriod: WRITE_COPY.ownPeriodProblem,
};

export interface OwnNumberProblems {
  /** The fields at fault, in page order. */
  fields: SelfReportedField[];
  /** What to say under each of them. */
  words: Partial<Record<SelfReportedField, string>>;
  /** Whether a field is still empty. */
  unfinished: boolean;
}

/** What keeps the own number out of the letter, or null. A blank one is fine. */
export function ownNumberProblems(
  row: SelfReportedRow | undefined,
  sealingDay: string,
): OwnNumberProblems | null {
  if (!row || isEmptySelfReportedRow(row)) return null;
  const problems = selfReportedRowProblems(row, sealingDay);
  const fields = SELF_REPORTED_FIELDS.filter((field) => problems[field]);
  if (fields.length === 0) return null;
  const words: OwnNumberProblems["words"] = {};
  for (const field of fields) {
    const problem = problems[field];
    if (problem) words[field] = FIELD_WORDS[problem];
  }
  return { fields, words, unfinished: missingSelfReportedFields(row).length > 0 };
}
