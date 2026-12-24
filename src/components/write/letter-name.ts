// The name a letter is sealed with (spec 22, Requirement 4.1). Pure module.
// Call it at sealing, never while the writer types.

import { formatLongDate } from "@/components/ui/letter-date";

import { WRITE_COPY } from "./copy";

/**
 * The typed name, trimmed. A blank one becomes "Letter of {sealing day}", the
 * day `sealedAt` falls on in `timeZone`.
 */
export function letterNameToSeal(
  typed: string,
  sealedAt: Date,
  timeZone: string,
): string {
  return (
    typed.trim() ||
    WRITE_COPY.unnamed.replace("{day}", formatLongDate(sealedAt, timeZone))
  );
}
