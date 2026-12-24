//
// The Scene headline.
// The only h1 on the page that renders it. It
// shows one line of text from the caller, and carries no Tagline and no Eyebrow.
//
// The landing page keeps its Tagline. `splitTagline` still lives here, so the
// landing hero can keep the end of the Tagline on one line (F2.3). That
// phrase is TAGLINE_KEPT_TOGETHER in the brand copy module.
//
// `data-scene-ceiling` marks the element whose bottom sets the dust ceiling in
// the Soil_Canvas (R6.16).

import { TAGLINE_KEPT_TOGETHER } from "@/components/brand/copy";

import styles from "./scene.module.css";

const NBSP = "\u00a0";

/**
 * Splits the Tagline so that TAGLINE_KEPT_TOGETHER can sit in a nowrap span.
 * `before` is the text ahead of it, and `kept` is that phrase with a
 * non-breaking space between its two words. A tagline without the phrase is
 * returned whole in `before`.
 */
export function splitTagline(tagline: string): { before: string; kept: string } {
  const at = tagline.indexOf(TAGLINE_KEPT_TOGETHER);
  if (at < 0) {
    return { before: tagline, kept: "" };
  }
  return {
    before: tagline.slice(0, at),
    kept: TAGLINE_KEPT_TOGETHER.replace(" ", NBSP),
  };
}

/**
 * Splits the text ahead of the kept phrase into its first sentence and the
 * rest. The sentence ends at the first ". ". Text without one is all sentence.
 */
export function splitFirstSentence(before: string): { sentence: string; rest: string } {
  const end = before.indexOf(". ");
  if (end < 0) {
    return { sentence: before, rest: "" };
  }
  return { sentence: before.slice(0, end + 1), rest: before.slice(end + 1) };
}

/**
 * Joins the last two words of a sentence with a non-breaking space, so
 * "with time." never breaks between "with" and "time.". Only the rendered
 * text changes; the Brand_Copy string keeps its ordinary spaces.
 */
export function joinLastWords(sentence: string): string {
  const at = sentence.lastIndexOf(" ");
  if (at < 0) {
    return sentence;
  }
  return sentence.slice(0, at) + NBSP + sentence.slice(at + 1);
}

export type SceneHeadlineProps = {
  /** The headline text, already filled in (for example "Maya's letter"). */
  text: string;
};

export function SceneHeadline({ text }: SceneHeadlineProps) {
  return (
    <h1 className={styles.headline} data-scene-ceiling data-scene-headline>
      {text}
    </h1>
  );
}
