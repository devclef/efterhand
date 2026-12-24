// The words of the opening screens (spec 22, design.md "Screens"). The words
// quoted there are final. Pure module: no React.

import { BRAND } from "@/lib/brand";

export const OPEN_COPY = {
  /** The header shows the name with its capital (design.md "Controls"). */
  wordmark: BRAND.name,

  // Still sealed (design.md "Screens > Still sealed").
  stillSealed: "Still sealed",
  /** {date} is the opening date in the reader's own zone. */
  opensOn: "Opens {date}",
  /** {remaining} is the time left in its two largest units, never seconds. */
  timeLeft: "In {remaining}",
  /** The time left in the last minute, which is never written in seconds. */
  underAMinute: "less than a minute",
  addToCalendar: "Add the date to my calendar",
  /** Shown in place of the time left once the opening time is reached. */
  askAgain: "Try again",
  /** The wax is decoration here: the heading says the letter is sealed. */
  waxAlt: "",
} as const;
