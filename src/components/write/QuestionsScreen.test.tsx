import { readFileSync } from "node:fs";

import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { catalogueMetric, makeFigures } from "@/components/live/test-figures.test-data";
import {
  DEFAULT_QUESTION,
  INITIAL_WRITE_DRAFT,
  reduceWriteDraft,
  type SelfReportedRow,
  type WriteDraft,
} from "@/components/live/write-draft";

import { WRITE_COPY } from "./copy";
import { runScreen } from "./fake-hooks.test-data";
import { leavingFor } from "./leaving.test-data";
import { NumberList } from "./NumberList";
import { QuestionPanel } from "./QuestionPanel";
import { QuestionsScreen, type QuestionsScreenProps } from "./QuestionsScreen";

const RENT: SelfReportedRow = {
  name: "My rent",
  value: "9400",
  unit: "kr per month",
  region: "Gothenburg",
  period: "2026-12-24",
};
// What the hook that sizes the questions asks of the browser. Set here and not
// in a hook, because a screen is also drawn while the tests are collected.
vi.stubGlobal("ResizeObserver", class {
  observe() {}
  disconnect() {}
});
vi.stubGlobal("document", { fonts: new EventTarget(), activeElement: null });
afterAll(() => {
  vi.unstubAllGlobals();
});

const WORK_QUESTION = "What is on my mind about work right now?";
const OFFER = `Add the question: ${WORK_QUESTION}`;
const NONE: Partial<WriteDraft> = { questions: [], answers: [] };

const figures = makeFigures([
  {
    metric: catalogueMetric("us-gasoline-regular"),
    figures: [{ period: "2026-12-21", value: "2.222" }],
  },
]);

function mount(over: Partial<WriteDraft> = {}, more: Partial<QuestionsScreenProps> = {}) {
  let draft: WriteDraft = { ...INITIAL_WRITE_DRAFT, ...over };
  const calls = { onNext: vi.fn(), onBack: vi.fn(), onOpenNumbers: vi.fn() };
  const props = (): QuestionsScreenProps => ({
    draft,
    onDraftChange(event) {
      draft = reduceWriteDraft(draft, event);
      running.render();
    },
    occasion: null,
    figures,
    sealingDay: "2026-12-24",
    leaving: leavingFor(),
    ...calls,
    ...more,
  });
  // Called as a function, so its hooks are the stand-ins.
  const Screen = QuestionsScreen as (props: QuestionsScreenProps) => ReactModule.ReactNode;
  const running = runScreen(() => Screen(props()), [QuestionPanel, NumberList]);
  const words = (name: string) => {
    const its = running.find(name, ({ props: field }) => field.name === name);
    if (its.error !== undefined) return its.error;
    const id = its["aria-describedby"];
    return id ? running.find(String(id), ({ props: text }) => text.id === id).children : undefined;
  };
  return {
    ...running,
    ...calls,
    draft: () => draft,
    next: () => running.press(WRITE_COPY.next),
    /** What the field with this name says is wrong. */
    words,
    status: () => running.find("status", ({ props: its }) => its.role === "status").children,
    html: () => renderToStaticMarkup(<QuestionsScreen {...props()} />),
  };
}

const tag = (html: string, pattern: RegExp) => pattern.exec(html)?.[0] ?? "";
const names = (html: string) => [...html.matchAll(/ name="([^"]+)"/g)].map((match) => match[1]);
const text = (html: string) => html.replace(/<[^>]*>/g, "\n");

describe("the screen", () => {
  const html = mount().html();

  it("sets the hooks tools/qa reads", () => {
    expect(html.match(/data-look="22"/g)).toHaveLength(1);
    expect(html).toContain('data-screen="questions"');
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*data-primary=""[^>]*>Next<\/button>/);
  });

  it("has one h1 and the line under it", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>What should you try to remember\?<\/h1><p[^>]*>Answer now\. You are asked again before the seal breaks\.<\/p>/);
  });

  it("names the fields by row", () => {
    expect(names(html)).toEqual(["question-1", "answer-1"]);
    expect(names(mount({ questions: ["1?", "2?", "3?"] }).html())).toEqual(
      [1, 2, 3].flatMap((n) => [`question-${n}`, `answer-${n}`]),
    );
  });

  it("has a question with a name, and an answer labelled Your answer today", () => {
    const input = tag(html, /<textarea[^>]*name="question-1"[^>]*>[^<]*/);
    expect(input).toContain('aria-label="Question 1"');
    expect(input).toMatch(new RegExp(`>\\s*${DEFAULT_QUESTION.replace("?", "\\?")}$`));
    expect(input).not.toMatch(/maxlength/i);
    const id = / id="([^"]+)"/.exec(tag(html, /<textarea[^>]*name="answer-1"[^>]*>/))?.[1];
    expect(html).toMatch(new RegExp(`<label for="${id}"[^>]*>Your answer today</label>`));
    expect(tag(html, /<textarea[^>]*name="answer-1"[^>]*>/)).not.toMatch(/maxlength/i);
  });

  it("marks Questions as the current step of the same three", () => {
    const steps = tag(html, /<ol.*<\/ol>/);
    expect(text(steps).split("\n").filter(Boolean)).toEqual(["Letter", "Questions", "Seal"]);
    expect(steps).toMatch(/<li[^>]*aria-current="step"[^>]*>Questions</);
    expect(steps.match(/aria-current/g)).toHaveLength(1);
  });

  it("has the wordmark, Leave and the parent's dialog", () => {
    expect(tag(html, /<header.*<\/header>/)).toMatch(/>Efterhand<\/a>.*>Leave<\/button>/);
    expect(html).toMatch(/<dialog class="[^"]*"><\/dialog>/);
    const open = mount({}, { leaving: leavingFor(true) }).html();
    expect(tag(open, /<dialog.*<\/dialog>/)).toContain(WRITE_COPY.leaveTitle);
  });

  it("goes back to the letter and to the numbers, whatever is on it", () => {
    const screen = mount();
    screen.press("Back to the letter");
    screen.press("Add a number from today");
    expect(screen.onBack).toHaveBeenCalledTimes(1);
    expect(screen.onOpenNumbers).toHaveBeenCalledTimes(1);
    expect(screen.onNext).not.toHaveBeenCalled();
  });
});

describe("a long question", () => {
  const LONG = "What do I want to remember about this day? ".repeat(4).trim();
  const field = (screen: ReturnType<typeof mount>) =>
    screen.find("question-1", ({ props }) => props.name === "question-1");

  it("takes the height of its text, so it can be read whole on a phone", () => {
    const screen = mount({ questions: [LONG] });
    // The stand-in for an element has text 40 px tall.
    expect(screen.heightOf("question-1")).toBe("40px");
  });

  it("stays one line of text", () => {
    const screen = mount();
    screen.fill("question-1", "One\r\ntwo\nthree?");
    expect(screen.draft().questions).toEqual(["One two three?"]);
    const press = (key: string, isComposing: boolean) => {
      const preventDefault = vi.fn();
      (field(screen).onKeyDown as (event: object) => void)({ key, nativeEvent: { isComposing }, preventDefault });
      return preventDefault.mock.calls.length;
    };
    expect([press("Enter", false), press("Enter", true), press("a", false)]).toEqual([1, 0, 0]);
  });

  it("is never cut off by the stylesheet", () => {
    const css = readFileSync(new URL("./QuestionsScreen.module.css", import.meta.url), "utf8");
    expect(css).not.toMatch(/text-overflow|white-space|line-clamp/);
  });
});

describe("adding and removing questions", () => {
  it("adds up to three, and moves to each new one", () => {
    const screen = mount();
    for (const name of ["question-2", "question-3"]) {
      screen.press("Add a question");
      expect(screen.focused()).toBe(name);
    }
    expect(screen.draft().questions).toEqual([DEFAULT_QUESTION, "", ""]);
    expect(screen.html()).not.toContain(">Add a question<");
    expect(screen.html()).toContain(">Add a number from today<");
    screen.press("Remove question 2");
    expect(screen.html()).toContain(">Add a question<");
  });

  it("removes a question with its answer, and moves to the one after it", () => {
    const screen = mount({ questions: ["1?", "2?", "3?"], answers: ["1", "2", "3"] });
    screen.press("Remove question 2");
    expect(screen.draft()).toMatchObject({ questions: ["1?", "3?"], answers: ["1", "3"] });
    expect(screen.focused()).toBe("question-2");
    expect(screen.status()).toBe("Question 2 removed.");
    screen.press("Remove question 2");
    expect(screen.focused()).toBe("Add a question");
  });

  it("can have no question left, and says what to add", () => {
    const screen = mount();
    expect(screen.html()).not.toContain(WRITE_COPY.nothingToAnswer);
    screen.press("Remove question 1");
    expect(names(screen.html())).toEqual([]);
    expect(screen.html()).toContain(`>${WRITE_COPY.nothingToAnswer}</p>`);
    expect(screen.focused()).toBe("Add a question");
  });

  it("does not ask for more when a figure is there to answer about", () => {
    const html = mount({ ...NONE, metricIds: ["us-gasoline-regular"] }).html();
    expect(html).not.toContain(WRITE_COPY.nothingToAnswer);
    expect(mount({ ...NONE, selfReported: [RENT] }).html()).toContain(WRITE_COPY.nothingToAnswer);
  });
});

describe("the prompt's question", () => {
  it("is offered, added as it is, and then not offered again", () => {
    const screen = mount({}, { occasion: "work" });
    screen.press(OFFER);
    expect(screen.draft().questions).toEqual([DEFAULT_QUESTION, WORK_QUESTION]);
    expect(screen.focused()).toBe("answer-2");
    expect(screen.html()).not.toContain(OFFER);
  });

  it.each<[string, Partial<WriteDraft>, Partial<QuestionsScreenProps>]>([
    ["without a prompt", {}, {}],
    ["when it is asked already", { questions: [WORK_QUESTION] }, { occasion: "work" }],
    ["with three questions", { questions: ["1?", "2?", "3?"] }, { occasion: "work" }],
  ])("is not offered %s", (_, over, more) => {
    expect(mount(over, more).html()).not.toContain("Add the question:");
  });
});

describe("Next", () => {
  it.each<[string, Partial<WriteDraft>]>([
    ["an answered question", { answers: ["A"] }],
    ["an official figure alone", { ...NONE, metricIds: ["us-gasoline-regular"] }],
  ])("goes on with %s, without the warning or a backup choice", (_, over) => {
    const screen = mount(over);
    screen.next();
    expect(screen.onNext.mock.calls).toEqual([[]]);
  });

  it.each<[string, Partial<WriteDraft>, string, string]>([
    ["an answer is missing", { questions: ["1?", "2?"], answers: ["1", ""] }, "answer-2", "Question 2 has no answer yet. Answer it or remove it."],
    ["an answer is too long", { answers: ["a".repeat(1001)] }, "answer-1", WRITE_COPY.answerTooLong],
    ["a question is too long", { questions: ["a".repeat(201)], answers: ["A"] }, "question-1", WRITE_COPY.questionTooLong],
    ["every question is blank", { questions: [""] }, "question-1", WRITE_COPY.nothingToAnswer],
  ])("stays when %s, and says so at the field", (_, over, field, words) => {
    const screen = mount(over);
    expect(screen.words(field)).toBeUndefined();
    screen.next();
    expect(screen.onNext).not.toHaveBeenCalled();
    expect(screen.focused()).toBe(field);
    expect(screen.words(field)).toBe(words);
  });

  it("stays with no question, and points to Add a question", () => {
    const screen = mount(NONE);
    screen.next();
    expect(screen.onNext).not.toHaveBeenCalled();
    expect(screen.focused()).toBe("Add a question");
    const id = /<p id="([^"]+)"[^>]*>Add a question or a number, so/.exec(screen.html())?.[1];
    expect(id).toBeTruthy();
    expect(screen.html()).toMatch(new RegExp(`<button[^>]*aria-describedby="${id}"[^>]*>Add a question<`));
  });

  it("stays at a half-filled number, and says so at its line", () => {
    const screen = mount({ answers: ["A"], selfReported: [{ ...RENT, unit: "" }] });
    screen.next();
    expect(screen.onNext).not.toHaveBeenCalled();
    expect(screen.focused()).toBe("Remove number 1");
    expect(screen.has(({ props }) => String(props.children).startsWith("Still to fill in: unit."))).toBe(true);
  });

  it("clears what it said once fixed, and waits for the next press with the rest", () => {
    const screen = mount({ questions: ["1?", "2?"] });
    screen.next();
    screen.fill("answer-1", "A");
    expect(screen.words("answer-1")).toBeUndefined();
    expect(screen.words("answer-2")).toBeUndefined();
    screen.next();
    expect(screen.focused()).toBe("answer-2");
    screen.press("Remove question 2");
    screen.next();
    expect(screen.onNext).toHaveBeenCalledTimes(1);
  });
});

describe("the numbers already added", () => {
  const both = { metricIds: ["us-gasoline-regular"], selfReported: [RENT] };

  it("shows no list without one", () => {
    expect(mount().html()).not.toContain(WRITE_COPY.numbersLabel);
  });

  it("shows one line each, after the panels, with the source in another tab", () => {
    const html = mount(both).html();
    const list = tag(html, /<ul.*<\/ul>/);
    expect(text(list).split("\n").filter(Boolean)).toEqual([
      "Regular gasoline, 2.22 USD per gallon · Week of 21 Dec 2026 · U.S.",
      "Source: U.S. EIA",
      "Remove",
      "My rent, 9400 kr per month · 24 Dec 2026 · Gothenburg · self-reported",
      "Remove",
    ]);
    expect(tag(list, /<a [^>]*>/)).toContain('href="https://example.invalid/figure-source"');
    expect(tag(list, /<a [^>]*>/)).toMatch(/target="_blank".*rel="noopener noreferrer"|rel="noopener noreferrer".*target="_blank"/);
    expect(html.indexOf("<ul")).toBeGreaterThan(html.indexOf("<textarea"));
  });

  it("removes each, and moves to the next line or to the add button", () => {
    const screen = mount(both);
    screen.press("Remove number 1");
    expect(screen.draft().metricIds).toEqual([]);
    expect(screen.focused()).toBe("Remove number 1");
    expect(screen.status()).toBe("Number 1 removed.");
    screen.press("Remove number 1");
    expect(screen.draft().selfReported).toEqual([]);
    expect(screen.focused()).toBe("Add a number from today");
  });
});
