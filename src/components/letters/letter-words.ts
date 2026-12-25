// The words Your letters works out from a letter's dates: "Sealed a year ago
// today" and "Letter of 24 December 2026" (spec 22, design.md "Your letters").
//
// Both count calendar days in the letter's own zone (`letterZoneFor`), so
// "today" holds from the midnight a letter opens. "Now" is always the server's
// time, passed in. The device's zone is passed in too.
//
// Pure module: no React, no clock, no I/O.

import {
  calendarDayIn,
  formatLetterDate,
  formatShortDateIn,
  letterZoneFor,
  type LetterZone,
} from "@/components/ui/letter-date";

import { LETTERS_COPY } from "./copy";

const AGO = LETTERS_COPY.ago;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

interface CalendarDay {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
}

/** The calendar day of an instant in `zone`, or null when it is not a date. */
function dayIn(instant: string, zone: LetterZone): CalendarDay | null {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) return null;
  const key =
    zone.kind === "iana"
      ? calendarDayIn(new Date(ms), zone.timeZone)
      : calendarDayIn(
          new Date(zone.kind === "fixed" ? ms + zone.offsetMinutes * MINUTE_MS : ms),
          "UTC",
        );
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}

/** Whole days from one calendar day to another. */
function daysBetween(from: CalendarDay, to: CalendarDay): number {
  const utc = (d: CalendarDay) => Date.UTC(d.year, d.month - 1, d.day);
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}

const counted = (count: number, one: string, many: string): string =>
  count === 1 ? one : many.replace("{count}", String(count));

/** "a year", "3 months" or "a year and 3 months", for one month or more. */
function spanText(totalMonths: number): string {
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const yearText = counted(years, AGO.year, AGO.years);
  const monthText = counted(months, AGO.month, AGO.months);
  if (years === 0) return monthText;
  if (months === 0) return yearText;
  return AGO.both.replace("{years}", yearText).replace("{months}", monthText);
}

function agoText(sealed: CalendarDay, now: CalendarDay): string {
  const days = daysBetween(sealed, now);
  // A sealing day after the server's own can only be a clock difference.
  if (days <= 0) return AGO.today;
  if (days === 1) return AGO.yesterday;

  // Whole calendar months. The month is not counted until its day comes round,
  // so nothing is rounded up.
  const months =
    (now.year - sealed.year) * 12 +
    (now.month - sealed.month) -
    (now.day < sealed.day ? 1 : 0);
  if (months === 0) return AGO.days.replace("{count}", String(days));

  const phrase = now.day === sealed.day ? AGO.spanToday : AGO.span;
  return phrase.replace("{span}", spanText(months));
}

/** The dates of a letter, as the shelf route returns them. */
export interface LetterDates {
  sealedAt: string;
  opensAt: string;
}

/**
 * "Sealed a year ago today", from the sealing time and the server's `now`.
 * Returns "" when either is not a date.
 */
export function sealedAgoText(
  letter: LetterDates,
  now: string,
  browserTimeZone: string,
): string {
  const zone = letterZoneFor("real", letter.opensAt, browserTimeZone);
  const sealedDay = dayIn(letter.sealedAt, zone);
  const nowDay = dayIn(now, zone);
  if (sealedDay === null || nowDay === null) return "";
  return LETTERS_COPY.list.sealedAgo.replace("{ago}", agoText(sealedDay, nowDay));
}

/** "Letter of 24 December 2026", for a letter whose name could not be decrypted. */
export function unnamedLetterText(letter: LetterDates, browserTimeZone: string): string {
  const zone = letterZoneFor("real", letter.opensAt, browserTimeZone);
  return LETTERS_COPY.list.unnamed.replace(
    "{date}",
    formatLetterDate(letter.sealedAt, zone),
  );
}

/** The opening day, "8 Jan 2028", or "" when it is not a date. */
export function opensOnText(letter: LetterDates, browserTimeZone: string): string {
  const zone = letterZoneFor("real", letter.opensAt, browserTimeZone);
  const ms = Date.parse(letter.opensAt);
  if (zone.kind === "iana") return formatShortDateIn(new Date(ms), zone.timeZone);
  const offset = zone.kind === "fixed" ? zone.offsetMinutes * MINUTE_MS : 0;
  return formatShortDateIn(new Date(ms + offset), "UTC");
}
