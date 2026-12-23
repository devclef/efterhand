import type { Opened } from "./opening-machine";
import { formatLocalDateTime } from "@/components/live/format";
import { WaxSeal } from "@/components/ui/WaxSeal";
import { LIVE_COPY, REVEAL_COPY } from "./copy";
import styles from "./reveal.module.css";

/**
 * Stage 2 of the reveal (design.md "Reveal", R10.1-R10.4, spec 09 L6).
 *
 * The letter stage is split in two so the paper can hold the letter alone:
 *
 * - `SealedLetterCaption` is the Caption_Block, which sits on the dark above
 *   the paper: the Stage heading (a real `h2`), the wax seal and the local
 *   "Sealed on {date and time}" line.
 * - `SealedLetterText` is the Letter_Text alone: one `<p>` whose only child is
 *   the sealed text, `white-space: pre-wrap` from the stylesheet.
 *
 * `SealedLetter` composes both for callers that want the whole stage in one
 * section. `LetterBlock` places the caption and the paper itself.
 *
 * No commentary, grade or summary is added to the letter (neutrality.md). This
 * module holds no state, reads no clock and logs nothing. Every date comes from
 * the date helpers and every user-facing string from copy.ts.
 */

export type SealedLetterProps = {
  /** The opened letter; its payload holds the sealed text and its header the seal date. */
  opened: Opened;
  /** The letter's id. It is the seal's pattern key, so each letter gets its own look. */
  letterId?: string;
};

export type SealedLetterCaptionProps = SealedLetterProps;

/**
 * The Caption_Block: the heading and the labels that sit above the paper.
 * Renders no paper and no letter text.
 */
export function SealedLetterCaption({
  opened,
  letterId,
}: SealedLetterCaptionProps) {
  return (
    <>
      <h2 tabIndex={-1} data-letter-heading="">
        {REVEAL_COPY.stage2Title}
      </h2>

      {letterId === undefined ? null : <WaxSeal patternKey={letterId} size={48} />}

      <p className={styles.period}>
        {LIVE_COPY.sealedOn.replace(
          "{sealedAt}",
          formatLocalDateTime(opened.header.sealedAt),
        )}
      </p>
    </>
  );
}

/**
 * The Letter_Text alone: the sealed text as one text node in one paragraph.
 * It carries `data-user-content`, because the words are the reader's own.
 */
export function SealedLetterText({ opened }: { opened: Opened }) {
  return (
    <p className={styles.letter} data-letter-text="" data-user-content="">
      {opened.payload.letter_text}
    </p>
  );
}

export function SealedLetter({ opened, letterId }: SealedLetterProps) {
  return (
    <section className={styles.sealedLetter}>
      <SealedLetterCaption opened={opened} letterId={letterId} />
      <SealedLetterText opened={opened} />
    </section>
  );
}
