// The one UTC-seconds formatter for the figures layer: download stamps, run
// start times and the figures API's timestamps all use it. It has no imports,
// so server and browser code may both use it.

/**
 * Format a `Date` as `YYYY-MM-DDTHH:MM:SSZ` in UTC, with no milliseconds.
 *
 * It reads the instant only (via `toISOString`), so the machine's local
 * timezone never leaks into the value. Throws a RangeError for an invalid date.
 */
export function formatUtcSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}
