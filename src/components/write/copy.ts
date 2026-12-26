// The words of the writing screens (spec 22, design.md "Letter",
// "Questions", "Numbers", "Seal", "Confirm passkey", "Nothing was sealed",
// "Backup key only" and "Sealed"). The words quoted there are final. Pure
// module: no React.

import { LIVE_COPY, REAL_COPY } from "@/components/live/copy";
import { DESK_COPY } from "@/components/live/desk/copy";
import { BRAND } from "@/lib/brand";

export const WRITE_COPY = {
  /** The header shows the name with its capital (design.md "Controls"). */
  wordmark: BRAND.name,

  /** The hidden label of the name field, and its placeholder. */
  nameLabel: "Name this letter",
  /** The name of a letter the writer left without one. */
  unnamed: "Letter of {day}",

  letterPlaceholder: "What is true today?",
  letterCount: "{count} of 5,000 characters",
  letterEmpty: LIVE_COPY.letterEmpty,
  letterTooLong: LIVE_COPY.letterTooLong,

  prompt: "Give me a prompt",

  /** The accessible name of the list of steps. */
  stepsLabel: "Steps to seal a letter",
  stepLetter: "Letter",
  stepQuestions: "Questions",
  stepSeal: "Seal",
  next: "Next",

  questionsHeading: "What should you try to remember?",
  questionsIntro: "Answer now. You are asked again before the seal breaks.",
  /** The accessible name of a question's panel and field. `{n}` starts at 1. */
  questionLabel: LIVE_COPY.authorQuestionLabel,
  questionPlaceholder: "Write a question",
  answerLabel: "Your answer today",
  remove: "Remove",
  /** The accessible name of a panel's Remove, and what is said after it. */
  removeQuestion: LIVE_COPY.authorQuestionRemove,
  questionRemoved: LIVE_COPY.authorQuestionRemoved,
  addQuestion: LIVE_COPY.authorQuestionAdd,
  /** Offers the question of the chosen prompt. */
  addPromptQuestion: DESK_COPY.addSuggestion,
  addNumber: "Add a number from today",
  /** With no questions left, and when every question is blank. */
  nothingToAnswer:
    "Add a question or a number, so there is something to answer when the letter opens.",
  questionTooLong: LIVE_COPY.questionTooLong,
  answerTooLong: LIVE_COPY.answerTooLong,
  answerMissing: DESK_COPY.answerMissing,
  backToLetter: LIVE_COPY.backToLetter,

  /** The accessible name of the list of numbers already added. */
  numbersLabel: "Numbers in this letter",
  numberWeek: "Week of {date}",
  /** A chosen figure that is not loaded. No value is shown for it. */
  numberUnavailable: "{name}. This figure can't be loaded now.",
  numberSource: "Source: {source}",
  numberSelfReported: LIVE_COPY.selfReportedTag,
  numberFixture: LIVE_COPY.fixtureLabel,
  removeNumber: LIVE_COPY.selfReportedRemove,
  numberRemoved: "Number {n} removed.",
  numberMissing: LIVE_COPY.selfReportedMissing,
  figuresTooMany: LIVE_COPY.figuresTooMany,

  numbersHeading: "Add a number from today",
  numbersIntro: "You compare it when the letter opens. This is optional.",
  officialHeading: "Official figures",
  regionUs: LIVE_COPY.regionUs,
  regionEu: LIVE_COPY.regionEu,
  showMore: "Show {n} more",
  /** With a figure that is not the newest: every row then says its date. */
  figuresNote: LIVE_COPY.pickerNote,
  figureRetrieved: LIVE_COPY.pickerRetrieved,
  /** At the limit. */
  figuresLimit: LIVE_COPY.figuresHint,
  figuresLimitOne: LIVE_COPY.figuresHintOne,
  figuresLoading: "Loading the official figures.",
  figuresFailed: "The official figures can't be loaded now. Your letter doesn't need one.",
  figuresNone: "No official figure is available now. Your letter doesn't need one.",
  sourceDetails: LIVE_COPY.figureSourceDetails,
  /** The accessible name of a row's Source details. */
  sourceDetailsOf: "Source details: {name}, {region}",
  sourceName: LIVE_COPY.figureSourceName,
  sourceSeries: LIVE_COPY.figureSeriesId,
  sourceLink: LIVE_COPY.figureSourceLink,
  sourceRetrieved: LIVE_COPY.figureRetrieved,
  ownHeading: "A number only you know",
  ownName: "What it is",
  ownAmount: "Amount",
  ownUnit: "Unit",
  ownRegion: LIVE_COPY.selfReportedRegionLabel,
  ownPeriod: LIVE_COPY.selfReportedPeriodLabel,
  ownNote: "Sealed as you type it and labelled as your own.",
  /** Under a half-filled number, beside the words at each field. */
  ownUnfinished: "Fill in all five fields, or empty them to leave this number out.",
  ownText: LIVE_COPY.selfReportedTextLength,
  ownValue: LIVE_COPY.selfReportedValue,
  ownPeriodProblem: LIVE_COPY.selfReportedPeriod,
  done: "Done",

  opensIn: "Opens in",
  /** The length of time until the letter opens. */
  lengthMonths: "{n} months",
  lengthYear: "1 year",
  lengthYears: "{n} years",
  /** The accessible names of minus, plus and the full date. */
  openSooner: "Open sooner",
  openLater: "Open later",
  changeDate: "{date}, change the date",
  /** What is said when another date is picked. */
  openingSaid: "Opens in {length}, on {date}.",
  openingDate: REAL_COPY.dateLabel,
  /** Under a typed date that can't be used. `{date}` is the first allowed one. */
  openingTooSoon:
    "A letter must open at least three months after it is sealed. The first date you can choose is {date}.",
  openingInvalid: "This is not a full date. Choose a day, a month and a year.",
  utcNote: REAL_COPY.utcFallback,

  waxColour: "Wax colour",
  waxNames: {
    red: "Red wax",
    blue: "Blue wax",
    green: "Green wax",
    ochre: "Ochre wax",
    grey: "Grey wax",
    bone: "Bone wax",
  },

  back: LIVE_COPY.backButton,
  /** The heading of Seal, for screen readers only: the picture shows none. */
  sealHeading: "Seal your letter",
  holdToSeal: "Hold to seal",
  keepHolding: "Keep holding",
  waitingForDevice: "Waiting for your device",
  sealing: "Sealing",
  backupToo: "Save a backup key too. If you lose your passkey, nothing else opens this letter.",
  noBackupUnderstood: "I understand that a lost passkey means a lost letter.",
  existingPasskey: "I already have an Efterhand passkey",
  newPasskey: "Make a new passkey instead",
  /** Why the wax can't be pressed yet. */
  dateFirst: "Choose a date the letter can open on first.",
  understandFirst: "To seal without a backup key, tick the second box first.",
  sealLoading: "The seal is still loading. Try again in a moment.",

  /** The date follows it. */
  sealedUntil: "Sealed until",
  nobodyBefore: "Nobody can open it before then.",
  sealIsYours: "This seal is yours alone",
  continueOn: "Continue",

  confirmHeading: "Passkey made. Now confirm it.",
  confirmText: "Your device asks once more. This checks that the passkey can open the letter again.",
  confirmPasskey: "Confirm your passkey",
  nothingSealedYet: "Nothing is sealed yet.",

  /** Nothing was sealed: one heading, then the words and buttons of each cause. */
  failedHeading: "Nothing was sealed",
  failedCancelled: "You closed the prompt, or it timed out. Your letter is still here.",
  failedNoPasskey: "Your device found no Efterhand passkey. Your letter is still here.",
  failedCannotLock:
    "This device cannot lock a letter with a passkey. A backup key works just as well.",
  /** Only when the device made a passkey before it said it can't lock. */
  failedPasskeyNote: REAL_COPY.passkeyDeleteNote,
  failedNetwork: "Your letter was not sealed. Check your connection and try again.",
  failedBusy: "Efterhand is busy right now. Try again later. Your letter is still here.",
  failedClock: "Your device clock is off by too much. Check your device time and try again.",
  failedTooEarly: "A letter must open at least three months after it is sealed.",
  /** Not in design.md: the date, or the request with it, was refused. */
  failedInvalidDate:
    "Efterhand could not seal the letter with that date. Choose another date and try again. Your letter is still here.",
  /** `{name}` is the series the figure is from. */
  failedMissingFigure:
    "No figure is available for {name}. Choose different figures and try again.",
  tryAgain: "Try again",
  sealWithBackupKey: "Seal with a backup key",
  sealWithBackupKeyInstead: "Seal with a backup key instead",
  makeNewPasskey: "Make a new passkey",
  anotherDate: "Choose another date",
  changeNumbers: "Change the numbers",

  /** Backup key only. The words after Copy and Clear are still in the live copy. */
  backupKeyHeading: LIVE_COPY.fallbackTitle,
  backupKeyText:
    "This key is the only way to open this letter. Efterhand cannot recover it.",
  copyTheKey: "Copy the key",
  printKeyCard: "Print the key card",
  keySaved: "I have saved this key. I understand a lost key means a lost letter.",
  sealWithThisKey: LIVE_COPY.sealWithKey,

  /** The Sealed screen. Its heading is `sealedUntil` and its last link `done`. */
  noLongerChanged: "{name} can no longer be changed.",
  addToCalendar: "Add the date to my calendar",
  saveBackupKey: "Save my backup key",
  saveLetterCard: "Save the letter card",
  onlyReminder: "The calendar is your only reminder. Efterhand does not have your email.",
  notOnShelf:
    "This letter won't show under Your letters. Keep its card, because it is the way back.",

  leave: "Leave",
  leaveTitle: "Leave without sealing?",
  leaveBody: "What you wrote is not saved anywhere.",
  keepWriting: "Keep writing",

  /** The letter card. Its other words are still in the live copy. */
  cardOpens: "Opens {date}",
  cardHint:
    "Scan the code on or after that date. This card holds no key, so it is safe to keep anywhere.",

  /** The backup key card, when it knows the opening date, and its last words. */
  backupCardOpens: "Opens the letter on its own after {date}",
  backupCardKeep:
    "Keep it like a house key. Anyone who holds this card can open the letter. Efterhand cannot replace it.",

  /** On both cards. */
  saveImage: "Save as an image",
  saveImageFailed: "The image was not saved. Try again, or print the card.",
} as const;
