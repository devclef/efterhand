// Stored series are identified by their exact source, series_id, unit and
// region strings, in the database and inside sealed letters (tech.md). These
// are hard-coded copies of today's strings; any rewording fails here.

import { describe, expect, it } from "vitest";

import { CATALOGUE } from "./catalogue";

const EIA_SOURCE =
  "U.S. Energy Information Administration (EIA), Weekly Retail Gasoline and Diesel Prices";
const BULLETIN_SOURCE = "European Commission, Weekly Oil Bulletin";

const EXPECTED: Record<
  string,
  { source: string; series_id: string; unit: string; region: string }
> = {
  "us-gasoline-regular": {
    source: EIA_SOURCE,
    series_id: "EMM_EPMR_PTE_NUS_DPG",
    unit: "USD per gallon",
    region: "U.S.",
  },
  "us-diesel": {
    source: EIA_SOURCE,
    series_id: "EMD_EPD2D_PTE_NUS_DPG",
    unit: "USD per gallon",
    region: "U.S.",
  },
  "eu-petrol-euro95": {
    source: BULLETIN_SOURCE,
    series_id:
      'File Weekly_Oil_Bulletin_Prices_History_maticni_4web.xlsx, sheet "Prices with taxes", column C "EU_price_with_tax_euro95", country EU27 weighted average (rows marked EU_)',
    unit: "EUR per 1,000 litres",
    region: "EU27, weighted average",
  },
  "eu-diesel": {
    source: BULLETIN_SOURCE,
    series_id:
      'File Weekly_Oil_Bulletin_Prices_History_maticni_4web.xlsx, sheet "Prices with taxes", column D "EU_price_with_tax_diesel", country EU27 weighted average (rows marked EU_)',
    unit: "EUR per 1,000 litres",
    region: "EU27, weighted average",
  },
};

describe("catalogue identifying strings", () => {
  it("holds exactly the four series", () => {
    expect(CATALOGUE.map((s) => s.metric.id)).toEqual(Object.keys(EXPECTED));
  });

  for (const [id, want] of Object.entries(EXPECTED)) {
    it(`${id} keeps its source, series_id, unit and region byte for byte`, () => {
      const entry = CATALOGUE.find((s) => s.metric.id === id);
      expect(entry).toBeDefined();
      const { source, series_id, unit, region } = entry!.metric;
      for (const [field, got] of Object.entries({
        source,
        series_id,
        unit,
        region,
      })) {
        const expected = want[field as keyof typeof want];
        expect(Buffer.from(got, "utf8").equals(Buffer.from(expected, "utf8"))).toBe(true);
        expect(got).toBe(expected);
      }
    });
  }
});
