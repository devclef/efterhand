"use client";

// Reveal (spec 22, design.md "Screens > Reveal", mockups/reveal.png and
// reveal-phone.png).
//
// The seal is broken. Each author question shows what the reader remembered
// beside what was written, then comes the letter, then the figures. The two
// texts of a question always share one class, so neither looks heavier, and
// nothing here compares them or says anything about the difference
// (neutrality.md).

import { useEffect, type ReactNode } from "react";

import { LETTERS_HREF, OPEN_LETTER_HREF } from "@/components/letters/routes";
import { FiguresThenNow, SelfReportedOnly } from "@/components/reveal/FiguresThenNow";
import { useFigures, type FiguresState } from "@/components/reveal/figures-api";
import type { Opened } from "@/components/reveal/opening-machine";
import { sealedAnswerOf, testimonyTextOf } from "@/components/reveal/receipts";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { browserTimeZone, formatLetterDate } from "@/components/ui/letter-date";
import { BrokenWax } from "@/components/wax/BrokenWax";
import type { WaxColour } from "@/components/wax/params";
import { BRAND } from "@/lib/brand";
import type { RecallRecordV1, RecallRecordV2 } from "@/lib/recall";

import { OPEN_COPY } from "./copy";
import { useHeadingFocus } from "./heading-focus";
import styles from "./Reveal.module.css";
import { saveCopy as saveCopyFile, type SaveCopyInput } from "./save-copy";

/** Answers longer than this use the smaller size on both sides. */
export const LONG_ANSWER = 160;

const WAX_SIZE = 240;

export type RevealProps = {
  /** The opened letter; its payload holds the sealed content. */
  opened: Opened;
  /** The stored recall record: what the reader remembered. */
  record: RecallRecordV1 | RecallRecordV2;
  /** The letter's wax colour, or null for formats 1 and 2 (shown red). */
  wax?: WaxColour | null;
  /**
   * True once the envelope hash has been checked. Only then does the letter
   * line say "Unchanged". Defaults to whether `opened` carries a valid hash,
   * because an `Opened` is only made after the check passed.
   */
  hashVerified?: boolean;
  /** True when the break was already seen: the wax is drawn parted, still. */
  breakSeen?: boolean;
  /**
   * True when the Reveal replaces Remember during this visit: the name heading
   * takes focus as it mounts, because Remember's button is gone.
   */
  focusOnMount?: boolean;
  /** The zone the sealing date is written in. Defaults to the browser's. */
  timeZone?: string;
  /** Saves the copy. Defaults to `saveCopy`; a test passes its own. */
  onSaveCopy?: (input: SaveCopyInput) => void;
};

/** The size class both answers of one question use. */
export function answerSize(remembered: string, wrote: string | undefined): "long" | "normal" {
  return remembered.length > LONG_ANSWER || (wrote ?? "").length > LONG_ANSWER
    ? "long"
    : "normal";
}

/**
 * Picks the body. Figures are read from the API only when the letter has
 * sealed official figures, as the old reveal does.
 */
export function Reveal(props: RevealProps) {
  const hasOfficial = props.opened.payload.figures.some(
    (figure) => figure.kind !== "self-reported",
  );
  return hasOfficial ? <RevealWithFigures {...props} /> : <RevealBody {...props} figures={null} />;
}

function RevealWithFigures(props: RevealProps) {
  const figures = useFigures();
  return <RevealBody {...props} figures={figures} />;
}

type Pair = { id: string; question: string; remembered: string; wrote: string | undefined };

function Answers({ pair, wax }: { pair: Pair; wax: ReactNode }) {
  const size = answerSize(pair.remembered, pair.wrote);
  const answerClass = size === "long" ? `${styles.answer} ${styles.long}` : styles.answer;
  const remembered = (
    <div className={styles.side}>
      <p className={styles.label}>{OPEN_COPY.youRemembered}</p>
      <p className={answerClass} data-answer="remembered" data-user-content="">
        {pair.remembered}
      </p>
    </div>
  );
  if (pair.wrote === undefined) {
    return (
      <div className={`${styles.pair} ${styles.alone}`} data-pair="">
        {wax}
        {remembered}
      </div>
    );
  }
  return (
    <div className={wax === null ? styles.pair : `${styles.pair} ${styles.first}`} data-pair="">
      {remembered}
      {wax}
      <div className={styles.side}>
        <p className={styles.label}>{OPEN_COPY.youWrote}</p>
        <p className={answerClass} data-answer="wrote" data-user-content="">
          {pair.wrote}
        </p>
      </div>
    </div>
  );
}

/** The body, given the figures state: null when nothing is fetched. */
export function RevealBody({
  opened,
  record,
  wax = null,
  hashVerified,
  breakSeen = false,
  focusOnMount = false,
  timeZone,
  onSaveCopy = saveCopyFile,
  figures,
}: RevealProps & { figures: FiguresState | null }) {
  const { payload, header, envelopeHash } = opened;
  const named = "name" in payload && typeof payload.name === "string" && payload.name !== "";
  const title = named ? (payload as { name: string }).name : OPEN_COPY.yourLetter;
  const zone = timeZone ?? browserTimeZone();
  const sealedDate = formatLetterDate(header.sealedAt, { kind: "iana", timeZone: zone });
  const verified = hashVerified ?? /^[0-9a-f]{64}$/.test(envelopeHash);
  const heading = useHeadingFocus<HTMLHeadingElement>(focusOnMount);

  // The name is also the page title.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const before = document.title;
    document.title = `${title} · ${BRAND.name}`;
    return () => {
      document.title = before;
    };
  }, [title]);

  const pairs: Pair[] = payload.recall_questions.flatMap((question) =>
    question.answer_type === "text"
      ? [
          {
            id: question.id,
            question: question.text,
            remembered: testimonyTextOf(record, question.id),
            wrote: sealedAnswerOf(question),
          },
        ]
      : [],
  );

  const brokenWax = (
    <div className={breakSeen ? `${styles.wax} ${styles.still}` : styles.wax} data-break-seen={breakSeen ? "" : undefined}>
      <BrokenWax hash={envelopeHash} wax={wax ?? "red"} size={WAX_SIZE} alt="" />
    </div>
  );

  const figureCount = payload.figures.length;

  return (
    <Page
      screen="reveal"
      layout="reveal"
      header={
        <Header
          wordmark={{ label: OPEN_COPY.wordmark, href: "/" }}
          links={[
            { label: OPEN_COPY.yourLetters, href: LETTERS_HREF },
            { label: OPEN_COPY.openALetter, href: OPEN_LETTER_HREF },
          ]}
          navLabel={OPEN_COPY.navLabel}
        />
      }
    >
      <h1
        ref={heading}
        tabIndex={-1}
        className={styles.name}
        data-user-content={named ? "" : undefined}
      >
        {title}
      </h1>

      {pairs.length === 0 ? brokenWax : null}
      {pairs.map((pair, index) => (
        <section key={pair.id} className={styles.question} aria-labelledby={`reveal-${pair.id}`}>
          <h2 id={`reveal-${pair.id}`} className={styles.questionText} data-user-content="">
            {pair.question}
          </h2>
          <Answers pair={pair} wax={index === 0 ? brokenWax : null} />
        </section>
      ))}

      <div className={styles.close}>
        <section className={styles.letter} aria-labelledby="reveal-letter">
          <h2 id="reveal-letter" className={styles.letterLine}>
            {(verified ? OPEN_COPY.letterUnchanged : OPEN_COPY.letterSealedOn).replace(
              "{date}",
              sealedDate,
            )}
          </h2>
          <p className={styles.letterText} data-user-content="">
            {payload.letter_text}
          </p>
        </section>

        {figureCount > 0 ? (
          <div className={styles.figures}>
            {figures !== null ? (
              <FiguresThenNow opened={opened} record={record} figures={figures} primaryCard={false} />
            ) : (
              <SelfReportedOnly payload={payload} />
            )}
          </div>
        ) : null}

        <div className={styles.actions}>
          <Button
            variant="filled"
            onClick={() =>
              onSaveCopy({ payload, record, header, envelopeHash, timeZone: zone })
            }
          >
            {OPEN_COPY.saveCopy}
          </Button>
          <Button variant="outlined" href="/seal">
            {OPEN_COPY.writeAnother}
          </Button>
        </div>
      </div>
    </Page>
  );
}
