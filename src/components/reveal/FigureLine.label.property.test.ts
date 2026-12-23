import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { figureLabel } from "./FigureLine";
import { REVEAL_COPY } from "./copy";
import type { FigureV1 } from "@/lib/seal-format";
import { formatShortDate } from "@/components/ui/letter-date";

// Property 13: an official, non-fixture now figure reads "retrieved {date}".
// Fixture and self-reported figures keep their own labels.

const officialArb = fc
  .record({
    day: fc.integer({ min: 1, max: 28 }),
    month: fc.integer({ min: 1, max: 12 }),
    year: fc.integer({ min: 2020, max: 2026 }),
    hour: fc.integer({ min: 0, max: 23 }),
  })
  .map(
    ({ day, month, year, hour }): Readonly<FigureV1> => {
      const mm = String(month).padStart(2, "0");
      const dd = String(day).padStart(2, "0");
      const hh = String(hour).padStart(2, "0");
      return {
        kind: "official",
        metric_id: "fuel",
        value: "3.412",
        unit: "USD per gallon",
        region: "U.S. city average",
        period: `${year}-${mm}`,
        source: "U.S. EIA",
        series_id: "EMM_EPMR_PTE_NUS_DPG",
        retrieved_at: `${year}-${mm}-${dd}T${hh}:30:00Z`,
        source_url: "https://www.eia.gov/series",
      };
    },
  );

// Feature: 16-remember-first, Property 13: The now figure's label follows the letter kind
describe("Property 13: the now label (R13.1, R13.2)", () => {
  it("reads retrieved with the date, and never historical record", async () => {
    await fc.assert(
      fc.property(officialArb, (figure) => {
        const label = figureLabel(figure, "now");
        const date = formatShortDate(figure.retrieved_at);
        expect(label).toBe(REVEAL_COPY.labelRetrieved.replace("{date}", date));
        expect(label).not.toContain("historical record");
      }),
    );
  });

  it("keeps the fixture and self-reported labels", async () => {
    await fc.assert(
      fc.property(officialArb, (figure) => {
        const fixture = { ...figure, source: "FIXTURE demo", series_id: "FIXTURE_X" } as Readonly<FigureV1>;
        expect(figureLabel(fixture, "now")).toBe(REVEAL_COPY.labelFixtureData);
        const self = { ...figure, kind: "self-reported", series_id: "self" } as unknown as Readonly<FigureV1>;
        expect(figureLabel(self, "now")).toBe(REVEAL_COPY.labelSelfReported);
      }),
    );
  });
});
