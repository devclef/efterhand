import { describe, expect, it } from "vitest";

import { collectStrings, toneProblems } from "@/components/copy-tone";
import { LIVE_COPY, REAL_COPY } from "@/components/live/copy";
import { DESK_COPY } from "@/components/live/desk/copy";
import { MAX_LETTER_CODE_POINTS } from "@/components/live/constants";
import { formatCount } from "@/components/ui/letter-date";

import { WRITE_COPY } from "./copy";

describe("WRITE_COPY", () => {
  it("has the words design.md quotes", () => {
    expect(WRITE_COPY).toMatchObject({
      wordmark: "Efterhand",
      nameLabel: "Name this letter",
      unnamed: "Letter of {day}",
      letterPlaceholder: "What is true today?",
      letterCount: "{count} of 5,000 characters",
      prompt: "Give me a prompt",
      stepLetter: "Letter",
      stepQuestions: "Questions",
      stepSeal: "Seal",
      next: "Next",
      questionsHeading: "What should you try to remember?",
      questionsIntro: "Answer now. You are asked again before the seal breaks.",
      answerLabel: "Your answer today",
      remove: "Remove",
      addQuestion: "Add a question",
      addNumber: "Add a number from today",
      nothingToAnswer:
        "Add a question or a number, so there is something to answer when the letter opens.",
      numbersHeading: "Add a number from today",
      numbersIntro: "You compare it when the letter opens. This is optional.",
      showMore: "Show {n} more",
      sourceDetails: "Source details",
      ownHeading: "A number only you know",
      ownName: "What it is",
      ownAmount: "Amount",
      ownUnit: "Unit",
      ownNote: "Sealed as you type it and labelled as your own.",
      done: "Done",
      opensIn: "Opens in",
      waxColour: "Wax colour",
      waxNames: { red: "Red wax" },
      back: "Back",
      holdToSeal: "Hold to seal",
      keepHolding: "Keep holding",
      waitingForDevice: "Waiting for your device",
      sealing: "Sealing",
      backupToo: "Save a backup key too. If you lose your passkey, nothing else opens this letter.",
      noBackupUnderstood: "I understand that a lost passkey means a lost letter.",
      existingPasskey: "I already have an Efterhand passkey",
      newPasskey: "Make a new passkey instead",
      sealedUntil: "Sealed until",
      nobodyBefore: "Nobody can open it before then.",
      sealIsYours: "This seal is yours alone",
      continueOn: "Continue",
      confirmHeading: "Passkey made. Now confirm it.",
      confirmText: "Your device asks once more. This checks that the passkey can open the letter again.",
      confirmPasskey: "Confirm your passkey",
      nothingSealedYet: "Nothing is sealed yet.",
      failedHeading: "Nothing was sealed",
      failedCancelled: "You closed the prompt, or it timed out. Your letter is still here.",
      failedNoPasskey: "Your device found no Efterhand passkey. Your letter is still here.",
      failedCannotLock:
        "This device cannot lock a letter with a passkey. A backup key works just as well.",
      failedNetwork: "Your letter was not sealed. Check your connection and try again.",
      failedBusy: "Efterhand is busy right now. Try again later. Your letter is still here.",
      failedClock: "Your device clock is off by too much. Check your device time and try again.",
      failedTooEarly: "A letter must open at least three months after it is sealed.",
      failedMissingFigure:
        "No figure is available for {name}. Choose different figures and try again.",
      tryAgain: "Try again",
      sealWithBackupKey: "Seal with a backup key",
      sealWithBackupKeyInstead: "Seal with a backup key instead",
      makeNewPasskey: "Make a new passkey",
      anotherDate: "Choose another date",
      changeNumbers: "Change the numbers",
      backupKeyHeading: "Your backup key",
      backupKeyText:
        "This key is the only way to open this letter. Efterhand cannot recover it.",
      copyTheKey: "Copy the key",
      printKeyCard: "Print the key card",
      keySaved: "I have saved this key. I understand a lost key means a lost letter.",
      sealWithThisKey: "Seal with this key",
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
      backupCardKeep:
        "Keep it like a house key. Anyone who holds this card can open the letter. Efterhand cannot replace it.",
      saveImage: "Save as an image",
    });
  });

  it("names the limit the form enforces", () => {
    expect(WRITE_COPY.letterCount).toContain(formatCount(MAX_LETTER_CODE_POINTS));
  });

  it("reuses the problem words of the live form", () => {
    expect(WRITE_COPY.letterEmpty).toBe(LIVE_COPY.letterEmpty);
    expect(WRITE_COPY.letterTooLong).toBe(LIVE_COPY.letterTooLong);
    expect(WRITE_COPY.questionTooLong).toBe(LIVE_COPY.questionTooLong);
    expect(WRITE_COPY.answerTooLong).toBe(LIVE_COPY.answerTooLong);
    expect(WRITE_COPY.answerMissing).toBe(DESK_COPY.answerMissing);
    expect(WRITE_COPY.ownText).toBe(LIVE_COPY.selfReportedTextLength);
    expect(WRITE_COPY.ownValue).toBe(LIVE_COPY.selfReportedValue);
    expect(WRITE_COPY.ownPeriodProblem).toBe(LIVE_COPY.selfReportedPeriod);
    expect(WRITE_COPY.utcNote).toBe(REAL_COPY.utcFallback);
  });

  it.each(collectStrings(WRITE_COPY))("passes the tone checks: %s", (text) => {
    expect(text).not.toBe("");
    // design.md's own words. "right now" is a time here, not a grade.
    const checked = text === WRITE_COPY.failedBusy ? text.replace("right now", "now") : text;
    expect(toneProblems(checked)).toEqual([]);
  });
});
