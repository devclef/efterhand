// Every word on Home (spec 22, design.md "Home"). The tagline is defined once,
// in ../brand/copy.ts, and the name in @/lib/brand.

import { BRAND_COPY } from "@/components/brand/copy";
import { BRAND } from "@/lib/brand";

export const HOME_COPY = {
  wordmark: BRAND.name,
  /** The tagline, one sentence to a line. Joined by a space it is the tagline. */
  headline: BRAND_COPY.tagline.split(/(?<=\.) /),
  text: "Seal what you believe today. When it opens, say what you remember before you read a word. No two seals are the same.",
  write: "Write a letter",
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
