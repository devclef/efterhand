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
