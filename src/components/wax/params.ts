// The shape of a letter's wax seal, read from its envelope hash (spec 22,
// design.md "The wax seal", step 1).
//
// A port of `params` in .kiro/specs/22-one-of-a-kind/wax/reference.py. It must
// match that folder's params.json exactly, on every device and in every
// release, so it uses whole numbers only and reads nothing but the hash.

/** The six patterns, in the order the hash picks them. Never reorder or add. */
export const MOTIFS = [
  "petal",
  "rosette",
  "rings",
  "wheel",
  "wave",
  "swirl",
] as const;
export type Motif = (typeof MOTIFS)[number];

/** The six wax colours a writer can pick. A colour carries no meaning. */
export const WAX_COLOURS = [
  "red",
  "blue",
  "green",
  "ochre",
  "grey",
  "bone",
] as const;
export type WaxColour = (typeof WAX_COLOURS)[number];

/** Before the press, a plain recess, and the letter's own pattern. */
export const WAX_STATES = ["blank", "pressed", "sealed"] as const;
export type WaxState = (typeof WAX_STATES)[number];

/** One wave in the outer edge: its frequency, amplitude byte and phase byte. */
export type OutlineWave = readonly [k: number, amp: number, phase: number];

export interface WaxParams {
  readonly motif: Motif;
  readonly count: number;
  /** Rotation, in 256ths of a full circle. */
  readonly turn: number;
  /** 0 to 7: petal width, wave height or swirl bend. */
  readonly spread: number;
  readonly mirror: 0 | 1;
  /** 0 none, 1 dot, 2 small ring. */
  readonly centre: 0 | 1 | 2;
  /** 32 beads around the pattern: 1 large, 0 small. */
  readonly beads: readonly (0 | 1)[];
  /** Six waves, frequencies 2 to 7. */
  readonly outline: readonly OutlineWave[];
  /** Unsigned 32-bit seed for the surface grain. */
  readonly grain: number;
}

/**
 * Smallest count and number of choices for each motif. Counts stay clear of
 * shapes that read as symbols (neutrality.md): no 8-spoke wheel, no swirl or
 * petal with fewer than 5 arms, no straight-line star.
 */
const COUNTS: Record<Motif, readonly [min: number, choices: number]> = {
  petal: [5, 6],
  rosette: [5, 4],
  rings: [3, 3],
  wheel: [9, 9],
  wave: [4, 4],
  swirl: [7, 9],
};

const BEAD_COUNT = 32;
const OUTLINE_FREQUENCIES = [2, 3, 4, 5, 6, 7] as const;

/** True only for exactly 64 lowercase hex characters. */
export function isEnvelopeHash(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

/**
 * The shape of the seal for an envelope hash.
 *
 * Returns `null` for anything `isEnvelopeHash` rejects. It never throws and
 * never makes up a pattern: the caller shows the pressed state instead.
 */
export function params(hash: string | null | undefined): WaxParams | null {
  if (!isEnvelopeHash(hash)) return null;

  const byte = (i: number) => parseInt(hash.slice(2 * i, 2 * i + 2), 16);

  const motif = MOTIFS[byte(0) % MOTIFS.length];
  const [min, choices] = COUNTS[motif];

  return {
    motif,
    count: min + (byte(1) % choices),
    turn: byte(2),
    spread: byte(3) % 8,
    mirror: (byte(4) % 2) as 0 | 1,
    centre: (byte(5) % 3) as 0 | 1 | 2,
    // Bytes 6 to 9, lowest bit first.
    beads: Array.from(
      { length: BEAD_COUNT },
      (_, i) => ((byte(6 + (i >> 3)) >> (i % 8)) & 1) as 0 | 1,
    ),
    // Bytes 10 to 21, an amplitude and a phase for each wave.
    outline: OUTLINE_FREQUENCIES.map(
      (k, i) => [k, byte(10 + 2 * i), byte(11 + 2 * i)] as const,
    ),
    // Bytes 22 to 25, big-endian. `>>> 0` keeps the top bit from making the
    // number negative.
    grain:
      ((byte(22) << 24) | (byte(23) << 16) | (byte(24) << 8) | byte(25)) >>> 0,
  };
}
