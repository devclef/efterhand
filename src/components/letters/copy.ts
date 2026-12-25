// The words of Your letters and Open a letter (spec 22, design.md). The words
// quoted there are final. Pure module: no React.

import { BRAND } from "@/lib/brand";

export const LETTERS_COPY = {
  /** The header shows the name with its capital (design.md "Controls"). */
  wordmark: BRAND.name,
  /** The accessible name of the header links. */
  navLabel: "Pages",
  yourLetters: "Your letters",

  pageMeta: {
    title: "Open a letter",
    description: "Open a sealed letter from the link on its letter card.",
  },

  openHeading: "Open a letter",
  openIntro:
    "Scan the code on the letter card with your camera, or paste the letter link here.",
  openLabel: "Letter link",
  openButton: "Open the letter",
  /** Also said for a link to another site: design.md gives no other words. */
  notALink: "That is not a letter link. Copy all of it and try again.",

  noCard: "No card? Your passkey can list every letter you sealed with it.",
  showLetters: "Show my letters",

  /** Your letters, `/letters` (design.md "Your letters"). */
  list: {
    pageMeta: {
      title: "Your letters",
      description: "See the letters you sealed with your passkey.",
    },
    /** The link in the header. */
    writeLink: "Write",
    write: "Write a letter",
    openOther: "Open a letter",
    tryAgain: "Try again",

    /** Before the passkey. The button is `showLetters` above. */
    lockedText: "Only your passkey can show which letters are yours.",
    openOne: "Open one letter instead",
    /** While the prompt or the request is under way. */
    loading: "Finding your letters.",

    /** Said to a screen reader when the list opens. */
    foundOne: "1 letter found.",
    found: "{count} letters found.",

    /** The server has no passkey address, so no passkey can be asked for. */
    unavailable:
      "Your letters cannot be listed at the moment. A letter still opens from its card or link.",

    /** The letter that most recently became ready. */
    openFeatured: "Remember, then open",
    /** A ready letter in the grid. */
    ready: "Ready to open",
    /** `{ago}` is one of the phrases in `ago`. */
    sealedAgo: "Sealed {ago}",
    /** For a name that could not be decrypted. */
    unnamed: "Letter of {date}",

    emptyHeading: "No letters here yet",
    emptyText:
      "This passkey has no letters. An older letter opens from its card or link.",
    /** Requirement 7.6: these letters are on no shelf either. */
    emptyBackupOnly: "So does a letter sealed with only a backup key.",

    failedHeading: "Your letters could not be reached",
    failedText: "Check your connection and try again.",

    /** Also the browser's answer when it finds no passkey, so it blames nobody. */
    cancelledHeading: "Your letters were not shown",
    cancelledText: "The prompt was closed, or it timed out. Nothing has changed.",

    unsupportedHeading: "This browser cannot show your letters",
    unsupportedText:
      "It cannot use a passkey. Try another browser or device, or open one letter from its card or link.",

    noPrfHeading: "This passkey cannot show your letters",
    noPrfText:
      "It cannot find letters on this device. Try another passkey or device, or open one letter from its card or link.",
  },

  /** How long ago a letter was sealed. `{count}` is always 2 or more. */
  ago: {
    today: "today",
    yesterday: "yesterday",
    days: "{count} days ago",
    /** A year, months, or both, then "ago". */
    span: "{span} ago",
    /** The same, when the calendar day matches too. */
    spanToday: "{span} ago today",
    both: "{years} and {months}",
    year: "a year",
    years: "{count} years",
    month: "a month",
    months: "{count} months",
  },
} as const;
