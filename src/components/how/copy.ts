//
// User-facing strings for the How it is sealed page at /how-it-is-sealed
// (spec 22 design.md "How it is sealed", Requirement 12.2). Tone (tone.md) and
// neutrality (neutrality.md) apply. No exclamation marks. The copy says only
// that the wax pattern is drawn from the sealed letter; it never says the
// picture proves or verifies anything (Requirement 2.5).
//
// Each statement matches the code that makes it true. The commit that wrote
// this copy names those files.
//
// Plain readonly constants only. No JSX lives here.

import { BRAND } from "@/lib/brand";

export type HowStatement = {
  /** Stable key for React lists and tests. */
  readonly id: string;
  /** The statement's short heading. */
  readonly title: string;
  /** One or two short sentences. */
  readonly body: string;
};

export type HowSection = {
  /** Stable key for React lists and tests. */
  readonly id: string;
  /** The section heading (h2). */
  readonly title: string;
  /** One short paragraph. */
  readonly body: string;
};

/** The source code link in the footer, the same as Home's. */
export const HOW_SOURCE_URL = "https://github.com/devclef/efterhand";

export const HOW_COPY = {
  /** The one h1 on the page. It opens the page. */
  heading: "We keep your letter. We cannot read it.",

  /** The line under the heading. */
  lead: `${BRAND.name} stores the sealed letter and the date. It never has the key.`,

  /** The five numbered statements, in order. The fifth is Requirement 12.2. */
  statements: [
    {
      id: "browser-locks",
      title: "Your browser locks the letter",
      body: "It is encrypted on your device before anything is sent. Its name, your questions and your answers are encrypted too.",
    },
    {
      id: "passkey-key",
      title: "Your passkey is the key",
      body: `One ${BRAND.name} passkey locks all your letters, and each letter still has its own key. ${BRAND.name} never receives it. A backup key works too, if you keep one. If you lose the passkey, every letter that has no backup key stays locked. Nobody can open those letters.`,
    },
    {
      id: "date-lock",
      title: "The date is the second lock",
      body: "Our server holds a second part of the lock and hands it over only on the opening date, by its own clock. Until then, neither key opens the letter, even for you. If daylight saving time changes between sealing and opening, a letter sealed in the last hour before local midnight can open one day off.",
    },
    {
      id: "no-change",
      title: "The letter cannot change",
      body: "A hash of the sealed envelope is stored with it and checked again when it opens. If the letter changed, it would not open. The pattern in the wax is drawn from the sealed letter.",
    },
    {
      id: "what-we-see",
      title: "What we can see",
      body: "When each letter was sealed and when it opens, its wax colour, its envelope hash, and which letters share a passkey. Not whose they are, not their names, and not a word inside.",
    },
  ] as const satisfies readonly HowStatement[],

  /** The sections after the statements, in order. */
  sections: [
    {
      id: "one-site",
      title: "Tied to one site",
      body: `Your ${BRAND.name} passkey works only on the site it was made on. If your letters are later served from another address, the passkey will not open them there. A backup key opens its letter anywhere the letter is served.`,
    },
    {
      id: "needs-server",
      title: `Opening needs ${BRAND.name}`,
      body: `To open a letter, this ${BRAND.name} server must release its time-lock secret. If the service or its database is gone, sealed letters cannot be opened. Your letters lists the ones sealed with your passkey. Keep your letter cards and any backup key cards too.`,
    },
    {
      id: "fingerprint",
      title: "The Fingerprint",
      body: "Each letter has a Fingerprint, a short code made from its sealed envelope. It is printed on your letter card and shown again when you open the letter. If all 16 groups match, the envelope has not changed since it was sealed.",
    },
    {
      id: "browser-risk",
      title: "What your browser runs",
      body: `Your browser locks and opens each letter, so a letter is only as safe as the code this site sends. ${BRAND.name} loads no outside scripts or analytics on these pages. A harmful script on a letter's page could still read that letter while it is open. That is why each letter asks for its own key, on its own page.`,
    },
  ] as const satisfies readonly HowSection[],
} as const;

export type HowCopy = typeof HOW_COPY;
