// Figures as the Numbers screen gets them, for tests. The values are made up.

import { listPickableSeries, type SealFigures } from "@/components/live/catalogue-list";
import { catalogueMetric, makeFigures } from "@/components/live/test-figures.test-data";
import type { LoadedFigures } from "@/lib/figures";

type Metric = ReturnType<typeof catalogueMetric>;

export const FOUR_IDS = ["us-gasoline-regular", "us-diesel", "eu-petrol-euro95", "eu-diesel"];

/** `old` are the ids of fallback figures. */
export function readyWith(figures: LoadedFigures, old: readonly string[] = []) {
  return {
    status: "ready",
    figures,
    pickable: listPickableSeries(figures).map((item) =>
      old.includes(item.metricId)
        ? { ...item, fallbackRetrievedAt: "2026-10-30T14:02:11Z" }
        : item,
    ),
  } satisfies SealFigures;
}

export const loadedWith = (metrics: readonly Metric[]): LoadedFigures =>
  makeFigures(
    metrics.map((metric) => ({
      metric,
      figures: [
        { period: "2026-12-21", value: metric.region === "U.S." ? "2.222" : "1111.5" },
      ],
    })),
  );

export const FOUR = readyWith(loadedWith(FOUR_IDS.map(catalogueMetric)));
