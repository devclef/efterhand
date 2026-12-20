// Render tests for the Receipt_Card layout (spec 21 A6, Requirement 8.8).
//
// Every persona figure and one live figure render through ReceiptCard. For each
// card the tests check: the provenance badge has no separator directly before
// it, the period and region share one nowrap span, the formula sits before the
// Source details, and every provenance field of Requirement 8.8 is drawn.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ChangeLine } from "./ChangeLine";
import { FormulaLine } from "./FormulaLine";
import { REVEAL_COPY } from "./copy";
import { receiptFigureOf, receiptSourceOf } from "./FigureLine";
import { ReceiptCard, type ReceiptCardProps } from "./ReceiptCard";
import styles from "./reveal.module.css";
import { formatShortDate } from "@/components/ui/letter-date";
import { DEMO_FIGURES } from "@/lib/figures/demo";
import { computeChange, formatChange } from "@/lib/figures";
import type { FigureV1 } from "@/lib/seal-format";

type Official = Extract<FigureV1, { kind: "official" }>;

const LIVE_THEN: Official = {
  kind: "official",
  metric_id: "live-fuel",
  value: "3.412",
  unit: "USD per gallon",
  region: "U.S. city average",
  period: "2026-09",
  source: "U.S. EIA",
  series_id: "EMM_EPMR_PTE_NUS_DPG",
  retrieved_at: "2026-10-30T14:02:11Z",
  source_url: "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET",
};

const LIVE_NOW: Official = {
  ...LIVE_THEN,
  value: "3.398",
  period: "2026-10",
  retrieved_at: "2026-12-01T08:00:00Z",
};

/** HTML-escape a string the way renderToStaticMarkup does for text nodes. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cardProps(
  then: Official,
  now: Official,
  letterKind: "persona" | "live",
): ReceiptCardProps {
  const change = computeChange(then, now);
  if (!change.comparable) {
    throw new Error(`test setup: figures must be comparable (${change.reason})`);
  }
  const shown = formatChange(change, then.region);
  return {
    name: "Regular gasoline",
    region: then.region,
    markValue: "3.50",
    unit: then.unit,
    then: receiptFigureOf(then, "then", letterKind),
    now: receiptFigureOf(now, "now", letterKind),
    change: createElement(ChangeLine, { changeText: shown, then, now }),
    formula: createElement(FormulaLine, {
      result: change,
      shown,
      seriesId: then.series_id,
      sourceUrls: [then.source_url],
    }),
    source: receiptSourceOf(then),
  };
}

/** Every consecutive pair of figures in each persona series. */
function personaPairs(): Array<{ label: string; then: Official; now: Official }> {
  const pairs: Array<{ label: string; then: Official; now: Official }> = [];
  for (const [metricId, series] of DEMO_FIGURES.series) {
    const figures = series.figures as readonly Official[];
    for (let i = 0; i + 1 < figures.length; i += 1) {
      pairs.push({
        label: `${metricId} ${figures[i]?.period} to ${figures[i + 1]?.period}`,
        then: figures[i] as Official,
        now: figures[i + 1] as Official,
      });
    }
  }
  return pairs;
}

function assertLayout(
  html: string,
  then: Official,
  letterKind: "persona" | "live",
): void {
  // The figure as the card draws it: formatted value, period and label.
  const shown = receiptFigureOf(then, "then", letterKind);

  // The provenance badge has no separator directly before it.
  const badgeAt = html.indexOf(`>${escapeHtml(shown.label)}<`);
  expect(badgeAt).toBeGreaterThan(-1);
  expect(html.slice(0, badgeAt).trimEnd()).not.toMatch(/·(?:\s|<[^>]*>)*$/);

  // The period and region share one nowrap span.
  const periodRegion = new RegExp(
    `<span class="${escapeRegExp(styles.periodRegion)}">` +
      `<span[^>]*>${escapeRegExp(escapeHtml(shown.period))}</span>` +
      " · " +
      `<span[^>]*>${escapeRegExp(escapeHtml(shown.region))}</span></span>`,
  );
  expect(html).toMatch(periodRegion);

  // The formula sits before the Source details.
  expect(html.indexOf(`${REVEAL_COPY.formulaLabel}:`)).toBeGreaterThan(-1);
  expect(html.indexOf(`${REVEAL_COPY.formulaLabel}:`)).toBeLessThan(
    html.indexOf("<details"),
  );

  // One check link per card.
  expect(html.split(REVEAL_COPY.checkAtSource).length - 1).toBe(1);

  // Requirement 8.8 provenance fields.
  expect(html).toContain(escapeHtml(shown.value));
  expect(html).toContain(escapeHtml(shown.unit));
  expect(html).toContain(escapeHtml(then.region));
  expect(html).toContain(escapeHtml(shown.period));
  expect(html).toContain(escapeHtml(then.source));
  expect(html).toContain(escapeHtml(then.series_id));
  expect(html).toContain(escapeHtml(formatShortDate(then.retrieved_at)));
  expect(html).toContain(`href="${escapeHtml(then.source_url)}"`);
}

describe("ReceiptCard layout (spec 21 A6, Requirement 8.8)", () => {
  it("has persona figure pairs to check", () => {
    expect(personaPairs().length).toBeGreaterThan(0);
  });

  for (const pair of personaPairs()) {
    it(`lays out the persona figure ${pair.label}`, () => {
      const html = renderToStaticMarkup(
        createElement(ReceiptCard, cardProps(pair.then, pair.now, "persona")),
      );
      assertLayout(html, pair.then, "persona");
    });
  }

  it("lays out a live figure", () => {
    const html = renderToStaticMarkup(
      createElement(ReceiptCard, cardProps(LIVE_THEN, LIVE_NOW, "live")),
    );
    assertLayout(html, LIVE_THEN, "live");
    // The live then label is the sealed-with-letter label, not a persona label.
    expect(html).toContain(
      escapeHtml(
        REVEAL_COPY.labelSealedWithLetter.replace(
          "{date}",
          formatShortDate(LIVE_THEN.retrieved_at),
        ),
      ),
    );
  });
});
