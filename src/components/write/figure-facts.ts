// What Questions and Numbers both say about an official figure, in the same
// words (spec 22, design.md "Numbers"; data-integrity.md). Pure module.

import { shortPublisher } from "@/components/live/desk/figure-row-text";
import { REVEAL_COPY } from "@/components/reveal/copy";
import { displayFigureValue } from "@/components/reveal/display-figure";
import { formatShortDate } from "@/components/ui/letter-date";
import { isFixtureFigure, type LoadedSeries } from "@/lib/figures";

import { WRITE_COPY } from "./copy";

type Figure = LoadedSeries["figures"][number];
export type OfficialFigure = Extract<Figure, { kind: "official" }>;

export interface FigureFacts {
  /** The value with its unit. */
  value: string;
  period: string;
  region: string;
  publisher: string;
  /** The value as published when `value` is in another unit, else "". */
  published: string;
  /** The label of fixture data, else "". */
  fixture: string;
}

/** The value and unit exactly as the source has them. */
export const asPublished = ({ value, unit }: Pick<OfficialFigure, "value" | "unit">): string =>
  REVEAL_COPY.asPublished.replace("{value}", value).replace("{unit}", unit);

export function figureFacts(
  { period_type }: Pick<LoadedSeries, "period_type">,
  figure: OfficialFigure,
): FigureFacts {
  const shown = displayFigureValue(figure.value, figure.unit, figure.region);
  const date = formatShortDate(figure.period) || figure.period;
  return {
    value: `${shown.text} ${shown.unit}`,
    period: period_type === "weekly" ? WRITE_COPY.numberWeek.replace("{date}", date) : date,
    region: figure.region,
    publisher: shortPublisher(figure.source),
    // Another unit than the source's is said, never only shown.
    published: shown.unit === figure.unit ? "" : asPublished(figure),
    fixture: isFixtureFigure(figure) ? WRITE_COPY.numberFixture : "",
  };
}
