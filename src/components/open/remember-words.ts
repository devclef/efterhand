// The words Remember works out from the sealing day (spec 22, design.md
// "Screens > Remember"): "a year ago" in "What did you answer, a year ago?".
//
// Whole calendar days and months in the reader's zone. A month is not counted
// until its day comes round, so nothing is rounded up. The clock is the
// browser's and is display only: it never decides whether a letter opens.
//
// Pure module: no React, no clock, no I/O.

import { calendarDayIn } from "@/components/ui/letter-date";

import { OPEN_COPY } from "./copy";

const AGO = OPEN_COPY.ago;
const DAY_MS = 24 * 60 * 60 * 1000;

type Day = { year: number; month: number; day: number };

function dayOf(ms: number, timeZone: string): Day {
  const [year, month, day] = calendarDayIn(new Date(ms), timeZone).split("-").map(Number);
  return { year, month, day };
}

const counted = (count: number, one: string, many: string): string =>
  count === 1 ? one : many.replace("{count}", String(count));

/**
 * "a year ago", "3 months ago", "a year and 3 months ago" or "12 days ago".
 * Returns "" when either instant is not a date, or under two days apart.
 */
export function agoText(sealedAtIso: string, nowMs: number, timeZone: string): string {
  const sealedMs = Date.parse(sealedAtIso);
  if (Number.isNaN(sealedMs) || !Number.isFinite(nowMs)) return "";
  let sealed: Day;
  let now: Day;
  try {
    sealed = dayOf(sealedMs, timeZone);
    now = dayOf(nowMs, timeZone);
  } catch {
    return "";
  }
  const days = Math.round(
    (Date.UTC(now.year, now.month - 1, now.day) -
      Date.UTC(sealed.year, sealed.month - 1, sealed.day)) /
      DAY_MS,
  );
  if (days < 2) return "";
  const months =
    (now.year - sealed.year) * 12 + (now.month - sealed.month) - (now.day < sealed.day ? 1 : 0);
  if (months <= 0) return AGO.days.replace("{count}", String(days));
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearText = counted(years, AGO.year, AGO.years);
  const monthText = counted(rest, AGO.month, AGO.months);
  const span =
    years === 0
      ? monthText
      : rest === 0
        ? yearText
        : AGO.both.replace("{years}", yearText).replace("{months}", monthText);
  return AGO.span.replace("{span}", span);
}

/** The line under an author question. */
export function whatDidYouAnswer(ago: string): string {
  return ago === ""
    ? OPEN_COPY.whatDidYouAnswerThen
    : OPEN_COPY.whatDidYouAnswer.replace("{how long ago}", ago);
}
