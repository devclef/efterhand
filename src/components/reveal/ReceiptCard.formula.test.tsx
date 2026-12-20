import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { REVEAL_COPY } from "./copy";
import { FormulaLine } from "./FormulaLine";
import { ReceiptCard, type ReceiptCardProps } from "./ReceiptCard";
import { computeChange, formatChange } from "@/lib/figures";
import type { FigureV1 } from "@/lib/seal-format";
import { ChangeLine } from "./ChangeLine";
import { receiptFigureOf, receiptSourceOf } from "./FigureLine";

/**
 * Placement of the formula slot in ReceiptCard (R4.2). The formula and its
 * check links sit after the change line and before the Source details, so they
 * stay visible while the details are closed. Without a formula, the check link
 * stays inside the Source details, so every figure keeps its link.
 */

const SOURCE_URL = "https://www.eia.gov/series";

const THEN: Readonly<FigureV1> = {
  kind: "official",
  metric_id: "fuel",
  value: "3.000",
  unit: "USD per gallon",
  region: "U.S. city average",
  period: "2024-09",
  source: "U.S. EIA",
  series_id: "EMM_EPMR_PTE_NUS_DPG",
  retrieved_at: "2024-10-30T14:02:11Z",
  source_url: SOURCE_URL,
};

const NOW: Readonly<FigureV1> = {
  ...THEN,
  value: "3.600",
  period: "2026-09",
  retrieved_at: "2026-10-30T14:02:11Z",
};

function props(withFormula: boolean): ReceiptCardProps {
  const change = computeChange(THEN, NOW);
  if (!change.comparable) throw new Error("test setup: must be comparable");
  return {
    name: "Regular gasoline",
    region: THEN.region,
    unit: THEN.unit,
    then: receiptFigureOf(THEN, "then", "persona"),
    now: receiptFigureOf(NOW, "now", "persona"),
    change: createElement(ChangeLine, {
      changeText: formatChange(change, THEN.region),
      then: THEN,
      now: NOW,
    }),
    formula: withFormula
      ? createElement(FormulaLine, {
          result: change,
          shown: formatChange(change, THEN.region),
          seriesId: THEN.series_id,
          sourceUrls: [SOURCE_URL],
        })
      : undefined,
    source: receiptSourceOf(THEN),
  };
}

describe("ReceiptCard formula slot (R4.2)", () => {
  it("draws the formula before the Source details, outside them", () => {
    const html = renderToStaticMarkup(createElement(ReceiptCard, props(true)));
    const detailsAt = html.indexOf("<details");
    const formulaAt = html.indexOf(`${REVEAL_COPY.formulaLabel}:`);
    expect(detailsAt).toBeGreaterThan(-1);
    expect(formulaAt).toBeGreaterThan(-1);
    expect(formulaAt).toBeLessThan(detailsAt);
    // The formula is not inside the details element.
    expect(html.slice(detailsAt, html.indexOf("</details>"))).not.toContain(
      REVEAL_COPY.formulaLabel,
    );
  });

  it("draws the formula after the change line", () => {
    const html = renderToStaticMarkup(createElement(ReceiptCard, props(true)));
    const changeAt = html.indexOf("data-change");
    const formulaAt = html.indexOf("data-formula=");
    expect(changeAt).toBeGreaterThan(-1);
    expect(formulaAt).toBeGreaterThan(changeAt);
  });

  it("keeps the formula visible while the Source details are closed", () => {
    const html = renderToStaticMarkup(createElement(ReceiptCard, props(true)));
    // The details element is rendered without the open attribute, so its
    // contents are hidden. The formula sits before it, so it is never hidden.
    expect(html).toContain("<details");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    const formulaAt = html.indexOf(`data-formula=`);
    expect(formulaAt).toBeGreaterThan(-1);
    expect(formulaAt).toBeLessThan(html.indexOf("<details"));
  });

  it("keeps the check link outside the Source details when a formula is drawn", () => {
    const html = renderToStaticMarkup(createElement(ReceiptCard, props(true)));
    expect(html.split(REVEAL_COPY.checkAtSource).length - 1).toBe(1);
    expect(html.indexOf(REVEAL_COPY.checkAtSource)).toBeLessThan(
      html.indexOf("<details"),
    );
  });

  it("keeps the check link inside the Source details when no formula is drawn", () => {
    const html = renderToStaticMarkup(createElement(ReceiptCard, props(false)));
    const detailsEnd = html.indexOf("</details>");
    expect(html.split(REVEAL_COPY.checkAtSource).length - 1).toBe(1);
    expect(html.indexOf(REVEAL_COPY.checkAtSource)).toBeLessThan(detailsEnd);
    expect(html).not.toContain(REVEAL_COPY.formulaLabel);
  });
});
