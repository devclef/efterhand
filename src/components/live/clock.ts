// Browser-side time for the Seal_Page (spec 06-lock-and-unlock, design.md
// "Server clock and time rules"). The server clock decides; these values only
// set the sealedAt the header carries and decide when the letter link shows.
// Pure module: no I/O.

export interface SealTimes {
  offsetMs: number;
  sealedAt: string;
}

/**
 * Corrects the browser clock with the offset between the server's time from
 * the prepare response and the browser's clock at arrival (R15.5).
 *
 * offsetMs = serverNow - arrivedMs
 * sealedAt = nowMs + offsetMs
 *
 * sealedAt is a millisecond-precision UTC ISO string.
 */
export function computeSealTimes(args: {
  serverNow: string;
  arrivedMs: number;
  nowMs: number;
}): SealTimes {
  const offsetMs = Date.parse(args.serverNow) - args.arrivedMs;
  const sealedAt = new Date(args.nowMs + offsetMs).toISOString();
  return { offsetMs, sealedAt };
}

/**
 * Whether the opening time has passed (R16.3 to R16.5): the browser clock,
 * corrected by offsetMs, has reached opensAtMs. Any non-finite input (a bad
 * opensAt, or a clock or offset that is NaN or infinite) gives false, so the
 * letter link stays hidden. The server still decides whether the letter opens;
 * this only decides the link.
 */
export function goToLetterReady(opensAtMs: number, nowMs: number, offsetMs: number): boolean {
  if (!Number.isFinite(opensAtMs) || !Number.isFinite(nowMs) || !Number.isFinite(offsetMs)) {
    return false;
  }
  return nowMs + offsetMs >= opensAtMs;
}
