// The series registry (issue 21): one entry per Catalogue metric id, binding it
// to the adapter that downloads it and to the `source_url` its figures carry.
// Both the Prefetch_Script (`prefetch.ts`) and the daily Fetch_Job
// (`fetch-adapters.ts`) read their wiring from here, so neither depends on the
// other.
//
// The `source_url` values equal the reference pages recorded beside each entry
// in `catalogue.ts` (data-integrity.md: a figure's `source_url` is a link a user
// can follow). The two EIA series each point at their own history page; both
// EU series point at the Weekly Oil Bulletin landing page.
//
// Pure module: no runtime dependencies, no network, no environment.

import type { BulletinKey } from "./oil-bulletin";

/** One EIA series: the EIA series ID this metric is downloaded by. */
export interface EiaWiring {
  metricId: string;
  adapter: "eia";
  seriesId: string;
  sourceUrl: string;
}

/** One Weekly Oil Bulletin series: the header key this metric reads. */
export interface BulletinWiring {
  metricId: string;
  adapter: "oil-bulletin";
  key: BulletinKey;
  sourceUrl: string;
}

export type SeriesWiring = EiaWiring | BulletinWiring;

const BULLETIN_URL =
  "https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en";

/** Every Catalogue metric id, in catalogue order, with its adapter wiring. */
export const SERIES_REGISTRY: readonly SeriesWiring[] = [
  {
    metricId: "us-gasoline-regular",
    adapter: "eia",
    seriesId: "EMM_EPMR_PTE_NUS_DPG",
    sourceUrl:
      "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=EMM_EPMR_PTE_NUS_DPG&f=W",
  },
  {
    metricId: "us-diesel",
    adapter: "eia",
    seriesId: "EMD_EPD2D_PTE_NUS_DPG",
    sourceUrl:
      "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=EMD_EPD2D_PTE_NUS_DPG&f=W",
  },
  {
    metricId: "eu-petrol-euro95",
    adapter: "oil-bulletin",
    key: "EU_price_with_tax_euro95",
    sourceUrl: BULLETIN_URL,
  },
  {
    metricId: "eu-diesel",
    adapter: "oil-bulletin",
    key: "EU_price_with_tax_diesel",
    sourceUrl: BULLETIN_URL,
  },
];

/** The EIA entries, in registry order. */
export const EIA_SERIES: readonly { metricId: string; seriesId: string }[] =
  SERIES_REGISTRY.filter((s): s is EiaWiring => s.adapter === "eia").map(
    ({ metricId, seriesId }) => ({ metricId, seriesId }),
  );

/** The Weekly Oil Bulletin entries, in registry order. */
export const BULLETIN_SERIES: readonly { metricId: string; key: BulletinKey }[] =
  SERIES_REGISTRY.filter(
    (s): s is BulletinWiring => s.adapter === "oil-bulletin",
  ).map(({ metricId, key }) => ({ metricId, key }));

/** The `source_url` each metric's figures carry, keyed by metric id. */
export const SOURCE_URL: Readonly<Record<string, string>> = Object.fromEntries(
  SERIES_REGISTRY.map((s) => [s.metricId, s.sourceUrl]),
);
