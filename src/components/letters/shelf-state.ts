// What Your letters shows, and what each answer from the passkey or the server
// changes (spec 22, design.md "Your letters"). Pure module: no React.

import { formatCount } from "@/components/ui/letter-date";

import { LETTERS_COPY } from "./copy";
import type { LoadShelfResult, YourLetter } from "./load-shelf";

const COPY = LETTERS_COPY.list;

/** Why the last press ended with the list still locked. */
export type LockedNote = "cancelled" | "unsupported" | "no_prf";

export type ShelfState =
  | { kind: "locked"; note: LockedNote | null }
  | { kind: "open"; now: string; letters: YourLetter[] }
  | { kind: "empty" }
  | { kind: "failed" };

/** Every visit and every reload starts here. */
export const LOCKED: ShelfState = { kind: "locked", note: null };

/** The screen after a press. A closed prompt leaves the list locked. */
export function afterResult(result: LoadShelfResult): ShelfState {
  switch (result.kind) {
    case "cancelled":
    case "unsupported":
    case "no_prf":
      return { kind: "locked", note: result.kind };
    default:
      return result;
  }
}

/** The lines under the locked screen's text for each note. */
export const NOTES: Record<LockedNote, { heading: string; text: string }> = {
  cancelled: { heading: COPY.cancelledHeading, text: COPY.cancelledText },
  unsupported: { heading: COPY.unsupportedHeading, text: COPY.unsupportedText },
  no_prf: { heading: COPY.noPrfHeading, text: COPY.noPrfText },
};

/**
 * What the live region says. The new heading takes focus and is read out by
 * itself, so this leaves it out. A note has no focus, so it is said in full.
 */
export function statusText(state: ShelfState, busy: boolean): string {
  if (busy) return COPY.loading;
  switch (state.kind) {
    case "locked": {
      if (state.note === null) return "";
      const { heading, text } = NOTES[state.note];
      return `${heading}. ${text}`;
    }
    case "open":
      return state.letters.length === 1
        ? COPY.foundOne
        : COPY.found.replace("{count}", formatCount(state.letters.length));
    case "empty":
      return `${COPY.emptyText} ${COPY.emptyBackupOnly}`;
    case "failed":
      return COPY.failedText;
  }
}
