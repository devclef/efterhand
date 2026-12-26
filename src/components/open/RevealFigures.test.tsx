import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { REVEAL_COPY } from "@/components/reveal/copy";
import { formatShortDate } from "@/components/ui/letter-date";
import type { FiguresState } from "@/components/reveal/figures-api";
import type { Opened } from "@/components/reveal/opening-machine";
import { formatPeriod } from "@/lib/figures";
import type { FiguresResponseV1 } from "@/lib/figures/now";
import type { RecallRecordV2 } from "@/lib/recall";
import type { FigureV1, MetricDefinitionV1 } from "@/lib/seal-format";

import { OPEN_COPY } from "./copy";
import { RevealFigures } from "./RevealFigures";

// Clearly fake figures: a made-up publisher, series and link. None is a real price.
const METRIC: MetricDefinitionV1 = {
  id: "test-fuel",
  display_name: "Test fuel price",
  unit: "USD per gallon",
  region: "Testland average",
  source: "Test Publisher",
  series_id: "TEST_SERIES_1",
};

const OWN_METRIC: MetricDefinitionV1 = {
  id: "my-rent",
  display_name: "My rent",
  unit: "kr per month",
  region: "My flat",
  source: "self-reported",
  series_id: "self-reported-rent",
};

const URL_THEN = "https://example.test/series/then";

const THEN: FigureV1 = {
  kind: "official",
  metric_id: METRIC.id,
  value: "3.000",
  unit: METRIC.unit,
  region: METRIC.region,
  period: "2025-09",
  source: METRIC.source,
  series_id: METRIC.series_id,
  retrieved_at: "2025-10-01T00:00:00Z",
  source_url: URL_THEN,
};

const OWN: FigureV1 = {
  kind: "self-reported",
  metric_id: OWN_METRIC.id,
  value: "9400",
  unit: OWN_METRIC.unit,
  region: OWN_METRIC.region,
  period: "2025-09",
  source: "self-reported",
  series_id: OWN_METRIC.series_id,
  retrieved_at: "2025-10-01T00:00:00Z",
};

const nowWith = (value: string, over: Partial<FigureV1> = {}): FigureV1 =>
  ({ ...THEN, value, period: "2026-09", retrieved_at: "2026-10-01T00:00:00Z", ...over }) as FigureV1;

function ready(figure: FigureV1 | null, listed = true): FiguresState {
  const series = listed
    ? [
        {
          metric: {
            source: METRIC.source,
            series_id: METRIC.series_id,
            unit: METRIC.unit,
            region: METRIC.region,
          },
          period_type: "month",
          last_success_at: null,
          figure,
        },
      ]
    : [];
  return {
    status: "ready",
    figures: {
      format: "revenant-figures-v1",
      generated_at: "2026-10-01T00:00:00Z",
      source_mode: "file",
      series,
    } as unknown as FiguresResponseV1,
  };
}

function opened(figures: FigureV1[], metrics: MetricDefinitionV1[] = [METRIC, OWN_METRIC]): Opened {
  return {
    letterId: "AAAAAAAAAAAAAAAAAAAAAA",
    header: { sealedAt: "2025-10-01T00:00:00.000Z", opensAt: "2026-10-01T00:00:00.000Z" },
    openingKey: {} as CryptoKey,
    envelopeHash: "0".repeat(64),
    payload: {
      letter_text: "A test letter.",
      written_as_of: "2025-10-01",
      metrics,
      figures,
      recall_questions: [
        { id: "n1", answer_type: "number", text: "What did it cost?", metric_id: METRIC.id },
        { id: "n2", answer_type: "number", text: "What was the rent?", metric_id: OWN_METRIC.id },
      ],
    },
  } as unknown as Opened;
}

const RECORD = {
  version: 2,
  answers: [
    { question_id: "n1", kind: "number", value: "3.5" },
    { question_id: "n2", kind: "no_answer" },
  ],
} as unknown as RecallRecordV2;

const render = (figures: FigureV1[], state: FiguresState | null, record = RECORD) =>
  renderToStaticMarkup(<RevealFigures opened={opened(figures)} record={record} figures={state} />);

const text = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** The markup with every value, period and percent removed: only structure and classes. */
const shape = (markup: string) =>
  markup.replace(/>[^<]*</g, "><").replace(/data-kind="[^"]*"/g, "");

describe("RevealFigures", () => {
  it("draws a table with You remembered, Then and Now", () => {
    const markup = render([THEN], ready(nowWith("3.600")));
    expect(markup).toContain("<table");
    const heads = [...markup.matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map((m) => text(m[1]));
    expect(heads.slice(1)).toEqual([OPEN_COPY.youRemembered, OPEN_COPY.figuresThen, OPEN_COPY.figuresNow]);
    expect(text(markup)).toContain(OPEN_COPY.yourNumbers);
  });

  it("shows the unit, region, publisher, both periods, the change and a source link", () => {
    const markup = render([THEN], ready(nowWith("3.600")));
    const meta = text(markup.match(/<p[^>]*data-figure-meta[^>]*>.*?<\/p>/)![0]);
    expect(meta).toContain("USD per gallon.");
    expect(meta).toContain("Testland average.");
    expect(meta).toContain("Test Publisher.");
    expect(meta).toContain(`${formatPeriod("2025-09", METRIC.region)} and ${formatPeriod("2026-09", METRIC.region)}.`);
    expect(meta).toContain("Change +20.0%.");
    expect(markup).toContain(`href="${URL_THEN}"`);
    expect(text(markup)).toContain("3.50");
    expect(text(markup)).toContain("3.00");
    expect(text(markup)).toContain("3.60");
  });

  it("opens the formula and the sources from the name", () => {
    const markup = render([THEN], ready(nowWith("3.600")));
    const details = markup.match(/<details[^>]*>(.*?)<\/details>/)![1];
    expect(details).toMatch(/<summary[^>]*>.*Test fuel price.*<\/summary>/);
    expect(text(details)).toContain(`${REVEAL_COPY.formulaLabel}: (3.600 - 3.000) / 3.000 x 100 = +20.0%`);
    expect(text(details)).toContain("Source: Test Publisher");
    expect(text(details)).toContain("Series: TEST_SERIES_1");
    expect(details).toContain(`href="${URL_THEN}"`);
  });

  it("uses the same markup and classes for a rise, a fall and no change", () => {
    const rise = render([THEN], ready(nowWith("3.600")));
    const fall = render([THEN], ready(nowWith("2.400")));
    const same = render([THEN], ready(nowWith("3.000")));
    expect(shape(fall)).toBe(shape(rise));
    expect(shape(same)).toBe(shape(rise));
    for (const markup of [rise, fall, same]) {
      expect(markup).not.toMatch(/[↑↓▲▼]/);
      expect(markup).not.toMatch(/\b(green|red)\b/i);
    }
  });

  const detailsOf = (markup: string) => markup.match(/<details[^>]*>(.*?)<\/details>/)![1];
  const thenLabel = `Then: ${REVEAL_COPY.labelSealedWithLetter.replace("{date}", formatShortDate(THEN.retrieved_at))}`;
  const nowLabel = `Now: ${REVEAL_COPY.labelRetrieved.replace("{date}", formatShortDate("2026-10-01T00:00:00Z"))}`;

  it("shows the Then and Now retrieved dates in the details of a compared row", () => {
    const markup = render([THEN], ready(nowWith("3.600")));
    expect(markup).toContain('data-kind="compared"');
    const details = text(detailsOf(markup));
    expect(details).toContain(thenLabel);
    expect(details).toContain(nowLabel);
  });

  it("shows both retrieved dates on a same-period and a not comparable row", () => {
    const same = render([THEN], ready(nowWith("3.000", { period: THEN.period })));
    expect(same).toContain('data-kind="same_period"');
    const other = render([THEN], ready(nowWith("3.600", { region: "Another region" })));
    expect(other).toContain('data-kind="not_comparable"');
    for (const markup of [same, other]) {
      expect(text(detailsOf(markup))).toContain(thenLabel);
      expect(text(detailsOf(markup))).toContain(nowLabel);
    }
  });

  it("shows the Then retrieved date and no Now date when there is no Now figure", () => {
    const details = text(detailsOf(render([THEN], ready(null, false))));
    expect(details).toContain(thenLabel);
    expect(details).not.toContain("Now: ");
  });

  it("shows no retrieved date for the reader's own number", () => {
    const markup = render([OWN], null);
    expect(markup).not.toContain("data-retrieved");
    expect(text(markup)).not.toMatch(/retrieved/i);
    expect(markup).not.toContain("data-rounded-note");
  });

  it("shows the rounding note in the details", () => {
    const details = text(detailsOf(render([THEN], ready(nowWith("3.600")))));
    expect(details).toContain(REVEAL_COPY.roundedNote);
  });

  it("shows the full sealed series name when a short name replaces it", () => {
    const metric: MetricDefinitionV1 = { ...METRIC, id: "us-gasoline-regular", display_name: "Test full series name" };
    const figure = { ...THEN, metric_id: metric.id } as FigureV1;
    const markup = renderToStaticMarkup(
      <RevealFigures opened={opened([figure], [metric])} record={RECORD} figures={ready(null, false)} />,
    );
    const details = detailsOf(markup);
    expect(details).toMatch(/<summary[^>]*>.*Regular gasoline.*<\/summary>/);
    expect(text(details)).toContain(OPEN_COPY.figureSeriesName.replace("{name}", "Test full series name"));
  });

  it("shows no series name line when the name is the sealed one", () => {
    expect(render([THEN], ready(nowWith("3.600")))).not.toContain("data-series-name");
  });

  it("keeps the now message for a series no longer published", () => {
    const markup = render([THEN], ready(null, false));
    expect(text(markup)).toContain(REVEAL_COPY.nowRetired);
    expect(markup).not.toContain("data-change");
    expect(markup).toContain(`href="${URL_THEN}"`);
  });

  it("keeps the now message for a series with no figure yet", () => {
    const markup = render([THEN], ready(null));
    expect(text(markup)).toContain(REVEAL_COPY.nowNotYet);
    expect(markup).not.toContain("data-change");
  });

  it("says when the figures can't be compared, and shows no change", () => {
    const markup = render([THEN], ready(nowWith("3.600", { region: "Another region" })));
    const words = text(markup);
    expect(words).toContain(REVEAL_COPY.notComparable);
    expect(words).toContain(REVEAL_COPY.reason.region);
    expect(markup).not.toContain("data-change");
    expect(markup).not.toContain(REVEAL_COPY.formulaLabel);
  });

  it("names the Now figure's unit and region on a not comparable row", () => {
    const markup = render([THEN], ready(nowWith("3.600", { region: "Another region" })));
    const notes = [...markup.matchAll(/<p[^>]*>(.*?)<\/p>/g)].map((m) => text(m[1]));
    expect(notes).toContain("Now: USD per gallon. Another region.");
    const meta = text(markup.match(/<p[^>]*data-figure-meta[^>]*>.*?<\/p>/)![0]);
    expect(meta).toContain("Testland average.");
    expect(meta).not.toContain("Another region");
  });

  it("shows no Now unit and region line when they match the sealed ones", () => {
    const markup = render([THEN], ready(nowWith("3.600")));
    expect(text(markup)).not.toContain("Now: USD per gallon.");
  });

  it("adds no second full stop after a region that ends in one, Then and Now", () => {
    const usThen = { ...THEN, region: "U.S." } as FigureV1;
    const markup = renderToStaticMarkup(
      <RevealFigures
        opened={opened([usThen])}
        record={RECORD}
        figures={ready(nowWith("3.600", { region: "Other U.S." }))}
      />,
    );
    expect(markup).toContain('data-kind="not_comparable"');
    const meta = text(markup.match(/<p[^>]*data-figure-meta[^>]*>.*?<\/p>/)![0]);
    expect(meta).toContain("USD per gallon. U.S. Test Publisher.");
    const lines = [...markup.matchAll(/<p[^>]*>(.*?)<\/p>/g)].map((m) => text(m[1]));
    expect(lines).toContain("Now: USD per gallon. Other U.S.");
    expect(text(markup)).not.toContain("..");
  });

  it("prints the Now figure's own source lines on a not comparable row with the same series", () => {
    const urlNow = "https://example.test/series/now";
    const now = nowWith("3.6125", { region: "Another region", source_url: urlNow });
    const markup = render([THEN], ready(now));
    expect(markup).toContain('data-kind="not_comparable"');
    const details = detailsOf(markup);
    const words = text(details);
    expect(words).toContain(OPEN_COPY.figureNowSource.replace("{source}", THEN.source));
    expect(words).toContain(REVEAL_COPY.asPublished.replace("{value}", "3.6125").replace("{unit}", THEN.unit));
    expect(words).toContain(`Now: ${formatPeriod("2026-09", "Another region")}. USD per gallon. Another region.`);
    expect(words).toContain(nowLabel);
    expect(details).toContain(`href="${urlNow}"`);
    expect(details).toContain(`href="${URL_THEN}"`);
  });

  it("prints no Now source lines on a compared row with the same series", () => {
    const details = text(detailsOf(render([THEN], ready(nowWith("3.600")))));
    expect(details).not.toContain(OPEN_COPY.figureNowSource.replace("{source}", THEN.source));
    expect(detailsOf(render([THEN], ready(nowWith("3.600"))))).not.toContain("data-now-detail");
  });

  it("never drops a digit the reader typed", () => {
    const record = {
      version: 2,
      answers: [{ question_id: "n1", kind: "number", value: "3.456" }],
    } as unknown as RecallRecordV2;
    const markup = render([THEN], ready(nowWith("3.600")), record);
    const remembered = markup.match(/data-figure-value="remembered"[^>]*>(.*?)<\/span>/)!;
    expect(remembered[1]).toBe("3.456");
  });

  it("says Only you know in the Now cell of a number of the reader's own", () => {
    const markup = render([OWN], null);
    const row = markup.match(/<tr[^>]*data-figure-row[^>]*>.*?<\/tr>/)![0];
    expect(text(row)).toContain(OPEN_COPY.onlyYouKnow);
    expect(text(row)).toContain(OPEN_COPY.ownNumber);
    expect(text(row)).toContain("kr per month.");
    expect(text(row)).toContain("My flat.");
    expect(text(row)).toContain(`${formatPeriod("2025-09", OWN.region)}.`);
    expect(text(row)).toContain("9400");
  });

  // Under 600 px each cell is a block with its own label (RevealFigures.module.css).
  // The Then and Now cells of a number of the reader's own are never marked empty,
  // so on a phone "Only you know" stacks under its Now label, under the Then value.
  it("stacks the Only you know row as label and value cells under 600 px", () => {
    const markup = render([OWN], null);
    const row = markup.match(/<tr[^>]*data-figure-row[^>]*>.*?<\/tr>/)![0];
    expect(row).toContain('data-kind="own"');
    const cells = [...row.matchAll(/<td([^>]*)>(.*?)<\/td>/g)];
    expect(cells).toHaveLength(3);
    const [, thenCell, nowCell] = cells;
    for (const cell of [thenCell, nowCell]) {
      expect(cell[1]).not.toContain("data-empty");
      expect(cell[2]).toMatch(/^<span class="[^"]*label[^"]*">/);
    }
    expect(text(thenCell[2])).toBe(`${OPEN_COPY.figuresThen} 9400`);
    expect(text(nowCell[2])).toBe(`${OPEN_COPY.figuresNow} ${OPEN_COPY.onlyYouKnow}`);
    const nowValue = nowCell[2].match(/<span class="([^"]*)" data-figure-value="own"/)!;
    const thenValue = thenCell[2].match(/<span class="([^"]*)" data-figure-value="then"/)!;
    expect(nowValue[1]).toBe(thenValue[1]);
  });

  it("shows a skipped answer in the same class as any answer", () => {
    const markup = render([OWN], null);
    const remembered = markup.match(/<span class="([^"]*)" data-figure-value="remembered"[^>]*>(.*?)<\/span>/)!;
    expect(remembered[2]).toBe(OPEN_COPY.noAnswer);
    const then = markup.match(/<span class="([^"]*)" data-figure-value="then"/)!;
    expect(remembered[1]).toBe(then[1]);
  });

  it("lists the official figures before the reader's own", () => {
    const markup = render([OWN, THEN], ready(nowWith("3.600")));
    expect(markup.indexOf("Test fuel price")).toBeLessThan(markup.indexOf("My rent"));
  });

  it("renders nothing for a letter with no figures", () => {
    expect(render([], null)).toBe("");
  });
});

describe("RevealFigures.module.css", () => {
  const css = readFileSync(join(__dirname, "RevealFigures.module.css"), "utf8");

  it("turns each row into a stack of label and value under 600 px", () => {
    const at = css.indexOf("@media (max-width: 599px)");
    expect(at).toBeGreaterThanOrEqual(0);
    const media = css.slice(at);
    expect(media).toMatch(/\.row > td\s*\{[^}]*\}/);
    expect(media).toMatch(/\.table,\s*\.table tbody,\s*\.row,\s*\.row > th,\s*\.row > td\s*\{\s*display:\s*block;/);
    expect(media).toMatch(/\.label\s*\{\s*display:\s*block;/);
  });

  // The column rules behind the 1440x900 and 390x844 shots (reveal-numbers.png and
  // reveal-numbers-phone.png): four columns on a wide screen, one stack on a phone.
  function rule(source: string, selector: string): string {
    const at = source.indexOf(`${selector} {`);
    expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
    return source.slice(at, source.indexOf("}", at));
  }
  const wide = css.slice(0, css.indexOf("@media (max-width: 599px)"));
  const phone = css.slice(
    css.indexOf("@media (max-width: 599px)"),
    css.indexOf("@media (min-width: 600px)"),
  );
  const wideMedia = css.slice(css.indexOf("@media (min-width: 600px)"));

  // Blocker C2: with overflow-wrap: anywhere a Then value of 3.41 broke into "3.4" and "1".
  it("keeps a value whole: break-word, never anywhere", () => {
    const value = rule(wide, ".value");
    expect(value).toMatch(/overflow-wrap:\s*break-word;/);
    expect(value).not.toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("keeps each column heading on one line at 600 px and wider", () => {
    expect(css.indexOf("@media (min-width: 600px)")).toBeGreaterThan(
      css.indexOf("@media (max-width: 599px)"),
    );
    expect(rule(wideMedia, ".head th")).toMatch(/white-space:\s*nowrap;/);
    expect(rule(wide, ".head th")).not.toMatch(/white-space/);
    expect(phone).not.toMatch(/white-space/);
  });

  it("leaves the stacked rows under 600 px as they were", () => {
    expect(phone).toMatch(/\.row\s*\{\s*padding:\s*16px 0;\s*border-bottom:\s*1px solid var\(--line\);\s*\}/);
    expect(phone).toMatch(/\.row > td\s*\{\s*margin-top:\s*12px;\s*\}/);
    expect(rule(phone, ".label")).toMatch(/display:\s*block;/);
    expect(phone).not.toMatch(/\.value/);
  });

  it("at 1440x900 keeps four columns, the name in the wide one and no stack labels", () => {
    expect(wide).not.toMatch(/@media/);
    expect(rule(wide, ".table")).toMatch(/width:\s*100%;/);
    expect(rule(wide, ".nameHead")).toMatch(/width:\s*50%;/);
    expect(rule(wide, ".label")).toMatch(/display:\s*none;/);
    expect(rule(wide, ".head th")).toMatch(/text-align:\s*left;/);
    expect(wide).not.toMatch(/\.head\s*\{[^}]*position:\s*absolute/);
  });

  it("at 390x844 hides the header row from sight only and drops an empty remembered cell", () => {
    const head = rule(phone, ".head");
    expect(head).toMatch(/position:\s*absolute;/);
    expect(head).toMatch(/clip:\s*rect\(0 0 0 0\);/);
    expect(head).not.toMatch(/display:\s*none/);
    expect(rule(phone, ".row > td[data-empty]")).toMatch(/display:\s*none;/);
    expect(phone).toMatch(/\.row > th,\s*\.row > td\s*\{\s*padding:\s*0;/);
  });

  // Chromium keeps boxes for the content of a closed details. Without this rule the
  // sources sit on the line under the name, and the layout gate's S22-N5 calls it overlap.
  it("lays out nothing of the sources while the name is closed", () => {
    expect(rule(wide, ".details:not([open]) > .sources")).toMatch(/display:\s*none;/);
  });

  it("has no text under 16 px", () => {
    for (const match of css.matchAll(/font-size:\s*([0-9.]+)(px|rem)/g)) {
      const px = match[2] === "rem" ? Number(match[1]) * 16 : Number(match[1]);
      expect(px).toBeGreaterThanOrEqual(16);
    }
  });

  it("uses only the spec 22 tokens for colour", () => {
    for (const match of css.matchAll(/(?:^|[^-])color:\s*([^;]+);/g)) {
      expect(match[1]).toMatch(/^var\(--(ink|muted|line|focus)\)$/);
    }
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it("keeps the name a 44 px target with its text in line with the values", () => {
    const name = rule(wide, ".name");
    expect(name).toMatch(/min-height:\s*44px;/);
    expect(name).toMatch(/align-items:\s*flex-start;/);
    expect(name).toMatch(/text-decoration-color:\s*var\(--muted\);/);
  });

  it("draws every value with one class", () => {
    expect(css.match(/^\.value\s*\{/gm)).toHaveLength(1);
  });
});
