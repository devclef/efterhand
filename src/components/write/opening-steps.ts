// The opening dates that minus and plus go through, and the plain words for a
// date (spec 22, design.md "Seal"). The three-month rule is not here: the first
// date comes from `earliestOpeningDate`, and a typed date goes through
// `checkRealOpening`. Pure module. A day is `YYYY-MM-DD` in the sealing zone.

import { checkRealOpening, type RealOpeningCheck } from "@/components/live/real-opening";
import { formatCalendarDate, localDayKey } from "@/components/ui/letter-date";
import { addCalendarMonthsUtc, earliestOpeningDate } from "@/lib/seal-format";

import { WRITE_COPY } from "./copy";

/** The steps after the first allowed date, in months. */
const LATER_STEPS = [6, 12, 24, 36, 60, 120] as const;
const DEFAULT_MONTHS = 12;
const DAY_MS = 86_400_000;

const dayMs = (day: string) => Date.parse(`${day}T00:00:00.000Z`);

/**
 * The same day `months` later, or the last day of a shorter month. It counts on
 * calendar days, so a clock change can't move it.
 */
const monthsAfter = (day: string, months: number) =>
  new Date(addCalendarMonthsUtc(dayMs(day), months)).toISOString().slice(0, 10);

/** The dates of the steps, soonest first. The first is the first allowed date. */
export function openingSteps(nowMs: number, timeZone: string): string[] {
  const today = localDayKey(nowMs, timeZone);
  return [earliestOpeningDate(nowMs, timeZone), ...LATER_STEPS.map((months) => monthsAfter(today, months))];
}

/** One year from today. */
export const defaultOpening = (nowMs: number, timeZone: string): string =>
  monthsAfter(localDayKey(nowMs, timeZone), DEFAULT_MONTHS);

/** The next step after `opensOn`, which may be a typed date, or null at the end. */
export const laterStep = (steps: readonly string[], opensOn: string): string | null =>
  steps.find((step) => step > opensOn) ?? null;

/** The last step before `opensOn`, or null at the first. */
export const soonerStep = (steps: readonly string[], opensOn: string): string | null =>
  steps.findLast((step) => step < opensOn) ?? null;

/** The whole number of months from `today` that ends nearest to `day`. */
function nearestMonths(today: string, day: string): number {
  const from = new Date(dayMs(today));
  const to = new Date(dayMs(day));
  const about = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  const daysOff = (months: number) => Math.abs(dayMs(monthsAfter(today, months)) - dayMs(day)) / DAY_MS;
  return [about - 1, about, about + 1].reduce((best, months) => (daysOff(months) < daysOff(best) ? months : best));
}

/**
 * How long until `opensOn`, in the nearest plain words: "14 months", "2 years".
 * Past the last step it counts in years only.
 */
export function openingLength(opensOn: string, nowMs: number, timeZone: string): string {
  const months = nearestMonths(localDayKey(nowMs, timeZone), opensOn);
  const years = Math.round(months / 12);
  if (months % 12 !== 0 && months < 120) return WRITE_COPY.lengthMonths.replace("{n}", String(months));
  return years === 1 ? WRITE_COPY.lengthYear : WRITE_COPY.lengthYears.replace("{n}", String(years));
}

/** Why a typed date can't be used, or null when it can. */
export function typedDateProblem(
  typed: string,
  nowMs: number,
  timeZone: string,
): Extract<RealOpeningCheck, { ok: false }>["kind"] | null {
  const check = checkRealOpening({ opensOn: typed, timeZone }, nowMs);
  return check.ok ? null : check.kind;
}

/** The same in words, or "" when the date can be used. */
export function openingProblem(day: string, nowMs: number, timeZone: string): string {
  const problem = typedDateProblem(day, nowMs, timeZone);
  if (problem === null) return "";
  return problem === "too_early"
    ? WRITE_COPY.openingTooSoon.replace("{date}", formatCalendarDate(earliestOpeningDate(nowMs, timeZone)))
    : WRITE_COPY.openingInvalid;
}
