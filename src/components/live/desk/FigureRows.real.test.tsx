// Markup tests for the figure rows and the receipt card with no figures. Static render only, no DOM.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { PickableSeries } from "../catalogue-list";
import { REAL_COPY } from "../copy";

import { FigureRows, type FigureRowsProps } from "./FigureRows";
import { ReceiptPanel, type ReceiptPanelProps } from "./ReceiptPanel";

/** Reverts the HTML escaping of quotes and apostrophes, so copy matches as written. */
function decode(html: string): string {
  return html.replace(/&quot;/g, '"').replace(/&#x27;/g, "'");
}

const US: PickableSeries = {
  metricId: "us-gas",
  displayName: "U.S. regular gasoline price",
  unit: "USD per gallon",
  region: "U.S. city average",
  latestPeriod: "2026-09",
  periodType: "monthly",
  source:
    "U.S. Energy Information Administration (EIA), Weekly Retail Gasoline and Diesel Prices",
  isFixture: false,
};

const figureRows = (overrides: Partial<FigureRowsProps> = {}) =>
  decode(
    renderToStaticMarkup(
      createElement(FigureRows, {
        series: [],
        selected: [],
        onToggle: () => {},
        ...overrides,
      }),
    ),
  );

const panel = (overrides: Partial<ReceiptPanelProps> = {}) =>
  decode(
    renderToStaticMarkup(
      createElement(ReceiptPanel, {
        series: [],
        selected: [],
        onToggleFigure: () => {},
        ownNumber: { name: "", value: "", unit: "", region: "", period: "" },
        sealingDay: "2026-11-18",
        touched: { touched: {}, attempted: false },
        onTouch: () => {},
        onOwnNumberChange: () => {},
        view: "public",
        onViewChange: () => {},
        ...overrides,
      }),
    ),
  );

describe("FigureRows with no figures to offer", () => {
  it("shows the plain no-figures line with no link", () => {
    const html = figureRows();
    expect(html).toContain(REAL_COPY.figuresNoneAvailable);
    expect(html).not.toContain("<a");
  });

  it("the receipt card shows the same line", () => {
    const html = panel();
    expect(html).toContain(REAL_COPY.figuresNoneAvailable);
    expect(html).not.toContain("<a");
  });

});

describe("FigureRows with figures on offer", () => {
  it("still renders the figure rows and no link", () => {
    const html = figureRows({ series: [US] });
    expect(html).toContain("data-figure-row");
    expect(html).not.toContain("<a");
  });
});
