// Whether Your letters was opened with a passkey in this visit, so writing can
// start with "I already have an Efterhand passkey" switched on.
//
// One boolean in this module's memory: never the token, a key or a name. It is
// not stored anywhere, so a reload forgets it (Requirement 7.5).
//
// On the server one module instance serves every visitor. There the flag can't
// be set and always reads false, so one person's visit never reaches another's.

let openedWithPasskey = false;

const inBrowser = (): boolean => typeof window !== "undefined";

/** True once Your letters was opened with a passkey. Always false on the server. */
export function lettersOpenedThisVisit(): boolean {
  return inBrowser() && openedWithPasskey;
}

/** Remember it until the page is reloaded. Does nothing on the server. */
export function markLettersOpened(): void {
  if (inBrowser()) openedWithPasskey = true;
}

/** For tests only. */
export function resetVisitForTests(): void {
  openedWithPasskey = false;
}
