// Feature: 09-demo-polish (Brand_Copy, framing F1 to F4)
//
// The one source of the framing strings: the tagline, the hero sentence (the
// site description), the four ritual steps and the four seal mapping rows.
// The tagline and description are the owner's issue #4 wording.
//
// Pure module: no React import, so `src/lib/page-metadata.ts` and
// `opengraph-image.tsx` can import it. Tone (tone.md) and neutrality
// (neutrality.md) apply.

export const BRAND_COPY = {
  /**
   * Retired by issue #4: no page, card or image shows it. It stays only
   * because src/lib/page-metadata.ts (not frontend-dev's path) still reads
   * it for the site description. Remove it once that file uses heroSentence.
   */
  eyebrow: "The wax seal, resurrected.",
  tagline: "Memory drifts with time. A sealed letter doesn't.",
  heroSentence:
    "Seal what you believe now, a goal, a worry, a decision. When it opens, you remember first, then read what you wrote.",
  ritualSteps: [
    {
      name: "Write",
      line: "A letter to your future self, plain text. Add up to three questions, answer them now, and add an optional receipt.",
    },
    {
      name: "Press the seal",
      line: "Lock the letter with your passkey. It stays locked until the date you choose.",
    },
    {
      name: "Remember",
      line: "When it opens, write what you think you answered, before a word is shown.",
    },
    {
      name: "Receipts",
      line: "What you remembered beside what you wrote, then any numbers then and now.",
    },
  ],
  sealMapping: [
    {
      seal: "Wax that shows whether it was broken",
      product: "A SHA-256 hash of the sealed envelope, plus the AES-GCM tag",
    },
    {
      seal: "The folded paper that hides the page",
      product: "AES-GCM encryption in your browser; the server stores ciphertext, never the letter text",
    },
    {
      seal: "The signet ring that made it yours",
      product: "A passkey (WebAuthn PRF), with an optional backup key card",
    },
    {
      seal: "The archivist who won't open it early",
      product: "A server time lock that releases its half of the key on the opening date",
    },
  ],
} as const;

/**
 * The end of the Tagline that is kept together on one line, so "doesn't."
 * never starts a line alone. The landing headline and the Open Graph image
 * both join its two words with a non-breaking space. It must be a suffix of
 * BRAND_COPY.tagline (brand/copy.test.ts).
 */
export const TAGLINE_KEPT_TOGETHER = "letter doesn't.";
