// The numbers in the Reveal (spec 22, design.md "Screens > Reveal", item 4,
// mockups/reveal-numbers.png and reveal-numbers-phone.png).
//
// A table with "You remembered", "Then" and "Now". Under each name: the unit,
// the region, the publisher, the periods and the change. The formula and the
// sources open from the name. A number of the reader's own has no "Now": the
// cell says "Only you know". Under 600 px each row is a stack of label and
// value.
//
// Every value cell uses one class, so what was remembered, the figure then and
// the figure now share size, weight and colour, and a rise, a fall and no
// change look the same (neutrality.md). Nothing here computes a number: the
// change and the formula come from lib/figures through the reveal helpers.

import type { ReactNode } from "react";

import type { FigureV1, MetricDefinitionV1 } from "@/lib/seal-format";
import {
  computeChange,
  displayRescaleForUnit,
  formatChange,
  formatPeriod,
  formatValue,
  isFixtureFigure,
  type DisplayRescale,
} from "@/lib/figures";
import { pickNow } from "@/lib/figures/now";
import type { RecallRecordV1, RecallRecordV2 } from "@/lib/recall";
import { displayChangeResult, rescaledChangeInputs, rescaleNoteText } from "@/components/reveal/change-display";
import { REVEAL_COPY } from "@/components/reveal/copy";
import { displayFigureValue } from "@/components/reveal/display-figure";
import { differenceDigitsFor, displayPrecisionForUnit } from "@/components/reveal/display-precision";
import type { FiguresState } from "@/components/reveal/figures-api";
import { figureLabel } from "@/components/reveal/FigureLine";
import { FormulaLine } from "@/components/reveal/FormulaLine";
import { nowMessageFor } from "@/components/reveal/now-message";
import type { Opened } from "@/components/reveal/opening-machine";
import { receiptKindFor } from "@/components/reveal/receipt-kind";
import { samePeriodLine } from "@/components/reveal/same-period";
import { shortNameFor } from "@/components/reveal/short-names";

import { OPEN_COPY } from "./copy";
import styles from "./RevealFigures.module.css";

export type RevealFiguresProps = {
  /** The opened letter; its payload holds the sealed figures and metrics. */
  opened: Opened;
  /** The stored recall record: what the reader remembered. */
  record?: RecallRecordV1 | RecallRecordV2;
  /**
   * The figures state from `useFigures()`, or null when the letter holds no
   * official figure and nothing is fetched.
   */
  figures: FiguresState | null;
};

type Now =
  | { kind: "value"; figure: Readonly<FigureV1>; note: string | null }
  | { kind: "message"; text: string | null }
  | { kind: "own" };

/** The reader's answer to the number question about `metricId`. */
function rememberedFor(
  metricId: string,
  questions: Opened["payload"]["recall_questions"],
  record: RecallRecordV1 | RecallRecordV2 | undefined,
): { kind: "none" } | { kind: "no_answer" } | { kind: "number"; value: string } {
  const question = questions.find(
    (q) => q.answer_type === "number" && q.metric_id === metricId,
  );
  if (question === undefined || record === undefined) return { kind: "none" };
  const answer = record.answers.find((a) => a.question_id === question.id);
  if (answer !== undefined && answer.kind === "number") {
    return { kind: "number", value: answer.value };
  }
  return { kind: "no_answer" };
}

function nowFor(
  then: Readonly<FigureV1>,
  metric: MetricDefinitionV1,
  figures: FiguresState | null,
): Now {
  if (then.kind === "self-reported") return { kind: "own" };
  if (figures === null || figures.status === "loading") {
    return { kind: "message", text: REVEAL_COPY.nowLoading };
  }
  if (figures.status === "failed") {
    return { kind: "message", text: nowMessageFor({ kind: "request_failed" }) };
  }
  const picked = pickNow(then, metric, figures.figures);
  if (!picked.found) {
    return { kind: "message", text: nowMessageFor({ kind: picked.reason }) };
  }
  return {
    kind: "value",
    figure: picked.figure,
    note: nowMessageFor({
      kind: "found",
      fallback: picked.fallback,
      retrievedAt: picked.figure.retrieved_at,
    }),
  };
}

const DECIMAL = /^-?\d+(\.\d+)?$/;

/**
 * A typed answer, shown like the figures beside it. It is already in the shown
 * unit. It never drops a digit the reader typed: 3.456 stays 3.456.
 */
function shownAnswer(value: string, unit: string, region: string): string {
  if (!DECIMAL.test(value)) return value;
  const point = value.indexOf(".");
  const digits = point === -1 ? 0 : value.length - point - 1;
  return formatValue(value, region, Math.max(displayPrecisionForUnit(unit) ?? 0, digits));
}

/** A part of a line, with one full stop: "U.S." stays "U.S.", never "U.S..". */
const part = (text: string): string =>
  text.endsWith(".") ? text : OPEN_COPY.figurePart.replace("{part}", text);

/** One source line set for a figure: the publisher, the series and the link. */
function SourceLines({ figure, label }: { figure: Readonly<FigureV1>; label: string }) {
  return (
    <>
      <p>{label.replace("{source}", figure.source)}</p>
      <p>{OPEN_COPY.figureSeries.replace("{series}", figure.series_id)}</p>
      <p>
        {REVEAL_COPY.asPublished
          .replace("{value}", figure.value)
          .replace("{unit}", figure.unit)}
      </p>
    </>
  );
}

function CheckLink({ url }: { url: string }) {
  return (
    <p>
      <a href={url} rel="noreferrer noopener" target="_blank" data-source-link="">
        {REVEAL_COPY.checkAtSource}
      </a>
    </p>
  );
}

function sourceUrlOf(figure: Readonly<FigureV1>): string | undefined {
  return figure.kind === "official" ? figure.source_url : undefined;
}

function Row({
  then,
  metric,
  figures,
  remembered,
}: {
  then: Readonly<FigureV1>;
  metric: MetricDefinitionV1;
  figures: FiguresState | null;
  remembered: ReturnType<typeof rememberedFor>;
}) {
  const own = then.kind === "self-reported";
  const name = own ? metric.display_name : shortNameFor(then.metric_id, metric.display_name);
  const thenShown = displayFigureValue(then.value, then.unit, then.region);
  const unit = thenShown.unit;
  const now = nowFor(then, metric, figures);
  const nowFigure = now.kind === "value" ? now.figure : undefined;
  const change =
    nowFigure === undefined ? undefined : computeChange(then, nowFigure, { allowSamePeriod: true });
  const kind = receiptKindFor(then, nowFigure, change);
  const fixture = isFixtureFigure(then) || (nowFigure !== undefined && isFixtureFigure(nowFigure));

  const thenPeriod = formatPeriod(then.period, then.region);
  const periods =
    nowFigure === undefined || kind === "same_period"
      ? OPEN_COPY.figurePeriod.replace("{period}", thenPeriod)
      : OPEN_COPY.figurePeriods
          .replace("{then}", thenPeriod)
          .replace("{now}", formatPeriod(nowFigure.period, nowFigure.region));

  // The change, built from the shown values so the formula ends on the same text.
  let changeLine: string | null = null;
  let formula: ReactNode = null;
  if (kind === "compared" && change !== undefined && change.comparable && nowFigure !== undefined) {
    const rescale = displayRescaleForUnit(then.unit);
    const shownResult =
      rescale === null
        ? change
        : displayChangeResult(
            change,
            rescaledChangeInputs(then.value, nowFigure.value, {
              divisor: rescale.divisor as DisplayRescale["divisor"],
              unit: rescale.displayUnit,
            }),
          );
    const text = formatChange(shownResult, then.region, {
      differenceDigits: differenceDigitsFor(unit, shownResult.then.value, shownResult.now.value),
    });
    changeLine = OPEN_COPY.figureChange.replace("{change}", text.percent ?? text.difference);
    formula = (
      <FormulaLine
        result={change}
        shown={text}
        k={rescale === null ? 0 : String(rescale.divisor).length - 1}
        seriesId={then.series_id}
        sourceUrls={[sourceUrlOf(then), sourceUrlOf(nowFigure)]}
      />
    );
  }

  const notes: string[] = [];
  if (kind === "same_period") notes.push(samePeriodLine(then.period));
  if (kind === "not_comparable" && change !== undefined && !change.comparable) {
    notes.push(REVEAL_COPY.notComparable, REVEAL_COPY.reason[change.reason]);
    // The line under the name holds the sealed unit and region; say the Now ones too.
    if (nowFigure !== undefined && (nowFigure.unit !== then.unit || nowFigure.region !== then.region)) {
      notes.push(
        OPEN_COPY.figureNowUnitRegion
          .replace("{unit}", part(displayFigureValue(nowFigure.value, nowFigure.unit, nowFigure.region).unit))
          .replace("{region}", part(nowFigure.region)),
      );
    }
  }

  const rescaleNote = rescaleNoteText(then.unit, unit);
  // A not comparable row has no formula, so the Now figure's exact value and
  // source are printed here even when its source and series match the sealed one.
  const nowSourceShown =
    nowFigure !== undefined &&
    (kind === "not_comparable" ||
      nowFigure.source !== then.source ||
      nowFigure.series_id !== then.series_id);
  // One link per distinct source_url. On a compared row FormulaLine draws them.
  const links =
    formula !== null
      ? []
      : [...new Set([sourceUrlOf(then), nowFigure && sourceUrlOf(nowFigure)])].filter(
          (url): url is string => url !== undefined && url !== "",
        );

  const rememberedText =
    remembered.kind === "number"
      ? shownAnswer(remembered.value, unit, then.region)
      : remembered.kind === "no_answer"
        ? OPEN_COPY.noAnswer
        : null;

  return (
    <tr className={styles.row} data-figure-row="" data-kind={own ? "own" : kind}>
      <th scope="row" className={styles.nameCell}>
        <details className={styles.details}>
          <summary className={styles.name}>
            <span data-user-content={own ? "" : undefined}>{name}</span>
          </summary>
          <div className={styles.sources} data-figure-sources="">
            {formula}
            {own ? (
              <p>{REVEAL_COPY.labelSelfReported}</p>
            ) : (
              <>
                {name === metric.display_name ? null : (
                  <p data-series-name="">
                    {OPEN_COPY.figureSeriesName.replace("{name}", metric.display_name)}
                  </p>
                )}
                <p data-retrieved="then">
                  {OPEN_COPY.figureThenRetrieved.replace("{label}", figureLabel(then, "then"))}
                </p>
                {nowFigure === undefined ? null : (
                  <p data-retrieved="now">
                    {OPEN_COPY.figureNowRetrieved.replace("{label}", figureLabel(nowFigure, "now"))}
                  </p>
                )}
                <SourceLines figure={then} label={OPEN_COPY.figureSource} />
                {nowSourceShown && nowFigure !== undefined ? (
                  <>
                    <SourceLines figure={nowFigure} label={OPEN_COPY.figureNowSource} />
                    {kind === "not_comparable" ? (
                      <p data-now-detail="">
                        {OPEN_COPY.figureNowPeriodUnitRegion
                          .replace("{period}", part(formatPeriod(nowFigure.period, nowFigure.region)))
                          .replace("{unit}", part(nowFigure.unit))
                          .replace("{region}", part(nowFigure.region))}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </>
            )}
            {rescaleNote === undefined ? null : <p>{rescaleNote}</p>}
            {own || displayPrecisionForUnit(unit) === undefined ? null : (
              <p data-rounded-note="">{REVEAL_COPY.roundedNote}</p>
            )}
            {links.map((url) => (
              <CheckLink key={url} url={url} />
            ))}
          </div>
        </details>
        <p className={styles.meta} data-figure-meta="">
          {own ? (
            <>
              <span data-user-content="">{part(then.unit)}</span>{" "}
              <span data-user-content="">{part(then.region)}</span>{" "}
              <span>{OPEN_COPY.ownNumber}</span>{" "}
              <span data-user-content="">
                {OPEN_COPY.figurePeriod.replace("{period}", thenPeriod)}
              </span>
            </>
          ) : (
            <>
              <span>{part(unit)}</span> <span>{part(then.region)}</span>{" "}
              <span>{part(then.source)}</span> <span>{periods}</span>
              {changeLine === null ? null : <> <span data-change="">{changeLine}</span></>}
              {fixture ? <> <span>{part(REVEAL_COPY.labelFixtureData)}</span></> : null}
            </>
          )}
        </p>
        {notes.map((note) => (
          <p key={note} className={styles.meta}>
            {note}
          </p>
        ))}
      </th>
      <td className={styles.cell} data-empty={rememberedText === null ? "" : undefined}>
        <span className={styles.label}>
          {OPEN_COPY.youRemembered}
        </span>
        {rememberedText === null ? null : (
          <span className={styles.value} data-figure-value="remembered" data-user-content="">
            {rememberedText}
          </span>
        )}
      </td>
      <td className={styles.cell}>
        <span className={styles.label}>
          {OPEN_COPY.figuresThen}
        </span>
        <span
          className={styles.value}
          data-figure-value="then"
          data-user-content={own ? "" : undefined}
        >
          {own ? then.value : thenShown.text}
        </span>
      </td>
      <td className={styles.cell}>
        <span className={styles.label}>
          {OPEN_COPY.figuresNow}
        </span>
        {now.kind === "own" ? (
          <span className={styles.value} data-figure-value="own">
            {OPEN_COPY.onlyYouKnow}
          </span>
        ) : now.kind === "message" ? (
          <span className={styles.message} data-now-message="">
            {now.text}
          </span>
        ) : (
          <>
            <span className={styles.value} data-figure-value="now">
              {displayFigureValue(now.figure.value, now.figure.unit, now.figure.region).text}
            </span>
            {now.note === null ? null : (
              <span className={styles.message} data-now-message="">
                {now.note}
              </span>
            )}
          </>
        )}
      </td>
    </tr>
  );
}

/** The numbers table. Renders nothing for a letter with no figures. */
export function RevealFigures({ opened, record, figures }: RevealFiguresProps) {
  const { payload } = opened;
  const metricById = new Map<string, MetricDefinitionV1>();
  for (const metric of payload.metrics) metricById.set(metric.id, metric);

  // Official figures first, then the reader's own, each in sealed order.
  const ordered = [
    ...payload.figures.filter((figure) => figure.kind !== "self-reported"),
    ...payload.figures.filter((figure) => figure.kind === "self-reported"),
  ];
  const rows = ordered.flatMap((figure, index) => {
    const metric = metricById.get(figure.metric_id);
    // The sealed schema forbids a figure with no metric; skip rather than invent a name.
    if (metric === undefined) return [];
    return [{ key: `${figure.metric_id}-${index}`, figure, metric }];
  });
  if (rows.length === 0) return null;

  return (
    <section className={styles.figures} aria-labelledby="reveal-numbers">
      <h2 id="reveal-numbers" className={styles.heading} tabIndex={-1} data-figures-heading="">
        {OPEN_COPY.yourNumbers}
      </h2>
      <table className={styles.table}>
        <thead className={styles.head}>
          <tr>
            <th scope="col" className={styles.nameHead}>
              <span className={styles.srOnly}>{OPEN_COPY.figuresName}</span>
            </th>
            <th scope="col">{OPEN_COPY.youRemembered}</th>
            <th scope="col">{OPEN_COPY.figuresThen}</th>
            <th scope="col">{OPEN_COPY.figuresNow}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Row
              key={row.key}
              then={row.figure}
              metric={row.metric}
              figures={figures}
              remembered={rememberedFor(row.figure.metric_id, payload.recall_questions, record)}
            />
          ))}
        </tbody>
      </table>
    </section>
  );
}
