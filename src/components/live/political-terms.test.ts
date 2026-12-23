// The election, party and public-event terms that no question or occasion text
// may use (neutrality.md), and the matcher the copy tests in this folder share.
// It is a test file, so none of it can reach the app.

import { describe, expect, it } from "vitest";

/**
 * Most terms match at the start of a word, so "voting" and "inaugurated" match
 * and "devote" does not. "poll" and "polls" match as whole words only. The words
 * of a phrase may be split by any whitespace.
 */
const POLITICAL_TERM =
  /(?:^|[^A-Za-z0-9_])(election|vote|voting|ballot|campaign|candidate|party|parties|democrat|republican|president|congress|senate|government|policy|policies|politic|governor|mayor|senator|minister|parliament|riksdag|electoral|inaugurat|polls?(?![A-Za-z0-9_])|referendum|midterm|primaries|caucus|swing\s+state|thanksgiving|veteran(?:s['’]?|['’]s)\s+day|armistice|remembrance|black\s+friday|holiday|christmas|new\s+year)/i;

/** The first term found in `text`, as written, or null when there is none. */
export function firstPoliticalTerm(text: string): string | null {
  return POLITICAL_TERM.exec(text)?.[1] ?? null;
}

describe("firstPoliticalTerm", () => {
  it.each([
    ["Who won the Election?", "Election"],
    ["after voting", "voting"],
    ["she was inaugurated", "inaugurat"],
    ["the polls say", "polls"],
    ["a swing\nstate", "swing\nstate"],
    ["on Veterans’ Day", "Veterans’ Day"],
    ["a new year", "new year"],
    ["our government", "government"],
  ])("finds the term in %j", (text, term) => {
    expect(firstPoliticalTerm(text)).toBe(term);
  });

  it.each(["I devote my time", "pollen in spring", "a plain week at work", ""])(
    "finds nothing in %j",
    (text) => {
      expect(firstPoliticalTerm(text)).toBeNull();
    },
  );
});
