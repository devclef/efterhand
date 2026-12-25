// Whether the Seal screen starts with "I already have an Efterhand passkey"
// switched on (spec 22, design.md "Seal", Requirement 7.5).
//
// Pass the function itself to `useState`, so it is read once and the writer can
// still switch back: `useState(startsWithExistingPasskey)`. On the server, and
// so in the first render of a loaded page, it is always false.

import { lettersOpenedThisVisit } from "@/components/letters/visit";

/** True when the writer opened Your letters with a passkey in this visit. */
export function startsWithExistingPasskey(): boolean {
  return lettersOpenedThisVisit();
}
