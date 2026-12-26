// The words of the opening screens (spec 22, design.md "Screens"). The words
// quoted there are final. Pure module: no React.

import { BRAND } from "@/lib/brand";

export const OPEN_COPY = {
  /** The header shows the name with its capital (design.md "Controls"). */
  wordmark: BRAND.name,
  /** The accessible name of the header links. */
  navLabel: "Pages",
  yourLetters: "Your letters",
  openALetter: "Open a letter",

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

  // Unlock (design.md "Screens > Unlock").
  readyToOpen: "Ready to open",
  /** {date} is the sealing date in the reader's own zone. */
  sealedLead: "Sealed {date}. Unlocking shows your questions first, not the letter.",
  /** The same line for a letter whose sealing date is not known here. */
  unlockLead: "Unlocking shows your questions first, not the letter.",
  unlockPasskey: "Unlock with your passkey",
  useBackupKey: "Use the backup key",
  backupLabel: "Backup key",
  keyLooksWrong: "That key does not look right.",
  /** Follows `keyLooksWrong`, so a mistyped key says what to do. */
  checkAndTryAgain: "Check it and try again.",
  unlockWithKey: "Unlock with this key",
  checking: "Checking the seal.",

  // Remember (design.md "Screens > Remember").
  stillUnbroken: "Still unbroken. Say what you remember first.",
  /** {how long ago} is `ago` below, for example "a year ago". */
  whatDidYouAnswer: "What did you answer, {how long ago}?",
  /** The same line when the sealing day is not known here. */
  whatDidYouAnswerThen: "What did you answer then?",
  /** The count on the top line, shown only with several questions. */
  questionCount: "{n} of {total}",
  next: "Next",
  back: "Back",
  breakTheSeal: "Break the seal",
  dontRemember: "I don't remember",
  noAnswer: "No answer",
  recording: "Recording your answers.",
  recordFailed: "Your answers could not be recorded. Nothing has been revealed yet.",
  tryAgain: "Try again",
  /** The region and sealing month of a number question: "U.S. city average, Dec 2026". */
  regionPeriod: "{region}, {period}",
  /** Shown when an author question is moved on from with nothing written. */
  writeOrDontRemember: "Write what you remember, or choose I don't remember.",
  /** Shown when an answer is longer than the record holds. */
  answerTooLong: "Keep the answer to 1,000 characters or fewer.",
  /** Shown when a number question is moved on from with no number in it. */
  numberOrNoAnswer: "Write a number, or choose No answer.",
  /** Shown when the number field cannot be read as one number. */
  numberUnreadable: "This number could not be read. Write it with digits, and a point for any decimals.",
  /** The two readings of a number such as 1,585. */
  readingLegend: "This could be read two ways. Which did you mean?",
  readingDecimal: "{head} point {tail}",
  readingGrouping: "{head} thousand {rest}",
  /** How long ago the letter was sealed, for the line under the question. */
  ago: {
    days: "{count} days ago",
    span: "{span} ago",
    both: "{years} and {months}",
    year: "a year",
    years: "{count} years",
    month: "a month",
    months: "{count} months",
  },

  // Reveal (design.md "Screens > Reveal").
  youRemembered: "You remembered",
  youWrote: "You wrote",
  /** {date} is the sealing date. Shown only after the hash check has passed. */
  letterUnchanged: "The letter, {date}. Unchanged since it was sealed.",
  /** The same line before the hash check has passed: no "Unchanged". */
  letterSealedOn: "The letter, {date}.",
  /** The page title and `h1` of a letter that has no name. */
  yourLetter: "Your letter",
  saveCopy: "Save a copy",
  writeAnother: "Write another",
  yourNumbers: "Your numbers, then and now",
  /** The column headings of the numbers table, after `youRemembered`. */
  figuresThen: "Then",
  figuresNow: "Now",
  /** The heading of the name column, read by screen readers only. */
  figuresName: "Number",
  /** The Now cell of a number of the reader's own. */
  onlyYouKnow: "Only you know",
  /** The line under the name of a number of the reader's own. */
  ownNumber: "Your own number.",
  /**
   * One part of the line under a name: a unit, a region or a publisher. No
   * second full stop is added to a part that already ends in one ("U.S.").
   */
  figurePart: "{part}.",
  /** The periods of both figures. */
  figurePeriods: "{then} and {now}.",
  /** The period of a figure shown on its own. */
  figurePeriod: "{period}.",
  /** {change} is the signed percent, or the signed difference without one. */
  figureChange: "Change {change}.",
  figureSource: "Source: {source}",
  figureSeries: "Series: {series}",
  /**
   * The source of the figure now, when it differs from the one sealed, and on
   * every row whose figures can't be compared.
   */
  figureNowSource: "Now from: {source}",
  /** The period, unit and region of the figure now; each is a figurePart. */
  figureNowPeriodUnitRegion: "Now: {period} {unit} {region}",
  /** The full sealed series name, when a short name stands in for it. */
  figureSeriesName: "Sealed as: {name}",
  /** {label} is the retrieved label of the figure sealed with the letter. */
  figureThenRetrieved: "Then: {label}",
  /** {label} is the retrieved label of the figure now. */
  figureNowRetrieved: "Now: {label}",
  /** The unit and region of the figure now, on a row whose unit or region differs; each is a figurePart. */
  figureNowUnitRegion: "Now: {unit} {region}",

  // The text of the file "Save a copy" makes (design.md "Screens > Reveal").
  /** {day} is the sealing day as YYYY-MM-DD. */
  copyFileName: "efterhand-{day}.txt",
  copySealed: "Sealed {date}",
  copyOpens: "Opening date {date}",
  /** One sealed figure: "3.41 USD per gallon · Sep 2026 · U.S. city average". */
  copyThen: "Then: {value} {unit} · {period} · {region}",
  /** A number the reader remembered, in the unit the figure is shown in. */
  copyRemembered: "You remembered: {value}",
  copyRememberedUnit: "You remembered: {value} {unit}",
  copySource: "Source: {source}, series {series}",
  copySourceLink: "Link: {url}",
  copySelfReported: "Source: self-reported",
  /** The exact sealed value, written when the figure is shown rescaled. */
  copyAsPublished: "As published: {value} {unit}",
  /** The last line of the file. */
  copyFingerprint: "Fingerprint: {fingerprint}",

  // The letter page while it asks the server, or while the Unlock screen loads.
  oneMoment: "One moment",
  /** While the page asks whether the letter is sealed or ready. */
  lookingUp: "Looking up this letter.",
  /** While the opening date's secret is fetched and the Unlock screen loads. */
  gettingReady: "Getting the letter ready to unlock.",
  /** The Unlock screen's code, or the code that opens letters, did not arrive. */
  loadFailedHeading: "This page did not load",
  loadFailed:
    "Part of this page did not load. Nothing about the letter has changed. Check your connection and try again.",
  loadAgain: "Try again",

  // The headings of the opening errors (design.md "Screens > No letter here").
  // The message under each one is the flow's own (reveal/FlowError.tsx).
  /** The link matches no letter. */
  notFoundHeading: "No letter here",
  /** The server gave no usable answer, so trying again may help. */
  unreachableHeading: "This letter did not load",
  /** A check or the key failed, so the letter stays closed. */
  notOpenedHeading: "This letter did not open",
} as const;
