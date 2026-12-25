/**
 * The write step's held state across Try again (spec 06-lock-and-unlock,
 * R15.7). SealPage keeps the letter text, the chosen figures and the warning
 * tick in reduceWriteDraft's state, and the flow reducer (sealReducer) moves
 * through the cancelled screen and back. These tests drive both reducers in the
 * order the page does and check that the three values are still there.
 *
 * The project has no DOM test library, so the page itself is not rendered here.
 * The page passes this state to its screens as controlled props, and SealPage
 * owns the reducer, so this is the same state the rendered page holds.
 */

import { describe, expect, it } from "vitest";

import { MAX_FIGURES } from "./constants";
import { sealReducer, INITIAL_SEAL_STATE } from "./seal-machine";
import {
  CLEARED_WRITE_DRAFT,
  DEFAULT_QUESTION,
  INITIAL_WRITE_DRAFT,
  LETTER_NAME_MAX,
  answersForOccasion,
  reduceWriteDraft,
  type WriteDraft,
} from "./write-draft";

function typeLetter(draft: WriteDraft, text: string): WriteDraft {
  return reduceWriteDraft(draft, { type: "TEXT_CHANGED", text });
}

describe("the write draft starts empty", () => {
  it("has no letter, no figures, a backup key and the default question row, so it is never blocked (C2.13, C9.5)", () => {
    expect(INITIAL_WRITE_DRAFT).toEqual({
      name: "",
      text: "",
      metricIds: [],
      warningTicked: true,
      backupChoice: "card",
      backupCardTicked: true,
      questions: [DEFAULT_QUESTION],
      answers: [""],
      selfReported: [],
    });
  });
});

describe("the letter's name (spec 22, Requirement 4.1)", () => {
  const named = (name: string) =>
    reduceWriteDraft(INITIAL_WRITE_DRAFT, { type: "NAME_CHANGED", name }).name;

  it("starts empty and is cleared after a 201", () => {
    expect(INITIAL_WRITE_DRAFT.name).toBe("");
    expect(CLEARED_WRITE_DRAFT.name).toBe("");
  });

  it("changes the name and nothing else", () => {
    const before = typeLetter(INITIAL_WRITE_DRAFT, "Kept.");
    const next = reduceWriteDraft(before, { type: "NAME_CHANGED", name: "Autumn" });
    expect(next).toEqual({ ...before, name: "Autumn" });
  });

  it("keeps 60 code points and cuts the 61st", () => {
    expect(LETTER_NAME_MAX).toBe(60);
    expect(named("a".repeat(60))).toBe("a".repeat(60));
    expect(named("a".repeat(60) + "b")).toBe("a".repeat(60));
  });

  it("counts an emoji once and never keeps half of one", () => {
    expect(named("🌲".repeat(60))).toBe("🌲".repeat(60));
    expect(named("🌲".repeat(61))).toBe("🌲".repeat(60));
    expect(named("a".repeat(59) + "🌲🌲")).toBe("a".repeat(59) + "🌲");
  });

  it("removes control characters before it counts", () => {
    expect(named("My\u0000 \tyear\n\u007f\u0085")).toBe("My year");
    expect(named("\n".repeat(5) + "a".repeat(60))).toBe("a".repeat(60));
  });

  it("does not trim or fill in a name while it is typed", () => {
    expect(named("  My ")).toBe("  My ");
    expect(named("   ")).toBe("   ");
    expect(named("")).toBe("");
  });
});

describe("answers follow their questions (spec 15, R7.1 and R7.5)", () => {
  it("changes only the answer at the named index", () => {
    const next = reduceWriteDraft(INITIAL_WRITE_DRAFT, {
      type: "ANSWER_CHANGED",
      index: 0,
      text: "I was still unsure.",
    });
    expect(next.answers).toEqual(["I was still unsure."]);
    expect(next.questions).toEqual([DEFAULT_QUESTION]);
  });

  it("adds an empty answer with each new question row", () => {
    const next = reduceWriteDraft(INITIAL_WRITE_DRAFT, {
      type: "QUESTION_ADDED",
      text: "What did you promise yourself?",
    });
    expect(next.answers).toEqual(["", ""]);
  });

  it("removes a question's answer with the question, keeping the others", () => {
    let draft = INITIAL_WRITE_DRAFT;
    draft = reduceWriteDraft(draft, { type: "QUESTION_ADDED", text: "two" });
    draft = reduceWriteDraft(draft, {
      type: "ANSWER_CHANGED",
      index: 0,
      text: "first answer",
    });
    draft = reduceWriteDraft(draft, {
      type: "ANSWER_CHANGED",
      index: 1,
      text: "second answer",
    });
    const next = reduceWriteDraft(draft, { type: "QUESTION_REMOVED", index: 0 });
    expect(next.questions).toEqual(["two"]);
    expect(next.answers).toEqual(["second answer"]);
  });

  it("keeps the answer of an edited question across an Occasion pick", () => {
    let draft = reduceWriteDraft(INITIAL_WRITE_DRAFT, {
      type: "QUESTION_CHANGED",
      index: 0,
      text: "My own question?",
    });
    draft = reduceWriteDraft(draft, {
      type: "ANSWER_CHANGED",
      index: 0,
      text: "my answer",
    });
    const next = reduceWriteDraft(draft, {
      type: "OCCASION_APPLIED",
      text: "",
      questions: ["My own question?", "A second Occasion question?"],
    });
    expect(next.questions).toEqual([
      "My own question?",
      "A second Occasion question?",
    ]);
    expect(next.answers).toEqual(["my answer", ""]);
  });

  it("starts the answer of a question the Occasion replaces as empty", () => {
    const next = reduceWriteDraft(INITIAL_WRITE_DRAFT, {
      type: "OCCASION_APPLIED",
      text: "",
      questions: ["A new Occasion question?"],
    });
    expect(next.answers).toEqual([""]);
  });

  it("maps answers by question text, not by position, when rows compact", () => {
    const answers = answersForOccasion(
      {
        questions: ["Replaced default?", "Kept question?"],
        answers: ["lost with the default", "kept answer"],
      },
      ["New Occasion?", "Kept question?"],
    );
    expect(answers).toEqual(["", "kept answer"]);
  });
});

describe("the self-reported rows (R1)", () => {
  const row = (name: string) => ({
    name,
    value: "3.4125",
    unit: "USD per gallon",
    region: "U.S. city average",
    period: "2026-09",
  });

  it("adds an empty row, edits it as typed and removes it", () => {
    let draft = reduceWriteDraft(INITIAL_WRITE_DRAFT, { type: "SELF_REPORTED_ADDED" });
    expect(draft.selfReported).toEqual([
      { name: "", value: "", unit: "", region: "", period: "" },
    ]);
    draft = reduceWriteDraft(draft, {
      type: "SELF_REPORTED_CHANGED",
      index: 0,
      field: "name",
      text: "  My rent  ",
    });
    expect(draft.selfReported[0]?.name).toBe("  My rent  ");
    draft = reduceWriteDraft(draft, { type: "SELF_REPORTED_REMOVED", index: 0 });
    expect(draft.selfReported).toEqual([]);
  });

  it("changes only the named row and field", () => {
    let draft = { ...INITIAL_WRITE_DRAFT, selfReported: [row("a"), row("b")] };
    draft = reduceWriteDraft(draft, {
      type: "SELF_REPORTED_CHANGED",
      index: 1,
      field: "value",
      text: "10",
    });
    expect(draft.selfReported[0]).toEqual(row("a"));
    expect(draft.selfReported[1]).toEqual({ ...row("b"), value: "10" });
  });

  it("refuses an eleventh row (at most 10)", () => {
    let draft = INITIAL_WRITE_DRAFT;
    for (let i = 0; i < 10; i += 1) {
      draft = reduceWriteDraft(draft, { type: "SELF_REPORTED_ADDED" });
    }
    expect(draft.selfReported).toHaveLength(10);
    const full = reduceWriteDraft(draft, { type: "SELF_REPORTED_ADDED" });
    expect(full.selfReported).toHaveLength(10);
  });

  it("keeps the rows through Try again, as the other draft fields do (R15.7)", () => {
    let draft = reduceWriteDraft(INITIAL_WRITE_DRAFT, { type: "SELF_REPORTED_ADDED" });
    draft = reduceWriteDraft(draft, {
      type: "SELF_REPORTED_CHANGED",
      index: 0,
      field: "unit",
      text: "USD per gallon",
    });
    let flow = sealReducer(INITIAL_SEAL_STATE, { type: "CREATE_PRESS" });
    flow = sealReducer(flow, { type: "CANCELLED" });
    flow = sealReducer(flow, { type: "RETRY" });
    expect(flow.tag).toBe("write");
    expect(draft.selfReported[0]?.unit).toBe("USD per gallon");
  });

  it("starts a real letter with no rows and clears them after a 201", () => {
    expect(INITIAL_WRITE_DRAFT.selfReported).toEqual([]);
    expect(CLEARED_WRITE_DRAFT.selfReported).toEqual([]);
  });
});

describe("the own number on the Numbers screen (spec 22)", () => {
  const DAY = "2026-12-24";
  const blank = { name: "", value: "", unit: "", region: "", period: "" };
  const type = (draft: typeof INITIAL_WRITE_DRAFT, over: Partial<typeof blank>) =>
    reduceWriteDraft(draft, {
      type: "OWN_NUMBER_TYPED",
      row: { ...blank, period: DAY, ...over },
      sealingDay: DAY,
    });

  it("keeps no period that is only the prefill, so the row stays blank", () => {
    expect(type(INITIAL_WRITE_DRAFT, {}).selfReported).toEqual([blank]);
    const typed = type(INITIAL_WRITE_DRAFT, { name: "Rent" });
    expect(typed.selfReported).toEqual([{ ...blank, name: "Rent", period: DAY }]);
    expect(type(typed, { name: " " }).selfReported).toEqual([{ ...blank, name: " " }]);
  });

  it("keeps an edited or emptied period as typed", () => {
    expect(type(INITIAL_WRITE_DRAFT, { period: "2026-11" }).selfReported[0]?.period).toBe("2026-11");
    const emptied = type(INITIAL_WRITE_DRAFT, { name: "Rent", period: "" });
    expect(emptied.selfReported).toEqual([{ ...blank, name: "Rent" }]);
  });

  it("changes the first row only", () => {
    const draft = { ...INITIAL_WRITE_DRAFT, selfReported: [blank, { ...blank, name: "Second" }] };
    expect(type(draft, { name: "First" }).selfReported.map(({ name }) => name)).toEqual(["First", "Second"]);
  });
});

describe("the backup key card box (R21.1)", () => {
  it("starts unticked and ticks and unticks on its own event", () => {
    const ticked = reduceWriteDraft(INITIAL_WRITE_DRAFT, { type: "BACKUP_CARD_CHANGED", ticked: true });
    expect(ticked.backupCardTicked).toBe(true);
    const unticked = reduceWriteDraft(ticked, { type: "BACKUP_CARD_CHANGED", ticked: false });
    expect(unticked.backupCardTicked).toBe(false);
  });

  it("leaves the warning tick alone", () => {
    const warned = reduceWriteDraft(INITIAL_WRITE_DRAFT, { type: "WARNING_CHANGED", ticked: true });
    const next = reduceWriteDraft(warned, { type: "BACKUP_CARD_CHANGED", ticked: true });
    expect(next.warningTicked).toBe(true);
  });
});

describe("Try again keeps the letter, the figures and the warning (R15.7)", () => {
  it("restores all three after a cancelled create", () => {
    let draft = typeLetter(INITIAL_WRITE_DRAFT, "A letter for next year.");
    draft = reduceWriteDraft(draft, {
      type: "FIGURE_TOGGLED",
      metricId: "us-gasoline-regular",
    });
    draft = reduceWriteDraft(draft, { type: "WARNING_CHANGED", ticked: true });

    // The page's flow: Create_Press, then the passkey prompt is cancelled,
    // then Try again. The flow reducer does not touch the draft.
    let flow = sealReducer(INITIAL_SEAL_STATE, { type: "CREATE_PRESS" });
    flow = sealReducer(flow, { type: "CANCELLED" });
    expect(flow.tag).toBe("cancelled");
    flow = sealReducer(flow, { type: "RETRY" });
    expect(flow.tag).toBe("write");

    expect(draft.text).toBe("A letter for next year.");
    expect(draft.metricIds).toEqual(["us-gasoline-regular"]);
    expect(draft.warningTicked).toBe(true);
  });

  it("restores all three after a failed create and a cannot_lock", () => {
    let draft = typeLetter(INITIAL_WRITE_DRAFT, "Kept.");
    draft = reduceWriteDraft(draft, { type: "WARNING_CHANGED", ticked: true });

    let flow = sealReducer(INITIAL_SEAL_STATE, { type: "CREATE_PRESS" });
    flow = sealReducer(flow, {
      type: "FAILED",
      kind: "server",
      passkeyCreated: false,
    });
    expect(flow.tag).toBe("failed");
    flow = sealReducer(flow, { type: "RETRY" });

    let locked = sealReducer(INITIAL_SEAL_STATE, { type: "CREATE_PRESS" });
    locked = sealReducer(locked, {
      type: "CANNOT_LOCK",
      passkeyCreated: false,
    });
    expect(locked.tag).toBe("cannot_lock");

    expect(draft.text).toBe("Kept.");
    expect(draft.warningTicked).toBe(true);
  });
});

describe("figure picks", () => {
  it("unpicks a figure that is already chosen", () => {
    let draft = reduceWriteDraft(INITIAL_WRITE_DRAFT, {
      type: "FIGURE_TOGGLED",
      metricId: "a",
    });
    draft = reduceWriteDraft(draft, { type: "FIGURE_TOGGLED", metricId: "a" });
    expect(draft.metricIds).toEqual([]);
  });

  it("refuses a figure past the limit", () => {
    let draft = INITIAL_WRITE_DRAFT;
    for (let i = 0; i < MAX_FIGURES; i += 1) {
      draft = reduceWriteDraft(draft, {
        type: "FIGURE_TOGGLED",
        metricId: `m-${i}`,
      });
    }
    const full = reduceWriteDraft(draft, {
      type: "FIGURE_TOGGLED",
      metricId: "one-too-many",
    });
    expect(full.metricIds).toHaveLength(MAX_FIGURES);
    expect(full.metricIds).not.toContain("one-too-many");
  });
});

describe("the Backup_Choice (spec 13, P7)", () => {
  it("starts with a backup key (spec 22, Requirement 5.6), and has no choice once cleared", () => {
    expect(INITIAL_WRITE_DRAFT.backupChoice).toBe("card");
    expect(CLEARED_WRITE_DRAFT.backupChoice).toBeNull();
  });

  it("'card' ticks the backup card and counts as the warning tick", () => {
    const next = reduceWriteDraft(INITIAL_WRITE_DRAFT, { type: "BACKUP_CHOICE_CHANGED", choice: "card" });
    expect(next.backupChoice).toBe("card");
    expect(next.backupCardTicked).toBe(true);
    expect(next.warningTicked).toBe(true);
  });

  it("'skip' is the explicit confirmation: warning ticked, no backup card", () => {
    const next = reduceWriteDraft(INITIAL_WRITE_DRAFT, { type: "BACKUP_CHOICE_CHANGED", choice: "skip" });
    expect(next.backupChoice).toBe("skip");
    expect(next.warningTicked).toBe(true);
    expect(next.backupCardTicked).toBe(false);
  });

  it("clearing the choice unticks both flags", () => {
    const chosen = reduceWriteDraft(INITIAL_WRITE_DRAFT, { type: "BACKUP_CHOICE_CHANGED", choice: "card" });
    const cleared = reduceWriteDraft(chosen, { type: "BACKUP_CHOICE_CHANGED", choice: null });
    expect(cleared.backupChoice).toBeNull();
    expect(cleared.warningTicked).toBe(false);
    expect(cleared.backupCardTicked).toBe(false);
  });
});

describe("QUESTION_ADDED carries the row text (spec 14, W8)", () => {
  it("appends a row with the text it carries", () => {
    const next = reduceWriteDraft(INITIAL_WRITE_DRAFT, {
      type: "QUESTION_ADDED",
      text: "What did you promise yourself the day you sealed this?",
    });
    expect(next.questions).toEqual([
      DEFAULT_QUESTION,
      "What did you promise yourself the day you sealed this?",
    ]);
  });

  it("appends an empty row when the text is empty", () => {
    const next = reduceWriteDraft(INITIAL_WRITE_DRAFT, {
      type: "QUESTION_ADDED",
      text: "",
    });
    expect(next.questions).toEqual([DEFAULT_QUESTION, ""]);
  });

  it("keeps the rows unchanged once three rows exist", () => {
    let draft = INITIAL_WRITE_DRAFT;
    for (const text of ["one", "two"]) {
      draft = reduceWriteDraft(draft, { type: "QUESTION_ADDED", text });
    }
    expect(draft.questions).toHaveLength(3);
    const full = reduceWriteDraft(draft, {
      type: "QUESTION_ADDED",
      text: "four",
    });
    expect(full).toBe(draft);
  });
});
