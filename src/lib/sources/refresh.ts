// Append-only refresh logic for the real figures file (spec 04-real-figures,
// task 4). This is a pure dev-side module: it takes the figures already on disk
// and the freshly-downloaded series, and decides which periods are new, which
// are revisions to leave untouched, which are gaps, and which would be a
// backfill that fails the run. It serialises the merged file deterministically.
//
// Pure module. It imports only `@/lib/figures` (CATALOGUE, loadFigureFile),
// the sealed-letter figure type from `@/lib/seal-format`, and the SourceFigure
// type from `./types`. It performs no network request and never touches
// `node:fs`: reading and writing the file is the caller's job (the script
// entry in task 5). Nothing here depends on the browser or the server runtime.
//
// Data integrity (data-integrity.md, neutrality.md): existing figures are
// carried through exactly as parsed — their `value` and `retrieved_at` are
// never recomputed. No number is invented, estimated or filled. The report
// wording states only what happened to each period and never says a value
// rose, fell, improved, worsened, corrected or revised.

import { CATALOGUE, loadFigureFile } from "@/lib/figures";
import type { FigureV1 } from "@/lib/seal-format";

import { COVERAGE_START } from "./coverage-start";
import { validateFreshSeries } from "./validate";
import type { SourceFigure } from "./types";

// `loadFigureFile` is part of this module's documented `@/lib/figures` surface
// (it validates a serialised file when prefetch.ts, task 5, round-trips the
// output). It is referenced here so the import stays used; `mergeRefresh` and
// `serialiseFigureFile` below use CATALOGUE directly.
void loadFigureFile;

// --- Types -------------------------------------------------------------------

/**
 * One series as freshly downloaded: its catalogue metric id, the points read
 * from the source (ascending by `period`), the UTC time the file it came from
 * was downloaded (`YYYY-MM-DDTHH:MM:SSZ`), and the series' reference URL.
 */
export interface FreshSeries {
  metricId: string;
  points: SourceFigure[];
  downloadedAt: string;
  sourceUrl: string;
}

/**
 * What a merge did, for printing and for tests. Every list is in catalogue
 * order, then `period` ascending. `perSeries` has one entry per catalogue
 * series that produced at least one added figure; `first`/`last` are the
 * earliest and latest added periods for that series.
 */
export interface Report {
  perSeries: {
    metricId: string;
    kept: number;
    added: number;
    first: string;
    last: string;
  }[];
  gaps: { metricId: string; period: string; reason: string }[];
  revisions: {
    metricId: string;
    period: string;
    committed: string;
    source: string;
  }[];
  missingFromSource: { metricId: string; period: string }[];
  backfills: { metricId: string; period: string; latest: string }[];
}

/**
 * The outcome of a merge. `ok: false` is returned only when a backfill was
 * detected (`report.backfills` is non-empty): in that case no figures are
 * returned at all, not even the later periods. Otherwise `ok: true` carries
 * every existing figure unchanged plus the added ones.
 */
export type MergeResult =
  | { ok: true; figures: FigureV1[]; report: Report }
  | { ok: false; report: Report };

// --- Report wording ----------------------------------------------------------

/**
 * One report line to format, as a discriminated union on `kind`. Each shape
 * matches an item in {@link Report}; `added` carries the `perSeries` counts.
 */
export type ReportLine =
  | {
      kind: "revision";
      metricId: string;
      period: string;
      committed: string;
      source: string;
    }
  | { kind: "backfill"; metricId: string; period: string; latest: string }
  | {
      kind: "added";
      metricId: string;
      added: number;
      first: string;
      last: string;
    }
  | { kind: "gap"; metricId: string; period: string; reason: string }
  | { kind: "missing-from-source"; metricId: string; period: string };

/**
 * Produce the one fixed line form for a report item (design.md "Report
 * wording"). The text is neutral: it states what happened to a period and
 * never says a value rose, fell, improved, worsened, corrected or revised.
 *
 *   revision <metricId> <period> committed <committed> source now shows <source>
 *   backfill <metricId> <period> latest <latest>
 *   added <metricId> <added> first <first> last <last>
 *   gap <metricId> <period> <reason>
 *   missing-from-source <metricId> <period>
 */
export function formatReportLine(line: ReportLine): string {
  switch (line.kind) {
    case "revision":
      return `revision ${line.metricId} ${line.period} committed ${line.committed} source now shows ${line.source}`;
    case "backfill":
      return `backfill ${line.metricId} ${line.period} latest ${line.latest}`;
    case "added":
      return `added ${line.metricId} ${line.added} first ${line.first} last ${line.last}`;
    case "gap":
      return `gap ${line.metricId} ${line.period} ${line.reason}`;
    case "missing-from-source":
      return `missing-from-source ${line.metricId} ${line.period}`;
  }
}

// --- Merge and serialise (implemented in tasks 3 and 4) ----------------------

/** True when `a` was retrieved strictly later than `b` (string order of UTC time). */
function retrievedAfter(a: FigureV1, b: FigureV1): boolean {
  const at = a.kind === "official" ? a.retrieved_at : "";
  const bt = b.kind === "official" ? b.retrieved_at : "";
  return at > bt;
}

/**
 * Build one official figure from the catalogue metric and a fresh series'
 * download provenance. Used for newly added periods.
 */
function officialFigure(
  series: CatalogueSeriesLike,
  period: string,
  value: string,
  freshSeries: FreshSeries,
): FigureV1 {
  return {
    kind: "official",
    metric_id: series.metric.id,
    value,
    unit: series.metric.unit,
    region: series.metric.region,
    period,
    source: series.metric.source,
    series_id: series.metric.series_id,
    retrieved_at: freshSeries.downloadedAt,
    source_url: freshSeries.sourceUrl,
  };
}

/** The part of a Catalogue entry {@link officialFigure} reads. */
type CatalogueSeriesLike = {
  metric: {
    id: string;
    unit: string;
    region: string;
    source: string;
    series_id: string;
  };
};

/**
 * Merge freshly-downloaded series into the existing figures, append-only, with
 * backfill refusal (design.md "Append-only merge with backfill refusal", D5).
 *
 * The catalogue is walked in its own order; for each series its existing
 * figures and the matching fresh series are reconciled:
 *
 *  - A fresh point whose `metric_id|period` key already exists is a revision
 *    when its value differs; the revision is reported and no figure is added.
 *    The committed figure is kept exactly as parsed — its `value` and
 *    `retrieved_at` are never recomputed or replaced.
 *  - A fresh point earlier than the series' latest existing period is a
 *    backfill: it is reported with that latest period, and nothing is added.
 *  - Otherwise the fresh point is added as a new official figure built from the
 *    catalogue metric and the fresh series' `downloadedAt` / `sourceUrl`.
 *  - An existing figure with no matching fresh point is reported as
 *    missing-from-source and kept.
 *
 * If any backfill was reported the run fails: `{ ok: false, report }` is
 * returned and no figure at all is produced, not even later periods. Otherwise
 * every existing figure is carried through unchanged plus the added ones.
 *
 * Period comparison is a plain string comparison of the `YYYY-MM-DD` form, the
 * same order `loadFigureFile` sorts weekly series by.
 */
export function mergeRefresh(
  existing: readonly FigureV1[],
  fresh: readonly FreshSeries[],
): MergeResult {
  const key = (metricId: string, period: string): string =>
    `${metricId}|${period}`;

  // Index existing figures by key so revision and missing-from-source checks
  // are O(1), and keep them grouped per metric for the per-series pass. A
  // period may hold several rows (Revision_Rows); the newest-`retrieved_at` row
  // is the one a fresh value is compared with.
  const newestByKey = new Map<string, FigureV1>();
  const existingByMetric = new Map<string, FigureV1[]>();
  for (const fig of existing) {
    const k = key(fig.metric_id, fig.period);
    const current = newestByKey.get(k);
    if (current === undefined || retrievedAfter(fig, current)) {
      newestByKey.set(k, fig);
    }
    const group = existingByMetric.get(fig.metric_id);
    if (group) group.push(fig);
    else existingByMetric.set(fig.metric_id, [fig]);
  }

  // Index the fresh series by metric id. A catalogue series with no fresh
  // series simply has no new points. A series that fails the shared per-series
  // validation is left out entirely, so none of its points are stored (R20.6).
  const freshByMetric = new Map<string, FreshSeries>();
  for (const series of fresh) {
    if (validateFreshSeries(series).ok) freshByMetric.set(series.metricId, series);
  }

  const report: Report = {
    perSeries: [],
    gaps: [],
    revisions: [],
    missingFromSource: [],
    backfills: [],
  };

  const added: FigureV1[] = [];

  for (const series of CATALOGUE) {
    const metricId = series.metric.id;
    const existingGroup = existingByMetric.get(metricId) ?? [];
    const freshSeries = freshByMetric.get(metricId);

    // The greatest existing period for this series, or none. String compare of
    // YYYY-MM-DD, matching loadFigureFile's weekly ordering.
    let latest: string | null = null;
    for (const fig of existingGroup) {
      if (latest === null || fig.period > latest) latest = fig.period;
    }

    // Which periods the fresh series actually carries, so existing figures
    // absent from it can be reported missing-from-source.
    const freshPeriods = new Set<string>();

    // The added periods for this series, for the per-series summary. Fresh
    // points are ascending by `period` (the adapters sort them), so the first
    // and last added keep that order.
    let seriesFirstAdded: string | null = null;
    let seriesLastAdded: string | null = null;
    let seriesAddedCount = 0;

    if (freshSeries) {
      for (const point of freshSeries.points) {
        freshPeriods.add(point.period);
        const existingFig = newestByKey.get(key(metricId, point.period));

        if (existingFig) {
          // Present already: a changed value is reported as a revision and no
          // figure is added. The committed row keeps its value and retrieved_at
          // exactly as parsed (R20.17). An equal value adds nothing either.
          if (existingFig.value !== point.value) {
            report.revisions.push({
              metricId,
              period: point.period,
              committed: existingFig.value,
              source: point.value,
            });
          }
          continue;
        }

        if (latest !== null && point.period < latest) {
          // Earlier than the latest existing period: a backfill. Report it and
          // add nothing.
          report.backfills.push({ metricId, period: point.period, latest });
          continue;
        }

        // A genuinely new period at or after `latest` (or the first run, where
        // `latest` is none): add it as an official figure built from the
        // catalogue metric and the fresh series' download provenance.
        added.push(
          officialFigure(series, point.period, point.value, freshSeries),
        );
        seriesAddedCount += 1;
        if (seriesFirstAdded === null) seriesFirstAdded = point.period;
        seriesLastAdded = point.period;
      }
    }

    // Existing figures with no matching fresh point are missing-from-source.
    // A period present in `existing` whose fresh point was a gap (never in
    // `freshSeries.points`) falls here, not under revision.
    for (const fig of existingGroup) {
      if (freshSeries && !freshPeriods.has(fig.period)) {
        report.missingFromSource.push({ metricId, period: fig.period });
      }
    }

    if (seriesAddedCount > 0) {
      report.perSeries.push({
        metricId,
        kept: existingGroup.length,
        added: seriesAddedCount,
        first: seriesFirstAdded as string,
        last: seriesLastAdded as string,
      });
    }
  }

  // A backfill fails the whole run: nothing is written, not even later periods.
  if (report.backfills.length > 0) {
    return { ok: false, report };
  }

  // Every existing figure is carried through exactly as parsed, plus the added
  // ones. Serialisation (task 4) imposes the final catalogue/period order.
  const figures: FigureV1[] = [...existing, ...added];
  return { ok: true, figures, report };
}

/**
 * The fixed, neutral `note` for the real fuel-figures file (design.md
 * "Deterministic serialisation"). It states what wrote the file and that
 * existing figures are never changed; it says nothing about any value rising,
 * falling, improving, worsening, being corrected or revised. Under 500
 * characters (data-integrity.md, neutrality.md).
 */
const FIGURE_FILE_NOTE =
  "Official weekly fuel prices from the U.S. EIA and the European Commission " +
  `Weekly Oil Bulletin, from ${COVERAGE_START}. Written by scripts/prefetch-figures; ` +
  "existing figures are never changed.";

/**
 * Catalogue position of each metric id, used to order figures. A metric id not
 * in the catalogue sorts after every catalogued one (it should never occur for
 * a figure built from the catalogue, but ordering must still be total).
 */
const CATALOGUE_INDEX = new Map<string, number>(
  CATALOGUE.map((series, index) => [series.metric.id, index]),
);

function catalogueIndex(metricId: string): number {
  const index = CATALOGUE_INDEX.get(metricId);
  return index === undefined ? CATALOGUE.length : index;
}

/**
 * Serialise figures to the deterministic figure-file layout and key order
 * (design.md "Deterministic serialisation", R1.9).
 *
 * The output is byte-identical for the same set of figures regardless of the
 * input order: a fresh array is built and sorted by catalogue position of
 * `metric_id`, then `period` ascending (string order of `YYYY-MM-DD`). Each
 * figure is `JSON.stringify` of an object built in the fixed key order
 * `kind, metric_id, value, unit, region, period, source, series_id,
 * retrieved_at, source_url` — never relying on the key insertion order of the
 * parsed input. Top-level keys are `fixture`, `note`, `series`, `figures`,
 * followed by a final newline. Serialising the parse of a serialisation gives
 * identical bytes.
 */
export function serialiseFigureFile(figures: readonly FigureV1[]): string {
  // Build a fresh, fully-ordered array. Never mutate the input and never rely
  // on its ordering.
  const ordered = [...figures].sort((a, b) => {
    const ai = catalogueIndex(a.metric_id);
    const bi = catalogueIndex(b.metric_id);
    if (ai !== bi) return ai - bi;
    if (a.metric_id !== b.metric_id)
      return a.metric_id < b.metric_id ? -1 : 1;
    if (a.period !== b.period) return a.period < b.period ? -1 : 1;
    // Revision_Rows share a period; the older retrieved_at sorts first, so the
    // newest row is last (the order the loader and then-now rely on).
    const at = a.kind === "official" ? a.retrieved_at : "";
    const bt = b.kind === "official" ? b.retrieved_at : "";
    if (at !== bt) return at < bt ? -1 : 1;
    return 0;
  });

  // Each figure line: JSON.stringify of a freshly-built object with the fixed
  // key order, indented four spaces. A trailing comma on every line but the
  // last. `source_url` is the final key and belongs only to official figures;
  // a self-reported figure has no such field (its schema is strict), so it is
  // omitted rather than emitted as undefined. Figures in the real fuel file are
  // always official, but the signature accepts any FigureV1.
  const figureLines = ordered.map((fig, index) => {
    const base = {
      kind: fig.kind,
      metric_id: fig.metric_id,
      value: fig.value,
      unit: fig.unit,
      region: fig.region,
      period: fig.period,
      source: fig.source,
      series_id: fig.series_id,
      retrieved_at: fig.retrieved_at,
    };
    const orderedFig =
      fig.kind === "official"
        ? { ...base, source_url: fig.source_url }
        : base;
    const comma = index === ordered.length - 1 ? "" : ",";
    return `    ${JSON.stringify(orderedFig)}${comma}`;
  });

  const lines = [
    "{",
    `  "fixture": false,`,
    `  "note": ${JSON.stringify(FIGURE_FILE_NOTE)},`,
    `  "series": [],`,
    `  "figures": [`,
    ...figureLines,
    `  ]`,
    "}",
  ];

  return lines.join("\n") + "\n";
}
