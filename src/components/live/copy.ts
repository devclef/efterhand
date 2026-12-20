/**
 * User-facing strings for the live demo: the Seal_Page and the Letter_Page
 * pieces that share its copy file. Every string a reader sees comes from here
 * (R19.1), so none is a literal in a component.
 *
 * Tone (tone.md): calm, second person, short sentences, no exclamation marks,
 * the product words seal, sealed, open, letter, then and now. Neutrality
 * (neutrality.md): no party, policy, candidate or judgement, and each sentence
 * reads the same to any reader. Warnings about a lost passkey or key stay plain.
 *
 * `{name}` marks a value filled in at render time. The Demo_Index entry sits in
 * src/components/demo/copy.ts, not here.
 *
 * Hard constraints checked by copy.test.ts: no "!", no sentence over 25 words,
 * none of tone.md's clichés.
 *
 * Plain readonly constants only. No JSX lives here.
 */
export const LIVE_COPY = {
  heading: "Seal a letter of your own",
  intro: "This letter is sealed in your browser with your own passkey.",
  /** The Seal step heading (spec 14, S3.2). Its own h1, the step's focus target. */
  sealHeading: "Press the seal.",
  /** The one in-browser paragraph of the Seal step (spec 14, S3.3). */
  sealParagraph:
    "Press the wax twice: once to make your passkey, once to set the seal.",
  /** The text control that opens the cross-device line (spec 14, S5.2). */
  crossDeviceQuestion: "Opening on another device?",
  /** The text control that returns to the Write step (spec 14, S5.3). */
  backToLetter: "Back to the letter",
  letterLabel: "Your letter",
  letterHint: "Plain text. Up to 5,000 characters.",
  letterCount: "{count} of 5,000 characters",
  figuresLegend: "Choose the figures to seal with it",
  /** The heading of the United States figures group in the picker. */
  regionUs: "United States",
  /** The heading of the European Union figures group in the picker. */
  regionEu: "European Union",
  /** The range hint of the figure picker and the receipts (spec 14, X1.2). */
  figuresHint: "Choose up to {max}.",
  /** Shown instead of any range when no figure can be sealed (A4.1). */
  figuresNoneAvailable:
    "No figure can be sealed right now. Try again later, or {link}.",
  /** The text of the `{link}` in figuresNoneAvailable; it links to /demo. */
  figuresNoneLink: "open a persona letter in the demo",
  /** The singular hint, used when the stated maximum is 1 (A4.3). */
  figuresHintOne: "You can choose 1.",
  figuresTooManyOne: "Choose no more than 1 figure.",
  figureLatest: "Latest period: {period}",
  /** The published value, shown at full precision with its unit beside it. */
  figureValue: "Value: {value}",
  figureSource: "Source: {source}",
  figureSourceDetails: "Source details",
  figureSourceName: "Source name",
  figureSeriesId: "Series ID",
  figureSourceLink: "Source link",
  figureRetrieved: "Retrieved",
  /** A Fallback_Figure is not the latest, so it never says "Latest" (A1.8). */
  figurePeriod: "Period: {period}",
  /** The Picker_Note: shown once above the picker list when any figure is a fallback (spec 12 K3.1). */
  pickerNote:
    "Revenant hasn't fetched newer figures yet. Each figure below shows the date it was retrieved.",
  /** The retrieved date on a fallback row, as a Short_Date (spec 12 K2.4). `{date}` is the Short_Date. */
  pickerRetrieved: "Retrieved {date}",
  /** The period on a picker row, as a Short_Date or the period's own form (spec 12 K2.4). `{period}` is that text. */
  pickerPeriod: "Period: {period}",
  fixtureLabel: "fixture data",
  /** The summary of the closed Receipts_Disclosure on the Write step (L1.4). */
  receiptsSummary: "Receipts",
  /** The secondary action that opens the Receipts_Disclosure (L1.4). */
  receiptsAction: "Add a receipt",
  /** The first line inside the Receipts_Disclosure, before any picker (L1.5). */
  receiptsExplain:
    "A receipt is a number sealed with its source and date, so you can compare it when the letter opens.",
  /** Shown in place of the receipts while the figures request is in flight (X2.2). */
  receiptsLoading: "Loading the receipts you can add.",
  /**
   * The figures request failed or timed out (X2.3). Sealing does not wait for
   * it, and no picker is shown.
   */
  receiptsUnavailable:
    "Receipts can't be added right now. Your letter doesn't need one.",
  passkeySteps:
    'Your device will ask for the passkey twice. Each time, you press a button first. The passkey will be named "Revenant demo" in your passkey manager.',
  crossDeviceSummary: "Opening on another device",
  crossDevice:
    'A passkey may not work on a device from a different ecosystem. To open this letter, use a device that has the passkey, or your computer\'s "use a phone" option.',
  warning:
    "A lost or deleted passkey means this letter can never be opened, unless you also keep its backup key. Revenant cannot recover it.",
  warningLabel:
    "I understand that a lost or deleted passkey means this letter can never be opened, unless I keep its backup key.",
  createButton: "Press the seal with your passkey",
  confirmButton: "Confirm your passkey",
  nextButton: "Next",
  backButton: "Back",
  preparing: "Getting ready.",
  stepCreating: "Waiting for your device. Create the passkey when it asks.",
  stepCreated: "Your passkey is created. Press the button to confirm it.",
  stepConfirming: "Waiting for your device. Confirm the passkey when it asks.",
  stepPreparing: "Preparing your letter.",
  stepSealing: "Sealing your letter.",
  /** Simulated_Mode strings (spec 20, Part B, design 1.5 and 4.3, Requirements 11.7, 16.2). */
  simulateLabel: "This computer can't use passkeys. Simulate the passkey in this tab.",
  simulatedNotice:
    "The passkey is simulated in this tab. No passkey is made on this device or saved in a passkey manager.",
  simulatedBackupRequired: "The backup key is required with a simulated passkey.",
  simulatedKeyReminder:
    "After you leave or reload this tab, only your backup key opens this letter. A lost key means a lost letter. Revenant cannot recover it.",
  simulatedUnavailable:
    "The simulated passkey could not start in this tab. You can seal with a backup key instead.",
  sealParagraphSimulated:
    "Press the wax twice: once to make the simulated passkey, once to set the seal.",
  warningSimulated:
    "After you leave or reload this tab, the backup key is the only way into this letter. A lost key means a lost letter. Revenant cannot recover it.",
  stepCreatingSimulated: "Making the simulated passkey in this tab.",
  stepCreatedSimulated: "The simulated passkey is made. Set the seal next.",
  stepConfirmingSimulated: "Checking the simulated passkey in this tab.",
  letterEmpty:
    "Write something first. A letter needs at least one character that is not a space.",
  letterTooLong:
    "This letter is longer than 5,000 characters. Shorten it and try again.",
  /**
   * Shown when the author has removed every question and has no official
   * figure (L1.2). Self-reported numbers do not count.
   */
  nothingToTestify:
    "Add a question or a receipt, so there is something to answer when the letter opens.",
  figuresTooMany: "Choose no more than {max} figures.",
  prfHint:
    "This device may not be able to lock the letter with a passkey. If so, you will need a backup key card.",
  warningUnticked:
    "Tick the box to confirm you understand, then create your passkey.",
  /** The Backup_Choice legend and options (spec 13, P7.1; spec 14, X1.3 and S4.3). */
  backupChoiceLegend: "If you lose this passkey",
  backupChoiceCard: "Download a backup key card",
  backupChoiceCardHelp: "A small image with a QR code. It opens the letter if the passkey is gone.",
  backupChoiceSkip: "Skip it. A lost passkey means a lost letter.",
  backupChoiceSkipHelp: "Fine for a 30-second rehearsal.",
  /** The field message while no Backup_Choice is selected (P7.2). */
  backupChoiceUnchosen: "Choose one option for the backup key first.",
  unavailable:
    "Sealing your own letter is not available on this server. Go back to the demo.",
  cannotLockTitle: "This device cannot lock a letter with a passkey",
  cannotLockBody:
    "Your letter has not been sealed, and none of its text was sent to Revenant. Seal it with a backup key instead.",
  cannotLockNext1:
    "Try another device or browser. If your browser offers it, choose the option to use a phone or tablet.",
  cannotLockNext2:
    "You can also seal with a backup key instead, or open a persona letter.",
  passkeyDeleteNote:
    'If your device created a passkey named "Revenant demo", you can delete it from your passkey manager.',
  fallbackButton: "Seal with a backup key instead",
  backToDemo: "Back to the demo",
  cancelledTitle: "Nothing was sealed",
  cancelledBody:
    "You closed the prompt, or it timed out. Your letter is still here.",
  tryAgain: "Try again",
  failedBody:
    "Your letter was not sealed. Check your connection and try again.",
  failedServerBody:
    "The server could not finish. Nothing was sealed, and your letter is still here. Try again.",
  clockBody:
    "Your device clock differs from Revenant's clock by more than the demo allows. Nothing was sealed. Check your device time and try again.",
  busyBody:
    "The live demo is busy right now. Nothing was sealed. Try again later. Your letter is still here.",
  missingThenBody:
    "No figure is available for {name}. Nothing was sealed. Choose different figures and try again.",
  fallbackTitle: "Your backup key",
  fallbackIntro:
    "This key is the only way to open this letter. Save it somewhere safe.",
  fallbackWarning: "A lost key means a lost letter. Revenant cannot recover it.",
  copyKey: "Copy",
  copied: "Copied",
  /** The no-passkey instruction above the key and the last line (spec 15, task 9; screen 14). */
  noPrfPress: "Save the key and tick the box. Then choose Seal with this key.",
  noPrfOther:
    "Other options: try another device or browser, or open a persona letter.",
  savedLabel: "I have saved this key",
  sealWithKey: "Seal with this key",
  notNow: "Not now",
  sealedTitle: "Your letter is sealed",
  sealedBody: "It cannot be changed now.",
  opensAt: "Opens at {time}",
  countdown: "Time remaining: {seconds} seconds.",
  countdownDone: "The time has come.",
  linkLabel: "Your letter link",
  copyLink: "Copy link",
  goToLetter: "Go to your letter",
  openLetter: "Open your letter",
  keepLink: "Keep this link. This page does not keep your key, so it cannot show the key again after you close it.",
  keyReminder:
    "Your backup key opens this letter after the opening date. Paste it into the key field on the letter page.",
  regionLabel: "Your letter",
  unlockTitle: "Unlock your letter",
  unlockPasskey: "Unlock with your passkey",
  unlockPreparing: "Getting ready.",
  backupOnly: "This letter needs its backup key. Paste it below.",
  backupLabel: "Backup key",
  backupHint: "Paste the key from your backup card.",
  backupSubmit: "Unlock with this key",
  noticeCancelled: "Nothing was opened. Press the button to try again.",
  noticeFailed:
    "Your device did not finish. Nothing was opened. Try again.",
  noticeNoPrf:
    'This device could not produce the key for this passkey. Your letter is unchanged. Try a device that has the passkey, or your computer\'s "use a phone" option.',
  noticeWrongDomain:
    "This letter's passkey belongs to {domain}. The letter can only be unlocked there.",
  noticeWrongPasskey:
    "This is probably not the passkey that sealed this letter. Try another.",
  noticeMistyped: "That key does not look right. Check it and try again.",
  noticeWrongBackup: "That key does not match this letter.",
  sealedOn: "Sealed on {sealedAt}",
  /** The Close note after a live letter's reveal. */
  lockNote: "This letter was locked for 30 seconds.",
  /** Shown with the link only when the letter holds official figures. */
  lockNoteComparison: "For a longer comparison, open a persona letter.",
  lockNoteLink: "Open a persona letter",
  /** Heading of the /l/[id] not-found page. */
  letterNotFoundTitle: "No letter here",

  /** Body of the /l/[id] not-found page. */
  letterNotFound:
    "This link does not match a letter. Check the link and try again.",
  letterCardTitle: "Letter card",
  letterCardOpens: "Opens {time}",
  letterCardHint:
    "Scan the code to open the letter. Before the opening time it shows only that the letter is still sealed. This card holds no key.",
  letterCardFingerprint: "Fingerprint at sealing",
  /**
   * The one sentence near a seal on the Wait step (U6.1). It says where the
   * relief comes from and nothing more: it never says the seal verifies or
   * proves the letter.
   */
  sealDrawnFrom: "This seal is drawn from the letter's fingerprint.",
  saveCardImage: "Save the card as an image",
  printCard: "Print or save as PDF",
  downloadIcs: "Add to your calendar",
  icsSummary: "Your letter opens",
  icsDescription: "Open your Revenant letter: {link}",
  backupCardOption: "Also make a backup key card",
  backupCardOptionHint:
    "A backup key opens the letter on its own after the opening date. Keep it like a house key.",
  backupCardTitle: "Backup key card",
  backupCardWhat: "This card opens your letter on its own after the opening date.",
  backupCardKeep: "Keep it somewhere safe, like a house key.",
  backupCardShow: "Show my backup key card",
  backupCardKeyLabel: "Your backup key",
  backupCardQrHint: "Scan this code to open the letter link with your backup key.",
  /** The headline of /demo/live (spec 09 F7). */
  liveHeading: "Seal your own letter",
  /** Brand_Copy has no Wait step, so the Live_Stepper takes its name from here. */
  waitStep: "Wait",
  /** The last step on /demo/live, shown as "Receipts" in the Step_Track. */
  receiptsStep: "Receipts",
  /** The phone line under the Step_Track. `{n}` is the step number, `{total}` the count, `{label}` its name. */
  stepTrackPhone: "Step {n} of {total} · {label}",
  stepsLabel: "Your progress",
  /** Announced once per step change. `{n}` is the step number, `{total}` the count. */
  stepAnnounce: "Step {n} of {total}: {label}",
  back: "Back",
  next: "Next",
  /** The Author_Question rows on the Write step (spec 10, C2.1). */
  authorQuestionsLegend: "Questions for your future self",
  authorQuestionsHint:
    "Answer each one now. When it opens, you're asked again from memory before you read it.",
  /** `{n}` is the row number, starting at 1. */
  authorQuestionLabel: "Question {n}",
  authorQuestionRemove: "Remove question {n}",
  /** The Remove control on each row: a text button, labelled "Remove question {n}". */
  authorQuestionRemoveText: "Remove",
  /** Announced to screen readers after a row is removed. `{n}` is its number. */
  authorQuestionRemoved: "Question {n} removed.",
  authorQuestionAdd: "Add a question",
  /** Shown after the row was touched or a seal was attempted (C2.3). */
  questionTooLong: "Keep each question to 200 characters or fewer.",
  /** Shown after the answer was touched or a seal was attempted (spec 15, R7.3). */
  answerTooLong: "Keep each answer to 1,000 characters or fewer.",
  /** A self-reported name, unit or region outside 1 to 60 characters. */
  selfReportedTextLength: "Use 1 to 60 characters.",
  /** A self-reported value that is not 0 to 999,999,999 with at most 4 decimals. */
  selfReportedValue:
    "Use a number from 0 to 999,999,999, with up to 4 decimal places, such as 3.4125.",
  /** A period that is not a month or a date, or is later than the sealing day. */
  selfReportedPeriod:
    "Use a month, such as 2026-09, or a date, such as 2026-09-30. It cannot be after today.",
  /** Shown when the visitor has reached the limit on their own numbers. */
  selfReportedLimit: "You can add up to 10 numbers of your own.",
  /** The group heading on the Write step, after the questions (R26.1). */
  selfReportedTitle: "Your own numbers",
  /** Explains the group: sealed as typed, labelled self-reported, never official. */
  selfReportedHint:
    "Add numbers only you know, such as your own rent. They are sealed as you type them and labelled self-reported. Revenant does not check them against any source.",
  selfReportedAdd: "Add a number of your own",
  /** The label on each own-number Receipt_Row. Own numbers are never official. */
  selfReportedTag: "self-reported",
  /** `{n}` is the row number, starting at 1. */
  selfReportedRowLabel: "Number {n}",
  selfReportedRemove: "Remove number {n}",
  selfReportedNameLabel: "Name, such as Rent",
  selfReportedValueLabel: "Value",
  selfReportedUnitLabel: "Unit, such as per month",
  selfReportedRegionLabel: "Region, such as your city",
  selfReportedPeriodLabel: "Period, such as 2026-09 or 2026-09-30",
  /** A partly filled row. `{fields}` is the names of the empty fields, in order. */
  selfReportedMissing: "Still to fill in: {fields}. Fill them in, or remove this number.",
  /**
   * Shown under the Write heading and next to the Wait countdown on /demo/live
   * only, so the judge knows the 30 seconds is a rehearsal.
   */
  rehearsalLine:
    "This is a rehearsal: a real letter stays sealed for months, and this one opens in 30 seconds.",
  /** The legend of the Occasion buttons above the letter field (L2.1). */
  occasionLegend: "What is it about?",
  /** The Occasion button labels, keyed by Occasion id (L2.1, L2.8). */
  occasionLabels: {
    year: "The year ahead",
    work: "Work",
    family: "Family",
    decision: "A decision",
    blank: "A blank page",
  },
} as const;

/**
 * User-facing strings for the Real_Seal_Page at `/seal` (spec 08, R15.1). Kept
 * apart from LIVE_COPY because a Real_Letter is not a demo: none of these
 * strings mention the 30-second lock or the demo label.
 *
 * `{date}` is filled with a calendar date in the R15.1 form, for example
 * "12 May 2027". Same tone rules as LIVE_COPY.
 */
export const REAL_COPY = {
  intro:
    "Your letter is sealed in this browser with your passkey or a backup key.",
  dateLabel: "Opening date",
  dateHint:
    "Your letter opens at midnight on this date. It must be at least three months after you seal it. You cannot change the date once it is sealed.",
  dateChosen: "Opens at midnight on {date}, in your time zone.",
  utcFallback: "It opens at midnight UTC.",
  passkeyUserName: "Revenant letter · opens {date}",
  tooEarly:
    "That date is too soon. A letter must open at least three months after it is sealed. Choose a later date and try again. Nothing was sealed, and your letter is still here.",
  invalidDate:
    "Revenant could not seal the letter with that date. Choose another date and try again. Nothing was sealed, and your letter is still here.",
  dateMissing: "Choose an opening date before you seal.",
  stillSealed: "This letter is still sealed.",
  /**
   * The figure hint on /seal (spec 10, C2.13). A real letter with a question
   * may seal with no figure, so the hint says so. `{max}` is the most figures.
   */
  figuresHintReal:
    "Choose up to {max} figures, or none if you write a question above. Each is sealed as published, with its period and source.",
  /** The same hint when the stated maximum is 1. */
  figuresHintRealOne:
    "Choose 1 figure, or none if you write a question above. It is sealed as published, with its period and source.",
  keepStep: "Keep",
  /** The press status line while no opening date is chosen (spec 19, Requirement 3.4). */
  pressNeedsDate: "Choose an opening date first.",
  /** The first press's hint in Real_Mode. The passkey is named for the opening date, not "Revenant demo". */
  stepOneHint:
    "Press the wax, or use the button under it. The passkey is named for this letter's opening date.",
  /** The first press's hint once the passkey is made (spec 19, Requirement 4.11). */
  stepPasskeyMade: "Passkey made. It is named for this letter's opening date.",
  /** The receipt card message when no figure can be sealed. Plain text, no link (spec 19). */
  figuresNoneAvailable: "No figure can be sealed right now. Your letter doesn't need one.",
  /** The cannot-lock screen note about a passkey this device may have created. */
  passkeyDeleteNote:
    "If your device created a passkey for this letter, you can delete it from your passkey manager.",
  /** The failed screen when the device clock is too far from Revenant's clock. */
  clockBody:
    "Your device clock differs from Revenant's clock by too much. Nothing was sealed. Check your device time and try again.",
  /** The failed screen when the server is busy. */
  busyBody:
    "Revenant is busy right now. Nothing was sealed. Try again later. Your letter is still here.",
} as const;

/** The short field names used in the partly filled row message (selfReportedMissing). */
export const SELF_REPORTED_FIELD_NAMES = {
  name: "name",
  value: "value",
  unit: "unit",
  region: "region",
  period: "period",
} as const;
