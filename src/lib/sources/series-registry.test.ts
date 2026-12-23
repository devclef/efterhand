import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CATALOGUE } from "@/lib/figures";

import { findColumnMismatches } from "./column-check";
import * as prefetch from "./prefetch";
import {
  BULLETIN_SERIES,
  EIA_SERIES,
  SERIES_REGISTRY,
  SOURCE_URL,
} from "./series-registry";

const BULLETIN_URL =
  "https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en";

describe("series registry", () => {
  it("has exactly the catalogue's metric ids, in catalogue order", () => {
    expect(SERIES_REGISTRY.map((s) => s.metricId)).toEqual(
      CATALOGUE.map((s) => s.metric.id),
    );
    expect(new Set(SERIES_REGISTRY.map((s) => s.metricId)).size).toBe(
      SERIES_REGISTRY.length,
    );
  });

  it("binds each metric to today's adapter, series and source_url", () => {
    expect(SERIES_REGISTRY).toEqual([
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
    ]);
  });

  it("each EIA seriesId equals its catalogue series_id", () => {
    for (const { metricId, seriesId } of EIA_SERIES) {
      const entry = CATALOGUE.find((s) => s.metric.id === metricId);
      expect(entry?.metric.series_id).toBe(seriesId);
    }
  });

  it("derives EIA_SERIES, BULLETIN_SERIES and SOURCE_URL from the registry", () => {
    expect(EIA_SERIES).toEqual([
      { metricId: "us-gasoline-regular", seriesId: "EMM_EPMR_PTE_NUS_DPG" },
      { metricId: "us-diesel", seriesId: "EMD_EPD2D_PTE_NUS_DPG" },
    ]);
    expect(BULLETIN_SERIES).toEqual([
      { metricId: "eu-petrol-euro95", key: "EU_price_with_tax_euro95" },
      { metricId: "eu-diesel", key: "EU_price_with_tax_diesel" },
    ]);
    expect(Object.keys(SOURCE_URL)).toEqual(CATALOGUE.map((s) => s.metric.id));
    expect(prefetch.EIA_SERIES).toBe(EIA_SERIES);
    expect(prefetch.BULLETIN_SERIES).toBe(BULLETIN_SERIES);
    expect(prefetch.SOURCE_URL).toBe(SOURCE_URL);
  });

  it("fetch-adapters.ts imports nothing from ./prefetch", () => {
    const text = readFileSync(join(__dirname, "fetch-adapters.ts"), "utf8");
    expect(text).not.toMatch(/from\s+["']\.\/prefetch["']/);
    expect(text).not.toMatch(/import\(\s*["']\.\/prefetch["']\s*\)/);
  });
});

describe("findColumnMismatches", () => {
  const today = {
    EU_price_with_tax_euro95: "C",
    EU_price_with_tax_diesel: "D",
  } as const;

  it("finds none for today's columns", () => {
    expect(findColumnMismatches(today)).toEqual([]);
  });

  it("reports every moved column, per metric id", () => {
    expect(
      findColumnMismatches({
        EU_price_with_tax_euro95: "E",
        EU_price_with_tax_diesel: "F",
      }),
    ).toEqual([
      {
        metricId: "eu-petrol-euro95",
        key: "EU_price_with_tax_euro95",
        kind: "letter",
        catalogueLetter: "C",
        foundLetter: "E",
      },
      {
        metricId: "eu-diesel",
        key: "EU_price_with_tax_diesel",
        kind: "letter",
        catalogueLetter: "D",
        foundLetter: "F",
      },
    ]);
  });

  it("reports a missing series and a missing column phrase", () => {
    const diesel = CATALOGUE.find((s) => s.metric.id === "eu-diesel")!;
    const noColumn = {
      ...diesel,
      metric: { ...diesel.metric, series_id: "no column here" },
    };
    expect(findColumnMismatches(today, [noColumn])).toEqual([
      {
        metricId: "eu-petrol-euro95",
        key: "EU_price_with_tax_euro95",
        kind: "missing_series",
      },
      {
        metricId: "eu-diesel",
        key: "EU_price_with_tax_diesel",
        kind: "no_column",
        foundLetter: "D",
      },
    ]);
  });
});
