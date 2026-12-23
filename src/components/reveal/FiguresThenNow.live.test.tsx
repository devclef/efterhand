import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { FiguresThenNow } from "./FiguresThenNow";
import { REVEAL_COPY } from "./copy";
import { samePeriodLine } from "./same-period";
import { DEMO_FIGURES } from "@/lib/figures/demo";
import { figuresStateFrom } from "./figures-stub";

// Every Now_Figure comes from a stubbed GET /api/figures built from DEMO_FIGURES.
const FIGURES = await figuresStateFrom(DEMO_FIGURES);
import { thenAndNow } from "@/lib/figures/then-now";
import { formatPeriod } from "@/lib/figures";
import { numberLineGeometry } from "@/components/ceremony/figures/number-line";
import type { Opened } from "./opening-machine";
import type { FigureV1, MetricDefinitionV1, PayloadV1 } from "@/lib/seal-format";

/**
 * Same_Figure cards on stage 3 (spec 14 R7.1). When the then figure is the same
 * record as the now figure (same period and value), the card shows both rows,
 * the Number_Line and the Same_Period_Line, with no change line or formula.
 */

// The same mock as FiguresThenNow.test.tsx: the reveal reads the fixture
// through a mocked DEMO_FIGURES, never the real figure file.
vi.mock("@/lib/figures/demo", async () => {
  const { loadFigureFile } = await import("@/lib/figures/load");
  const { CATALOGUE } = await import("@/lib/figures/catalogue");
  const fixture = await import("@/lib/figures/demo/us-fuel.fixture.json");
  return { DEMO_FIGURES: loadFigureFile(fixture.default, CATALOGUE) };
});

const SEALED_AT = "2026-10-27T00:00:00.000Z";

// The latest now figure in the series, taken from the loaded catalogue.
const NOW_FIGURE: Readonly<FigureV1> = (() => {
  const { now } = thenAndNow(
    "fixture-us-gasoline-regular",
    "2026-10-27",
    DEMO_FIGURES,
  );
  if (!now.found) throw new Error("test setup: gasoline now must be found");
  return now.figure;
})();

// The then figure is the same figure: same value, period, series and unit.
const SAME_THEN: Readonly<FigureV1> = { ...NOW_FIGURE };

const METRIC: MetricDefinitionV1 = {
  id: "fixture-us-gasoline-regular",
  display_name: "Regular gasoline (live test)",
  unit: NOW_FIGURE.unit,
  region: NOW_FIGURE.region,
  source: NOW_FIGURE.source,
  series_id: NOW_FIGURE.series_id,
};

const PAYLOAD = {
  format_version: 1,
  letter_text: "A live letter.",
  metrics: [METRIC],
  figures: [SAME_THEN],
  recall_questions: [],
} as unknown as PayloadV1;

const OPENED: Opened = {
  letterId: "letter-live-2",
  header: { sealedAt: SEALED_AT, opensAt: "2026-11-05T00:00:00.000Z" },
  payload: PAYLOAD,
  openingKey: {} as unknown as CryptoKey,
  envelopeHash:
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
};

function render(): string {
  return renderToStaticMarkup(
    createElement(FiguresThenNow, {
      opened: OPENED,
      figures: FIGURES,
    }),
  );
}

describe("FiguresThenNow, same-period card (spec 14 R7.1)", () => {
  it("has a centred pin geometry for two equal values", () => {
    const geometry = numberLineGeometry(SAME_THEN.value, NOW_FIGURE.value);
    expect(geometry.posThen).toBeCloseTo(0.5, 12);
    expect(geometry.posNow).toBeCloseTo(0.5, 12);
  });

  it("shows both rows, the Number_Line and the same-period line", () => {
    const html = render();
    expect(html).toContain("data-same-period");
    expect(html).toContain(samePeriodLine(SAME_THEN.period));
    expect(html).toContain('data-receipt-row="now"');
    expect(html).toContain("--pos-then:");
    expect(html).toContain("--pos-now:");
  });

  it("shows no change line, no formula and no comparison note", () => {
    const html = render();
    expect(html).not.toContain(REVEAL_COPY.formulaLabel);
    expect(html).not.toContain("unchanged");
    expect(html).not.toContain(REVEAL_COPY.notComparable);
  });

  it("shows the sealed period in both rows and the source once in the source control", () => {
    const html = render();
    const period = formatPeriod(SAME_THEN.period, SAME_THEN.region);
    // Both rows carry the same period: the then row and the now row.
    const thenRow = html.slice(html.indexOf('data-receipt-row="then"'));
    const nowRow = html.slice(html.indexOf('data-receipt-row="now"'));
    expect(thenRow).toContain(period);
    expect(nowRow).toContain(period);
    // The source and the series ID are shown in the source control.
    expect(html).toContain(NOW_FIGURE.source);
    expect(html).toContain(NOW_FIGURE.series_id);
  });

});
