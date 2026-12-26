// "Save a copy" on the Reveal (spec 22, design.md "Screens > Reveal").
//
// Builds the text of `efterhand-{sealing day}.txt` from the opened letter and
// saves it in the browser. Nothing is sent anywhere: the file is a Blob with an
// object URL and a download link. The text holds only what the Reveal shows,
// in its order: the name, the dates, each question with what the reader
// remembered and what was written, the letter exactly as sealed, the sealed
// figures with their provenance, and the fingerprint as the last line.
//
// The two texts of a question are set side by side and never compared
// (neutrality.md). Figures keep their period, unit, region and source
// (data-integrity.md). Browser-only: `saveCopy` needs `document` and `URL`.

import type { RecallRecordV1, RecallRecordV2 } from "@/lib/recall";
import { displayRescaleForUnit, formatPeriod } from "@/lib/figures";
import { formatFingerprint } from "@/lib/seal-format/fingerprint";
import { calendarDayIn, formatLetterDate } from "@/components/ui/letter-date";
import type { OpenedPayload } from "@/components/reveal/opened-payload";
import { sealedAnswerOf, testimonyTextOf } from "@/components/reveal/receipts";
import { displayFigureValue } from "@/components/reveal/display-figure";
import { OPEN_COPY } from "./copy";

/** What the copy is made from. Format 3 payloads also carry `name`. */
export type SaveCopyInput = {
  payload: OpenedPayload & { name?: string };
  record: RecallRecordV1 | RecallRecordV2;
  header: { sealedAt: string; opensAt: string };
  /** The verified envelope hash, 64 lowercase hex characters. */
  envelopeHash: string;
  /** The zone the dates are written in: the reader's own. */
  timeZone: string;
};

/** The file name: `efterhand-{sealing day}.txt`, the day in `timeZone`. */
export function copyFileName(sealedAt: string, timeZone: string): string {
  return OPEN_COPY.copyFileName.replace(
    "{day}",
    calendarDayIn(new Date(sealedAt), timeZone),
  );
}

/** The text of the copy. Lines end in "\n"; the fingerprint is the last line. */
export function buildCopyText(input: SaveCopyInput): string {
  const { payload, record, header, envelopeHash, timeZone } = input;
  const zone = { kind: "iana", timeZone } as const;
  const sealedDate = formatLetterDate(header.sealedAt, zone);
  const opensDate = formatLetterDate(header.opensAt, zone);
  const blocks: string[] = [];

  blocks.push(
    [
      payload.name ?? OPEN_COPY.yourLetter,
      OPEN_COPY.copySealed.replace("{date}", sealedDate),
      OPEN_COPY.copyOpens.replace("{date}", opensDate),
    ].join("\n"),
  );

  for (const question of payload.recall_questions) {
    if (question.answer_type !== "text") continue;
    const lines = [
      question.text,
      "",
      OPEN_COPY.youRemembered,
      testimonyTextOf(record, question.id),
    ];
    const sealed = sealedAnswerOf(question);
    if (sealed !== undefined) lines.push("", OPEN_COPY.youWrote, sealed);
    blocks.push(lines.join("\n"));
  }

  blocks.push(OPEN_COPY.letterUnchanged.replace("{date}", sealedDate));
  blocks.push(payload.letter_text);

  if (payload.figures.length > 0) {
    blocks.push(OPEN_COPY.yourNumbers);
    for (const figure of payload.figures) {
      const metric = payload.metrics.find((m) => m.id === figure.metric_id);
      const shown = displayFigureValue(figure.value, figure.unit, figure.region);
      const lines = [metric?.display_name ?? figure.unit];
      const remembered = rememberedNumberOf(input, figure.metric_id, figure.unit);
      if (remembered !== null) lines.push(remembered);
      lines.push(
        OPEN_COPY.copyThen
          .replace("{value}", shown.text)
          .replace("{unit}", shown.unit)
          .replace("{period}", formatPeriod(figure.period, figure.region))
          .replace("{region}", figure.region),
      );
      if (shown.unit !== figure.unit) {
        lines.push(
          OPEN_COPY.copyAsPublished
            .replace("{value}", figure.value)
            .replace("{unit}", figure.unit),
        );
      }
      if (figure.kind === "official") {
        lines.push(
          OPEN_COPY.copySource
            .replace("{source}", figure.source)
            .replace("{series}", figure.series_id),
          OPEN_COPY.copySourceLink.replace("{url}", figure.source_url),
        );
      } else {
        lines.push(OPEN_COPY.copySelfReported);
      }
      blocks.push(lines.join("\n"));
    }
  }

  blocks.push(
    OPEN_COPY.copyFingerprint.replace(
      "{fingerprint}",
      formatFingerprint(envelopeHash) ?? envelopeHash,
    ),
  );
  return `${blocks.join("\n\n")}\n`;
}

/**
 * The reader's remembered number for the number question on `metricId`, as a
 * line, or null when the letter asked none. The number is written as the
 * reader typed it, in the unit the figure is shown in.
 */
function rememberedNumberOf(
  input: SaveCopyInput,
  metricId: string,
  unit: string,
): string | null {
  const question = input.payload.recall_questions.find(
    (q) => q.answer_type === "number" && q.metric_id === metricId,
  );
  if (question === undefined) return null;
  const answer = input.record.answers.find((a) => a.question_id === question.id);
  if (answer === undefined || answer.kind !== "number") {
    return OPEN_COPY.copyRemembered.replace("{value}", OPEN_COPY.noAnswer);
  }
  const shownUnit = displayRescaleForUnit(unit)?.displayUnit ?? unit;
  return OPEN_COPY.copyRememberedUnit
    .replace("{value}", answer.value)
    .replace("{unit}", shownUnit);
}

/** The browser parts `saveCopy` uses, so a test can pass its own. */
export type SaveCopyEnv = {
  document: Pick<Document, "createElement" | "body">;
  URL: Pick<typeof URL, "createObjectURL" | "revokeObjectURL">;
};

/**
 * Save the copy as a file. Makes a Blob and an object URL, clicks a download
 * link, then lets the URL go. Sends no request.
 */
export function saveCopy(
  input: SaveCopyInput,
  env: SaveCopyEnv = { document, URL },
): void {
  const blob = new Blob([buildCopyText(input)], {
    type: "text/plain;charset=utf-8",
  });
  const url = env.URL.createObjectURL(blob);
  const link = env.document.createElement("a");
  link.href = url;
  link.download = copyFileName(input.header.sealedAt, input.timeZone);
  link.rel = "noopener";
  env.document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => env.URL.revokeObjectURL(url), 0);
}
