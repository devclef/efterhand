// Your letters: which letter is large at the top, and the order of the rest
// (spec 22, design.md "Your letters", Requirement 7.4).
//
// A letter is ready when `opensAt <= now`. `now` is the server's time from the
// shelf response. The device clock is never read here, so a wrong one changes
// nothing. This only orders the page: the secret route decides what opens.
//
// Pure module: no React, no clock, no I/O.

/** The fields the order depends on. */
export interface ArrangeableLetter {
  letterId: string;
  /** ISO 8601 instants, as the shelf route returns them. */
  sealedAt: string;
  opensAt: string;
}

export interface GridLetter<T> {
  letter: T;
  /** True for a letter that can be opened now ("Ready to open"). */
  ready: boolean;
}

export interface ArrangedLetters<T> {
  /** The ready letter with the latest opening time, or null when none is ready. */
  featured: T | null;
  /** The other ready letters, latest first, then the sealed ones, soonest first. */
  grid: GridLetter<T>[];
}

/**
 * Settles equal opening times: the letter sealed last comes first, then by ID.
 * The order is the same whatever order the server returned.
 */
function tieBreak(a: ArrangeableLetter, b: ArrangeableLetter): number {
  const bySealing = Date.parse(b.sealedAt) - Date.parse(a.sealedAt);
  if (bySealing !== 0) return bySealing;
  if (a.letterId === b.letterId) return 0;
  return a.letterId < b.letterId ? -1 : 1;
}

/** Arrange the letters as they are at the server's `now`. The input is not changed. */
export function arrangeLetters<T extends ArrangeableLetter>(
  now: string,
  letters: readonly T[],
): ArrangedLetters<T> {
  const nowMs = Date.parse(now);
  const opens = (letter: T): number => Date.parse(letter.opensAt);
  const isReady = (letter: T): boolean => opens(letter) <= nowMs;

  const ready = letters
    .filter(isReady)
    .sort((a, b) => opens(b) - opens(a) || tieBreak(a, b));
  const sealed = letters
    .filter((letter) => !isReady(letter))
    .sort((a, b) => opens(a) - opens(b) || tieBreak(a, b));

  return {
    featured: ready[0] ?? null,
    grid: [
      ...ready.slice(1).map((letter) => ({ letter, ready: true })),
      ...sealed.map((letter) => ({ letter, ready: false })),
    ],
  };
}
