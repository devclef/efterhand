// The Bulletin column-letter check (R4.4), shared by the Prefetch_Script and
// the daily Fetch_Job. Each Bulletin catalogue entry's `series_id` text carries
// `column <LETTER> "<KEY>"`; this compares that letter with the letter the
// Adapter actually found the key in (`BulletinResult.columns`).
//
// Pure function: it throws nothing and logs nothing. It returns every mismatch,
// one per metric id at most, and the caller decides what a mismatch does.

import { CATALOGUE } from "@/lib/figures";
import type { CatalogueSeries } from "@/lib/figures";

import type { BulletinKey } from "./oil-bulletin";
import { BULLETIN_SERIES } from "./series-registry";

/**
 * One Bulletin metric whose catalogue column does not match the download:
 *
 *  - `missing_series`: the catalogue has no entry for the metric id.
 *  - `no_column`: the entry's `series_id` has no `column <LETTER> "<KEY>"`.
 *  - `letter`: the declared letter differs from the found one.
 */
export type ColumnMismatch =
  | { metricId: string; key: BulletinKey; kind: "missing_series" }
  | {
      metricId: string;
      key: BulletinKey;
      kind: "no_column";
      foundLetter: string;
    }
  | {
      metricId: string;
      key: BulletinKey;
      kind: "letter";
      catalogueLetter: string;
      foundLetter: string;
    };

/**
 * Pull the column letter for `key` out of one catalogue entry's `series_id`
 * text, matching the key by its exact quoted spelling so the two entries never
 * cross. Returns `null` when the text has no `column <LETTER> "<key>"` phrase.
 */
export function catalogueColumnLetter(
  seriesIdText: string,
  key: BulletinKey,
): string | null {
  // The key is a fixed identifier of letters and underscores, so it carries no
  // regex metacharacters.
  const pattern = new RegExp(`column\\s+([A-Z]+)\\s+"${key}"`);
  const match = pattern.exec(seriesIdText);
  return match ? match[1] : null;
}

/** Every Bulletin metric whose catalogue column differs from `columns`, in registry order. */
export function findColumnMismatches(
  columns: Readonly<Record<BulletinKey, string>>,
  catalogue: readonly CatalogueSeries[] = CATALOGUE,
): ColumnMismatch[] {
  const mismatches: ColumnMismatch[] = [];
  for (const { metricId, key } of BULLETIN_SERIES) {
    const entry = catalogue.find((s) => s.metric.id === metricId);
    if (entry === undefined) {
      mismatches.push({ metricId, key, kind: "missing_series" });
      continue;
    }
    const catalogueLetter = catalogueColumnLetter(entry.metric.series_id, key);
    const foundLetter = columns[key];
    if (catalogueLetter === null) {
      mismatches.push({ metricId, key, kind: "no_column", foundLetter });
    } else if (catalogueLetter !== foundLetter) {
      mismatches.push({
        metricId,
        key,
        kind: "letter",
        catalogueLetter,
        foundLetter,
      });
    }
  }
  return mismatches;
}
