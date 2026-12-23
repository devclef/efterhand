// Display formatting for the Seal_Page and sealed view. Display only: nothing
// here decides whether a letter is open. Pure module: no I/O.
//
// Letter DATES are written one way, by the one letter-date module
// (`@/components/ui/letter-date`), so this file never formats a date itself
// (spec 08 R15.1, R15.5). What stays here is the TIME-of-day half of a live
// seal/open line: `formatLocalTime` is the only `Intl.DateTimeFormat` the R15.5
// source scan allows under `live/`, and it formats a time and its zone name
// only, never a date.

import {
  browserTimeZone,
  formatLetterDate,
  letterZoneFor,
} from "@/components/ui/letter-date";

import { REMAINING_LAST_MINUTE_UPDATE_MS, REMAINING_UPDATE_MS } from "./constants";
import { LIVE_COPY } from "./copy";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// Time of day and short zone name in the reader's local zone, e.g. "12:00 CET".
// Left zone-unset so it follows the runtime's own zone, which is the browser's
// on the client. Its resolved zone is reused for the date half, so the date and
// time of a live seal line always read in the same zone.
const LOCAL_TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZoneName: "short",
});

/**
 * Formats the time of day of a UTC ISO instant in the reader's local zone, for
 * example "12:00 CET". Times only: it never writes a date (letter dates go
 * through the letter-date module). Returns "" when the input is not a date.
 */
export function formatLocalTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return LOCAL_TIME.format(new Date(ms));
}

/**
 * Formats a UTC ISO instant as a live letter's local date and time, for example
 * "30 October 2026, 12:00 CET". The date half comes from the one letter-date
 * module in the browser's own zone (a Live_Letter opens on the same device it
 * was sealed on); the time half comes from `formatLocalTime`. Returns "" when
 * the input is not a date.
 */
export function formatLocalDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  // The browser's own zone, so the date and the local time agree.
  const zone = letterZoneFor("live", iso, browserTimeZone());
  return `${formatLetterDate(iso, zone)}, ${formatLocalTime(iso)}`;
}

type RemainingUnit = "month" | "day" | "hour" | "minute" | "second";

/** One unit in words, for example "1 day" or "4 days". Returns "" for zero. */
function unitText(count: number, unit: RemainingUnit): string {
  if (count === 0) return "";
  const words = LIVE_COPY.remainingUnits;
  return `${count} ${count === 1 ? words[unit] : words[`${unit}s`]}`;
}

/** Joins two units, leaving out an empty one. */
function pairText(first: string, second: string): string {
  if (first === "" || second === "") return first || second;
  return LIVE_COPY.remainingPair.replace("{first}", first).replace("{second}", second);
}

/**
 * The instant `months` calendar months and then `days` calendar days after
 * `startMs`, at the same local time of day. The day is clamped to the end of a
 * shorter month before the days are added: 31 January plus 1 month is the last
 * day of February.
 */
function addCalendar(startMs: number, months: number, days: number): number {
  // Zero is returned as is: setting local fields again could move an instant
  // inside the hour that repeats when daylight saving ends.
  if (months === 0 && days === 0) return startMs;
  const date = new Date(startMs);
  const month = date.getMonth() + months;
  const lastDay = new Date(date.getFullYear(), month + 1, 0).getDate();
  return date.setMonth(month, Math.min(date.getDate(), lastDay) + days);
}

/**
 * The time left until a letter opens, in its two largest units, for example
 * "3 months and 4 days", "1 day and 12 hours" or "59 minutes". Zero units are
 * left out, and seconds appear only when under a minute is left.
 *
 * The time left is rounded up to a whole second before the units are chosen, so
 * the text never reads zero before the opening time. Months and days are
 * calendar ones in the local zone, so a daylight-saving change does not shorten
 * them. Returns "" at or after the opening time, and for input that is not a
 * time. Display only.
 */
export function formatRemaining(nowMs: number, opensAtMs: number): string {
  const seconds = Math.ceil((opensAtMs - nowMs) / SECOND_MS);
  const startMs = opensAtMs - seconds * SECOND_MS;
  const start = new Date(startMs);
  const end = new Date(opensAtMs);
  // An infinite or out-of-range time makes an invalid Date.
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";
  if (seconds <= 0) return "";

  // Each count starts from an estimate that is never too low.
  let months =
    (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
  while (months > 0 && addCalendar(startMs, months, 0) > opensAtMs) months -= 1;
  let days = Math.round((opensAtMs - addCalendar(startMs, months, 0)) / DAY_MS);
  while (days > 0 && addCalendar(startMs, months, days) > opensAtMs) days -= 1;
  if (months > 0) return pairText(unitText(months, "month"), unitText(days, "day"));

  const restMs = opensAtMs - addCalendar(startMs, 0, days);
  const hours = Math.floor(restMs / HOUR_MS);
  if (days > 0) return pairText(unitText(days, "day"), unitText(hours, "hour"));

  const minutes = Math.floor((restMs % HOUR_MS) / MINUTE_MS);
  if (hours > 0) return pairText(unitText(hours, "hour"), unitText(minutes, "minute"));
  return unitText(minutes, "minute") || unitText(seconds, "second");
}

/**
 * How long to wait before writing the time left again, in milliseconds: a
 * minute, or less so that an update lands when the last minute starts. In the
 * last minute it is a second, or less so that an update lands at the opening
 * time. Never zero, so a caller that keeps going after the opening time does
 * not spin.
 */
export function nextRemainingUpdateMs(remainingMs: number): number {
  if (remainingMs > MINUTE_MS) {
    return Math.min(REMAINING_UPDATE_MS, remainingMs - MINUTE_MS);
  }
  return remainingMs > 0
    ? Math.min(REMAINING_LAST_MINUTE_UPDATE_MS, remainingMs)
    : REMAINING_LAST_MINUTE_UPDATE_MS;
}
