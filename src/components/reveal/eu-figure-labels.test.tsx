import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FigureRow } from "./ReceiptCard";
import { receiptFigureOf } from "./FigureLine";
import { RecallScale } from "@/components/ceremony/recall/RecallScale";
import { scaleRangeFor } from "@/components/ceremony/recall/unit-ranges";
import { RecallPager, type RecallPagerProps } from "@/components/ceremony/recall/RecallPager";
import { REVEAL_COPY } from "./copy";
import { formatShortDate } from "@/components/ui/letter-date";
import { formatPeriod } from "@/lib/figures";
import type { FigureV1, PayloadV1 } from "@/lib/seal-format";

/** One figure's Then or Now row, drawn the way FiguresThenNow draws it. */
function FigureLine({
  figure,
  role,
}: {
  figure: Readonly<FigureV1>;
  role: "then" | "now";
}) {
  return (
    <FigureRow role={role} figure={receiptFigureOf(figure, role)} />
  );
}

/**
 * Labels for an EU fuel figure on a letter (data-integrity.md, neutrality.md):
 * each figure shows its provenance label, period, unit and region, and the
 * recall step shows the displayed unit with the rescale note.
 */

const PAYLOAD = {
  format_version: 1,
  letter_text: "A short letter about the week ahead.",
  metrics: [
    {
      id: "eu-petrol-euro95",
      display_name: "Unleaded petrol (Euro-95)",
      unit: "EUR per 1,000 litres",
      region: "European Union",
      source: "European Commission Weekly Oil Bulletin",
      series_id: "PRE_EU_EURO95",
    },
  ],
  figures: [
    {
      kind: "official",
      metric_id: "eu-petrol-euro95",
      value: "1812.5",
      unit: "EUR per 1,000 litres",
      region: "European Union",
      period: "2024-05",
      source: "European Commission Weekly Oil Bulletin",
      series_id: "PRE_EU_EURO95",
      retrieved_at: "2024-05-20T09:00:00Z",
      source_url: "https://energy.ec.europa.eu/data/energy-prices_en",
    },
  ],
  recall_questions: [
    {
      id: "q-petrol",
      answer_type: "number",
      text: "What do you think a litre of unleaded petrol cost then?",
      metric_id: "eu-petrol-euro95",
    },
  ],
} satisfies PayloadV1;

const THEN_FIGURE = PAYLOAD.figures[0] as FigureV1;

describe("EU figure label (stage 3)", () => {
  it("reads 'retrieved {date}' for a now figure", () => {
    const html = renderToStaticMarkup(
      createElement(FigureLine, {
        figure: THEN_FIGURE,
        role: "now",
      }),
    );
    expect(html).toContain(
      REVEAL_COPY.labelRetrieved.replace(
        "{date}",
        formatShortDate("2024-05-20T09:00:00Z"),
      ),
    );
  });

  it("reads 'sealed with the letter, retrieved {date}' for the then figure", () => {
    const html = renderToStaticMarkup(
      createElement(FigureLine, {
        figure: THEN_FIGURE,
        role: "then",
      }),
    );
    expect(html).toContain(
      REVEAL_COPY.labelSealedWithLetter.replace(
        "{date}",
        formatShortDate("2024-05-20T09:00:00Z"),
      ),
    );
  });

  it("shows the period, unit and region next to the figure", () => {
    const html = renderToStaticMarkup(
      createElement(FigureLine, {
        figure: THEN_FIGURE,
        role: "then",
      }),
    );
    expect(html).toContain(formatPeriod("2024-05", "European Union"));
    // The row shows the displayed unit. The sealed unit appears only in the
    // rescale note, which ReceiptCard prints once per card.
    expect(html).toContain("EUR per litre");
    expect(html).not.toContain("EUR per 1,000 litres");
    expect(html).toContain("European Union");
  });

});

describe("EU recall scale (recall step)", () => {
  it("draws the 0 to 3 scale in EUR per litre for the sealed per-1,000-litres unit", () => {
    const html = renderToStaticMarkup(
      createElement(RecallScale, {
        id: "q-petrol",
        label: "What do you think a litre of unleaded petrol cost then?",
        unitLabel: "EUR per litre",
        range: scaleRangeFor("EUR per litre"),
        value: null,
        noAnswer: false,
        onEdit: () => {},
      }),
    );
    expect(html).toContain(">3<");
    expect(html).toContain(">0<");
  });
});

describe("EU recall question (C8 rescale note)", () => {
  it("shows the displayed unit and the rescale note under the question", () => {
    const props: RecallPagerProps = {
      payload: {
        metrics: [
          { id: "eu-petrol-euro95", unit: "EUR per 1,000 litres" } as unknown as PayloadV1["metrics"][number],
        ],
        recall_questions: [PAYLOAD.recall_questions[0]],
      },
      drafts: { "q-petrol": { text: "1.2", noAnswer: false } },
      invalid: [],
      submitting: false,
      onEdit: () => undefined,
      onToggleNoAnswer: () => undefined,
      onSubmit: () => undefined,
    };
    const html = renderToStaticMarkup(createElement(RecallPager, props));
    expect(html).toContain("EUR per litre");
    expect(html).toContain("Published per 1,000 litres, shown per litre.");
    expect(html).toMatch(/aria-describedby="[^"]*recall-q-petrol-unit-help/);
  });
});
