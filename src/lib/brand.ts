/**
 * The product name, defined once. Browser, server and scripts can all import
 * this module, so it imports nothing.
 */
export const BRAND = Object.freeze({
  /** The name as written in titles and running text. */
  name: "Efterhand",
  /** The lower-case wordmark used in logos and the URL-safe name. */
  wordmark: "efterhand",
  /** The base name for downloaded files, such as the .ics calendar file. */
  fileSlug: "efterhand",
  passkey: Object.freeze({
    /** The relying-party name shown by the authenticator. */
    rpName: "Efterhand",
    /**
     * The passkey user name for a real letter. `opensOn` is the opening date
     * already formatted for the calendar, for example "12 May 2027". Callers
     * format the date, so this module does not depend on a date library.
     */
    userName: (opensOn: string): string => `Efterhand letter · opens ${opensOn}`,
    /**
     * The user name of the one Efterhand passkey reused for all of a person's
     * letters. `madeOn` is the date the passkey was made, already formatted,
     * for example "12 May 2027".
     */
    lettersUserName: (madeOn: string): string => `Efterhand letters · made ${madeOn}`,
  }),
});
