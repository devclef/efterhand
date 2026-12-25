// Every word on Home (spec 23, design.md "Copy"). The tagline is defined once,
// in ../brand/copy.ts, and the name in @/lib/brand. /how-it-is-sealed reads the
// wordmark, header and footer words from here too.

import { BRAND_COPY } from "@/components/brand/copy";
import { BRAND } from "@/lib/brand";

export const HOME_COPY = {
  wordmark: BRAND.name,
  /** Under the wordmark, on Home only. The phrase is "i efterhand", never the bare word. */
  note: "From the Swedish “i efterhand”: in hindsight",
  /** Two lines from 720 px. A phone finds its own. */
  headline: ["Read what you believed,", "in hindsight."],
  text: "Write a letter to yourself about what is true today. Seal it, and open it on a date you choose, once you know how things went.",
  /** The filled button at the top and the outlined one at the end. */
  write: "Write a letter",
  facts: "Sealed for at least 3 months. No account. We cannot read it.",
  /** The example: one question, what was remembered and what was written. */
  gap: {
    heading: "Before you read it, you say what you remember.",
    question: "Why am I taking this job?",
    rememberedLabel: "You remembered",
    remembered: "For the money, mostly.",
    wroteLabel: "You wrote",
    wrote: "To find out if I can lead a team.",
    note: "An example, opened after a year. Efterhand shows you both answers and adds nothing.",
  },
  how: {
    heading: "How it works",
    /** The numbers are words here, because the list shows no markers. */
    steps: [
      {
        heading: "1. Write and seal",
        text: "Write what you believe, and answer up to three questions for later. Pick a date at least 3 months away.",
      },
      {
        heading: "2. Let time pass",
        text: "Nobody can open the letter early, not even you. It is encrypted, so we cannot read it.",
      },
      {
        heading: "3. Remember, then read",
        text: "Say what you think you answered. Then the seal breaks, and you see both.",
      },
    ],
  },
  why: {
    heading: "Why seal a belief?",
    text: "Once you know how something went, it is hard to recall what you thought before. A sealed letter keeps the thought as it was, so you can meet it again.",
    /** Plain text, no links: /seal takes no occasion from a URL. */
    things: [
      "A decision you are about to make",
      "What you hope this year holds",
      "What worries you at work",
      "How things are with your family",
    ],
  },
  /** The tagline, one sentence to a line. Joined by a space it is the tagline. */
  tagline: BRAND_COPY.tagline.split(/(?<=\.) /),
  header: {
    /** The accessible name of the header links. */
    navLabel: "Pages",
    letters: "Your letters",
    open: "Open a letter",
  },
  footer: {
    navLabel: `About ${BRAND.name}`,
    how: "How it is sealed",
    source: "Source code",
    /** From the LICENSE file at the root of the repository. */
    licence: "MIT licence",
  },
} as const;
