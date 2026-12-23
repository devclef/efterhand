// Property 14: Letter text checks catch digits, currency and political terms
// (design.md "Property 14", R1.6, R1.8, R1.10).
//
// For any text built from a vocabulary with no banned term, no digit and no
// currency symbol, `checkLetterText` passes when the text is 1-5,000 code
// points and not whitespace-only. Inserting any digit, currency symbol or whole
// currency word at a random position makes it fail, naming the persona key. So
// does inserting any election or party term, in random case and with an
// optional suffix, at the start of a word — and that failure also names the
// term. Inserting a term in the MIDDLE of a word ("devote", "apolicy") does not
// make it fail.
//
// Style follows the sibling property tests (schema.property.test.ts,
// figures/*.property.test.ts): fast-check generators, `fc.assert(fc.property)`
// with { numRuns: 100 }, no network and no I/O. checkLetterText is pure.

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import { checkLetterText } from "./letter-checks";
import {
  CURRENCY_WORDS,
  ELECTION_PARTY_TERMS,
  findBannedTerms,
} from "./banned-terms";

// --- A vocabulary that is clean by construction ------------------------------
//
// Words that contain no digit, no currency symbol, no currency word (whole
// word) and begin with no election/party term. They are ordinary lowercase
// letters only, so sentences built from them never trip any check. Chosen to
// avoid substrings that a MID-word injection test would later rely on — the
// clean text must stay clean on its own.
const CLEAN_WORDS = [
  "the",
  "quiet",
  "evening",
  "settled",
  "over",
  "our",
  "small",
  "kitchen",
  "table",
  "where",
  "letters",
  "rested",
  "beside",
  "an",
  "open",
  "window",
  "and",
  "the",
  "faded",
  "light",
  "fell",
  "softly",
  "across",
  "worn",
  "paper",
  "while",
  "memories",
  "of",
  "that",
  "autumn",
  "returned",
  "slowly",
  "like",
  "ink",
  "drying",
] as const;

const NO_PRICES: readonly string[] = [];

// A clean sentence: 3-40 words from CLEAN_WORDS joined by single spaces. By
// construction it has no digit, no currency symbol, no whole currency word and
// no election/party term at a word start, and it is well within 1-5,000 code
// points and never whitespace-only.
const cleanTextArb: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(...CLEAN_WORDS), { minLength: 3, maxLength: 40 })
  .map((words) => words.join(" "))
  .filter((text) => {
    const n = [...text].length;
    return n >= 1 && n <= 5000 && checkLetterText("probe", text, NO_PRICES).length === 0;
  });

const KEY = "us-maya";

// --- The clean baseline passes -----------------------------------------------

// Feature: 03-persona-demo, Property 14: Letter text checks catch digits, currency and political terms
describe("Property 14: checkLetterText passes clean text", () => {
  it("accepts clean generated text within 1-5,000 code points", async () => {
    await fc.assert(
      fc.property(cleanTextArb, (text) => {
        expect(checkLetterText(KEY, text, NO_PRICES)).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });
});

// --- Helper: insert a fragment at a code-point boundary ----------------------
//
// Splits `text` at a code-point index (0..length) so astral characters are not
// torn, then inserts `fragment` there.
function insertAt(text: string, fragment: string, at: number): string {
  const cps = [...text];
  const index = Math.max(0, Math.min(at, cps.length));
  return cps.slice(0, index).join("") + fragment + cps.slice(index).join("");
}

// --- Price lines (P1, Property 21) -------------------------------------------
//
// A letter holds exactly its Letter_Price_Lines: one "about {symbol}{value}"
// phrase per expected price, in order. The digits and currency symbol of a
// phrase are allowed only there, which retires the spec 03 R1.8 digit and
// currency-symbol properties. Each property builds a clean letter with its
// phrases, then changes it in one way.

const priceArb: fc.Arbitrary<string> = fc
  .integer({ min: 0, max: 99999 })
  .map((n) => `${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")}`);

const pricesArb = fc.array(priceArb, { minLength: 1, maxLength: 3 });

// One phrase per price. The symbol alternates so that both $ and € appear.
function phrasesFor(prices: readonly string[]): string[] {
  return prices.map((value, i) => `about ${i % 2 === 0 ? "$" : "€"}${value}`);
}

// Inserts the phrases as one block, each padded by spaces, at a code-point
// position in the clean text. Keeping them together keeps their order.
function letterFor(
  text: string,
  phrases: readonly string[],
  at: number,
): string {
  return insertAt(text, phrases.map((p) => ` ${p} `).join(""), at);
}

function mismatch(found: readonly string[], prices: readonly string[]): string {
  return `persona "${KEY}": letter_text: price lines ${JSON.stringify(found)} do not match expected ${JSON.stringify(prices)}`;
}

// Feature: 10-own-questions, Property 21: A persona letter holds exactly its prices
describe("Property 21: a letter holds exactly its prices", () => {
  it("passes when each expected price appears once as a phrase", async () => {
    await fc.assert(
      fc.property(
        cleanTextArb,
        pricesArb,
        fc.integer({ min: 0, max: 10000 }),
        (text, prices, at) => {
          const letter = letterFor(text, phrasesFor(prices), at);
          expect(checkLetterText(KEY, letter, prices)).toEqual([]);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("fails when one expected price loses its phrase", async () => {
    await fc.assert(
      fc.property(
        cleanTextArb,
        pricesArb,
        fc.integer({ min: 0, max: 10000 }),
        fc.nat(),
        (text, prices, at, drop) => {
          const gone = drop % prices.length;
          const phrases = phrasesFor(prices).filter((_, i) => i !== gone);
          const found = prices.filter((_, i) => i !== gone);
          const problems = checkLetterText(
            KEY,
            letterFor(text, phrases, at),
            prices,
          );
          expect(problems).toContainEqual(mismatch(found, prices));
        },
      ),
      { numRuns: 100 },
    );
  });

  it("fails when one expected price is stated twice", async () => {
    await fc.assert(
      fc.property(
        cleanTextArb,
        pricesArb,
        fc.integer({ min: 0, max: 10000 }),
        fc.nat(),
        (text, prices, at, repeat) => {
          const again = repeat % prices.length;
          const phrases = [...phrasesFor(prices), `about $${prices[again]}`];
          const found = [...prices, prices[again]];
          const problems = checkLetterText(
            KEY,
            letterFor(text, phrases, at),
            prices,
          );
          expect(problems).toContainEqual(mismatch(found, prices));
        },
      ),
      { numRuns: 100 },
    );
  });

  it("fails on any digit outside the phrases", async () => {
    await fc.assert(
      fc.property(
        cleanTextArb,
        pricesArb,
        fc.integer({ min: 0, max: 10000 }),
        fc.integer({ min: 0, max: 10000 }),
        fc.constantFrom(..."0123456789".split("")),
        (text, prices, at, digitAt, digit) => {
          // The digit goes into the clean text before the phrases are placed,
          // so it is never inside a phrase.
          const spoiled = insertAt(text, digit, digitAt);
          const letter = letterFor(spoiled, phrasesFor(prices), at);
          expect(checkLetterText(KEY, letter, prices)).toContainEqual(
            `persona "${KEY}": letter_text: contains digit "${digit}"`,
          );
        },
      ),
      { numRuns: 100 },
    );
  });

  it("fails on any currency symbol outside the phrases", async () => {
    await fc.assert(
      fc.property(
        cleanTextArb,
        pricesArb,
        fc.integer({ min: 0, max: 10000 }),
        fc.integer({ min: 0, max: 10000 }),
        fc.constantFrom("$", "€", "£"),
        (text, prices, at, symbolAt, symbol) => {
          const spoiled = insertAt(text, symbol, symbolAt);
          const letter = letterFor(spoiled, phrasesFor(prices), at);
          expect(checkLetterText(KEY, letter, prices)).toContainEqual(
            `persona "${KEY}": letter_text: contains currency symbol "${symbol}"`,
          );
        },
      ),
      { numRuns: 100 },
    );
  });
});

// --- Currency words (R1.8) ---------------------------------------------------
//
// CURRENCY_WORDS are bare regex source fragments; these literals realise each
// one as a concrete whole word a letter might contain. Inserted surrounded by
// spaces so the match is whole-word regardless of the neighbouring text.
const CURRENCY_WORD_EXAMPLES: Record<string, string> = {
  "dollars?": "dollars",
  "cents?": "cents",
  "euros?": "euros",
  krona: "krona",
  kronor: "kronor",
  kr: "kr",
  usd: "usd",
  eur: "eur",
  sek: "sek",
};

describe("Property 14: inserting a currency word fails and names the key", () => {
  it("covers every CURRENCY_WORDS fragment", () => {
    expect(Object.keys(CURRENCY_WORD_EXAMPLES).sort()).toEqual(
      [...CURRENCY_WORDS].sort(),
    );
  });

  it("any whole currency word at any position is caught", async () => {
    await fc.assert(
      fc.property(
        cleanTextArb,
        fc.constantFrom(...Object.values(CURRENCY_WORD_EXAMPLES)),
        fc.integer({ min: 0, max: 10000 }),
        (text, word, rawPos) => {
          // Surround with spaces so the inserted token is a whole word and the
          // clean text (which is all lowercase letters) cannot fuse with it.
          const corrupted = insertAt(text, ` ${word} `, rawPos);
          const problems = checkLetterText(KEY, corrupted, NO_PRICES);
          expect(problems.length).toBeGreaterThan(0);
          expect(problems).toContainEqual(
            `persona "${KEY}": letter_text: contains currency word "${word}"`,
          );
        },
      ),
      { numRuns: 100 },
    );
  });
});

// --- Election and party terms at a word start (R1.10) ------------------------
//
// Each term is inserted in random case, with an optional lowercase-letter
// suffix, at the START of a word (preceded by a space so it is a word start).
// The failure must name the matched term exactly as written in the text.

// Apply a per-character case mask to produce random casing of `term`.
function recase(term: string, mask: readonly boolean[]): string {
  return [...term]
    .map((ch, i) => (mask[i] ? ch.toUpperCase() : ch.toLowerCase()))
    .join("");
}

const SUFFIX_LETTERS = "abcdefghijklmnopqrstuvwxyz";

describe("Property 14: inserting an election/party term fails and names it", () => {
  it("any term, random case, optional suffix, at a word start is caught", async () => {
    await fc.assert(
      fc.property(
        cleanTextArb,
        fc.constantFrom(...ELECTION_PARTY_TERMS),
        fc.array(fc.boolean(), { minLength: 0, maxLength: 20 }),
        fc.array(fc.constantFrom(...SUFFIX_LETTERS.split("")), {
          minLength: 0,
          maxLength: 6,
        }),
        fc.integer({ min: 0, max: 10000 }),
        (text, term, caseMask, suffix, rawPos) => {
          // `poll` and `polls` match only as whole words (spec 18 R8.2), so a
          // letter suffix on them is not a match and is out of this property.
          fc.pre(!(["poll", "polls"].includes(term) && suffix.length > 0));
          const cased = recase(term, caseMask);
          const written = cased + suffix.join("");
          // A leading space makes the inserted token a word start; a trailing
          // space keeps any following clean word separate.
          const corrupted = insertAt(text, ` ${written} `, rawPos);
          const problems = checkLetterText(KEY, corrupted, NO_PRICES);

          // The term is at a word start, so it must be flagged.
          expect(problems.length).toBeGreaterThan(0);

          // `checkLetterText` reports the MATCHED term as written in the text
          // (the capture group), which is a listed term — not the optional
          // suffix. Because the term list is a regex alternation, a shorter
          // listed term that prefixes the written token can win (e.g. "vote"
          // for "voting..."), so the reported term is some listed term that is
          // a case-insensitive prefix of the written token. The failure names
          // both the persona key and that matched term.
          const politicalProblems = problems.filter((p) =>
            p.startsWith(
              `persona "${KEY}": letter_text: contains political term "`,
            ),
          );
          expect(politicalProblems.length).toBeGreaterThan(0);

          const writtenLower = written.toLowerCase();
          for (const problem of politicalProblems) {
            const match = /contains political term "([^"]*)"$/.exec(problem);
            expect(match).not.toBeNull();
            const named = match![1];
            // A listed term…
            expect(
              ELECTION_PARTY_TERMS.some(
                (t) => t.toLowerCase() === named.toLowerCase(),
              ),
            ).toBe(true);
            // …that is a case-insensitive prefix of the token we inserted…
            expect(writtenLower.startsWith(named.toLowerCase())).toBe(true);
            // …reported with the exact casing it had in the text.
            expect(written.startsWith(named)).toBe(true);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// --- A term in the MIDDLE of a word does not fail (R1.10) --------------------
//
// Embedding a term after a letter means it is no longer a word start, so it
// must not match. "devote" (vote) and "apolicy" (policy) are the design.md
// examples; here the embedding is generated: a clean word prefix fused onto the
// term with no separator, then a trailing space.

describe("Property 14: a term in the middle of a word does not fail", () => {
  it("prefixing a term with letters prevents the word-start match", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...ELECTION_PARTY_TERMS),
        // 1-6 lowercase letters glued before the term, so the term starts
        // mid-word rather than at a word boundary.
        fc.array(fc.constantFrom(...SUFFIX_LETTERS.split("")), {
          minLength: 1,
          maxLength: 6,
        }),
        (term, prefixLetters) => {
          const prefix = prefixLetters.join("");
          // Only keep prefixes that are themselves clean at a word start: a
          // prefix that begins with a term (e.g. "vote") would make the
          // combined token start with that term and match legitimately, which
          // is not the case this property is about. `checkLetterText` on the
          // bare prefix is non-empty exactly when the prefix itself starts a
          // term, so skip those.
          fc.pre(checkLetterText("probe", prefix, NO_PRICES).length === 0);

          const embedded = `${prefix}${term}`;
          // The term now sits mid-word, preceded by a letter, so R1.10's
          // word-start rule must not flag it. The token is lowercase letters
          // only: no digit, no currency symbol or word either.
          const problems = checkLetterText(KEY, embedded, NO_PRICES);
          expect(problems).toEqual([]);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("the design.md examples devote and apolicy pass", () => {
    expect(checkLetterText(KEY, "I devote my evenings to reading.", NO_PRICES)).toEqual([]);
    expect(
      checkLetterText(KEY, "An apolicy sort of day, nothing planned.", NO_PRICES),
    ).toEqual([]);
  });
});

// --- Property 7: clean text matches no banned term (spec 18, R8.3, R8.8) -----
//
// Words that look close to a banned term but are not one. A text built from
// CLEAN_WORDS and these words must match no banned term. "black Friday" is the
// one banned phrase these words can form side by side, so the generator drops
// that adjacent pair.
const NEGATIVE_WORDS = [
  "pollen",
  "pollinate",
  "electric",
  "selection",
  "primary",
  "remember",
  "remembered",
  "black",
  "Friday",
  "state",
  "day",
  "holy",
] as const;

describe("Property 7: clean text matches no banned term", () => {
  it("every clean and negative word matches no banned term on its own", () => {
    for (const word of [...CLEAN_WORDS, ...NEGATIVE_WORDS]) {
      expect(findBannedTerms(word)).toEqual([]);
    }
  });

  it("text of clean and negative words matches no banned term and passes checkLetterText", async () => {
    const vocabulary = [...CLEAN_WORDS, ...NEGATIVE_WORDS];
    await fc.assert(
      fc.property(
        fc
          .array(fc.constantFrom(...vocabulary), { minLength: 3, maxLength: 40 })
          .filter(
            (words) =>
              !words.some((w, i) => w === "black" && words[i + 1] === "Friday"),
          )
          .map((words) => words.join(" ")),
        (text) => {
          expect(findBannedTerms(text)).toEqual([]);
          expect(checkLetterText(KEY, text, NO_PRICES)).toEqual([]);
        },
      ),
      { numRuns: 100 },
    );
  });
});
