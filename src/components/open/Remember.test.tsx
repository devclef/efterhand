import { readFileSync } from "node:fs";

import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReact(
    await original<typeof ReactModule>(),
  ),
);

const focusCalls: unknown[] = [];
vi.mock("./heading-focus", () => ({
  focusHeading: (target: unknown) => void focusCalls.push(target),
}));

vi.mock("@/components/wax/Wax", () => ({
  Wax: (props: { state: string; wax?: string | null }) => (
    <span data-wax={props.state} data-wax-colour={props.wax ?? ""} />
  ),
}));

import { collectStrings, toneProblems } from "@/components/copy-tone";
import type { Opened } from "@/components/reveal/opening-machine";
import { Button } from "@/components/shell/Button";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { runScreen, type Element } from "@/components/write/fake-hooks.test-data";
import type { Draft } from "@/lib/recall";

import { OPEN_COPY } from "./copy";
import { leadSentences, Remember, type RememberProps } from "./Remember";
import { agoText } from "./remember-words";

const HASH = "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334";
const SEALED_AT = "2025-12-20T10:00:00.000Z";
const NOW = Date.parse("2026-12-25T10:00:00.000Z");
const ZONE = "Europe/Stockholm";

const LETTER_TEXT = "Dear nobody, the kitchen is still unfinished.";
const LETTER_NAME = "The move north";
const SEALED_ANSWERS = ["Being bad at the job.", "The long winters.", "Missing my sister."];
const QUESTIONS = [
  "What am I most afraid of about this move?",
  "What will I miss first?",
  "Who do I call most?",
];
const NUMBER_QUESTION = "What do you think a gallon of gas cost then?";

type Payload = Opened["payload"];

function textPayload(count: number): Payload {
  return {
    letter_text: LETTER_TEXT,
    name: LETTER_NAME,
    written_as_of: "2025-12-20",
    metrics: [],
    figures: [],
    recall_questions: QUESTIONS.slice(0, count).map((text, i) => ({
      id: `a${i + 1}`,
      answer_type: "text",
      text,
      sealed_answer: SEALED_ANSWERS[i],
    })),
  } as unknown as Payload;
}

const numberPayload = {
  letter_text: LETTER_TEXT,
  written_as_of: "2025-12-20",
  metrics: [
    {
      id: "m1",
      display_name: "Regular gasoline",
      unit: "USD per gallon",
      region: "U.S. city average",
      source: "U.S. EIA",
      series_id: "TEST_SERIES",
    },
  ],
  figures: [
    {
      kind: "official",
      metric_id: "m1",
      value: "9.876",
      unit: "USD per gallon",
      region: "U.S. city average",
      period: "2025-12",
      source: "U.S. EIA",
      series_id: "TEST_SERIES",
      source_url: "https://example.test/series",
      retrieved_at: "2025-12-20T09:00:00Z",
    },
  ],
  recall_questions: [{ id: "q1", answer_type: "number", text: NUMBER_QUESTION, metric_id: "m1" }],
} as unknown as Payload;

const opened = (payload: Payload): Opened =>
  ({
    letterId: "AAAAAAAAAAAAAAAAAAAAAA",
    header: { sealedAt: SEALED_AT, opensAt: "2026-12-20T00:00:00.000Z" },
    payload,
    openingKey: {} as CryptoKey,
    envelopeHash: HASH,
  }) as Opened;

function props(payload: Payload, over: Partial<RememberProps> = {}): RememberProps {
  return {
    opened: opened(payload),
    drafts: {},
    invalid: [],
    submitting: false,
    onEdit: () => {},
    onToggleNoAnswer: () => {},
    onSubmit: () => {},
    writtenOn: { sealedAt: SEALED_AT, timeZone: ZONE },
    wax: "blue",
    nowMs: () => NOW,
    ...over,
  };
}

const html = (payload: Payload, over: Partial<RememberProps> = {}) =>
  renderToStaticMarkup(<Remember {...props(payload, over)} />);

const text = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** Runs the screen with a parent that keeps the drafts, as the reducer does. */
function mount(payload: Payload, over: Partial<RememberProps> = {}) {
  let drafts: Record<string, Draft> = {};
  let invalid: string[] = [];
  const onSubmit = vi.fn();
  const edit = (id: string, change: Partial<Draft>) => {
    drafts = { ...drafts, [id]: { ...(drafts[id] ?? { text: "", noAnswer: false }), ...change } };
    running.render();
  };
  const Screen = Remember as (p: RememberProps) => ReactModule.ReactNode;
  const running = runScreen(
    () =>
      Screen(
        props(payload, {
          drafts,
          invalid,
          onEdit: (id, t) => edit(id, { text: t }),
          onToggleNoAnswer: (id, noAnswer) => edit(id, { noAnswer }),
          onSubmit,
          ...over,
        }),
      ),
    [Page, Button, TextButton],
  );
  const heading = () =>
    (
      running.find("h1", ({ type }) => type === "h1").children as Element
    ).props.children;
  const count = () =>
    running.find("count", ({ props: p }) => p["aria-live"] === "polite").children;
  const setInvalid = (ids: string[]) => {
    invalid = ids;
    running.render();
  };
  return { ...running, drafts: () => drafts, onSubmit, heading, count, setInvalid };
}

beforeEach(() => {
  focusCalls.length = 0;
});

describe("Remember with one question", () => {
  const markup = html(textPayload(1));

  it("is a new-look screen with the hooks tools/qa reads", () => {
    expect(markup.match(/data-look="22"/g)).toHaveLength(1);
    expect(markup).toContain('data-screen="remember"');
    expect(markup).toContain("data-fits");
    expect(markup.match(/data-primary/g)).toHaveLength(1);
    expect(markup).toMatch(/<button[^>]*data-primary=""[^>]*>Break the seal<\/button>/);
    expect(markup.match(/name="remember"/g)).toHaveLength(1);
  });

  it("shows the whole wax, the lead, the question as the only h1 and the line under it", () => {
    expect(markup).toContain('data-wax="sealed"');
    expect(markup).toContain('data-wax-colour="blue"');
    expect(markup.match(/<h1/g)).toHaveLength(1);
    const words = text(markup);
    expect(words).toContain(OPEN_COPY.stillUnbroken);
    expect(words).toContain(`${QUESTIONS[0]} What did you answer, a year ago?`);
    expect(markup).toMatch(/<textarea[^>]*name="remember"/);
    expect(words).toContain("I don't remember");
    expect(words).not.toContain(OPEN_COPY.next);
    expect(words).not.toContain(OPEN_COPY.back);
    expect(words).not.toMatch(/\d of \d/);
  });

  it("puts each sentence of the lead on its own line, as in remember.png", () => {
    expect(leadSentences(OPEN_COPY.stillUnbroken)).toEqual([
      "Still unbroken.",
      "Say what you remember first.",
    ]);
    const lead = markup.match(/<p class="[^"]*lead[^"]*">(.*?)<\/p>/)?.[1] ?? "";
    expect(lead.match(/<span class="[^"]*leadLine[^"]*">/g)).toHaveLength(2);
    expect(text(lead)).toBe(OPEN_COPY.stillUnbroken);
    const css = readFileSync(new URL("./Remember.module.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.leadLine\s*\{\s*display:\s*block;/);
  });

  it("shows red wax for a letter with no colour", () => {
    expect(html(textPayload(1), { wax: null })).toContain('data-wax-colour="red"');
  });

  it("breaks the seal with a normal press once there is an answer", () => {
    const screen = mount(textPayload(1));
    screen.press(OPEN_COPY.breakTheSeal);
    expect(screen.onSubmit).not.toHaveBeenCalled();
    expect(screen.has(({ props: p }) => p.children === OPEN_COPY.writeOrDontRemember)).toBe(true);
    screen.fill("remember", "Being bad at the job, I think.");
    expect(screen.drafts().a1.text).toBe("Being bad at the job, I think.");
    screen.press(OPEN_COPY.breakTheSeal);
    expect(screen.onSubmit).toHaveBeenCalledTimes(1);
  });

  it("takes I don't remember as an answer", () => {
    const screen = mount(textPayload(1));
    screen.press(OPEN_COPY.dontRemember);
    expect(screen.drafts().a1.noAnswer).toBe(true);
    screen.press(OPEN_COPY.breakTheSeal);
    expect(screen.onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("Remember with three questions", () => {
  it("counts, moves on with Next and back with Back", () => {
    const screen = mount(textPayload(3));
    expect(screen.count()).toBe("1 of 3");
    expect(screen.has(({ props: p }) => p.children === OPEN_COPY.back)).toBe(false);
    screen.fill("remember", "One");
    screen.press(OPEN_COPY.next);
    expect(screen.heading()).toBe(QUESTIONS[1]);
    expect(screen.count()).toBe("2 of 3");
    screen.press(OPEN_COPY.back);
    expect(screen.heading()).toBe(QUESTIONS[0]);
    screen.press(OPEN_COPY.next);
    screen.press(OPEN_COPY.dontRemember);
    screen.press(OPEN_COPY.next);
    expect(screen.count()).toBe("3 of 3");
    expect(screen.has(({ props: p }) => p.children === OPEN_COPY.next)).toBe(false);
    expect(screen.has(({ props: p }) => p["data-primary"] === "" && p.children === OPEN_COPY.breakTheSeal)).toBe(true);
    screen.fill("remember", "Three");
    screen.press(OPEN_COPY.breakTheSeal);
    expect(screen.onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.drafts()).toEqual({
      a1: { text: "One", noAnswer: false },
      a2: { text: "", noAnswer: true },
      a3: { text: "Three", noAnswer: false },
    });
  });

  it("announces the count in a polite live region", () => {
    const markup = html(textPayload(3));
    expect(markup).toMatch(/<p[^>]*aria-live="polite"[^>]*>1 of 3<\/p>/);
  });

  it("moves focus to the heading when the question changes", () => {
    const screen = mount(textPayload(3));
    const atStart = focusCalls.length;
    screen.fill("remember", "One");
    expect(focusCalls.length).toBe(atStart);
    screen.press(OPEN_COPY.next);
    expect(focusCalls.length).toBe(atStart + 1);
    screen.press(OPEN_COPY.back);
    expect(focusCalls.length).toBe(atStart + 2);
  });

  it("keeps each question's answer and labels the field by its own question", () => {
    const screen = mount(textPayload(2));
    const field = () => screen.find("field", ({ props: p }) => p.name === "remember");
    screen.fill("remember", "One");
    screen.press(OPEN_COPY.next);
    expect(field().value).toBe("");
    expect(field()["aria-labelledby"]).toBe("remember-a2-heading");
    expect(field()["aria-describedby"]).toBe("remember-a2-line");
    screen.press(OPEN_COPY.back);
    expect(field().value).toBe("One");
    expect(field()["aria-labelledby"]).toBe("remember-a1-heading");
  });

  it("goes to the first question that did not validate", () => {
    const screen = mount(textPayload(2));
    screen.fill("remember", "One");
    screen.press(OPEN_COPY.next);
    screen.fill("remember", "Two");
    screen.press(OPEN_COPY.breakTheSeal);
    expect(screen.onSubmit).toHaveBeenCalledTimes(1);
    const before = focusCalls.length;
    // The reducer answers the submit with the IDs that did not validate.
    screen.setInvalid(["a1"]);
    expect(screen.heading()).toBe(QUESTIONS[0]);
    expect(focusCalls.length).toBeGreaterThan(before);
  });
});

describe("Remember with a number question", () => {
  const markup = html(numberPayload);

  it("has a one-line field, the unit, the region and period, and No answer", () => {
    expect(markup).toMatch(/<input[^>]*name="remember"[^>]*inputMode="decimal"|<input[^>]*inputmode="decimal"[^>]*name="remember"/i);
    expect(markup).not.toContain("<textarea");
    const words = text(markup);
    expect(words).toContain(NUMBER_QUESTION);
    expect(words).toContain("U.S. city average, Dec 2025");
    expect(words).toContain("USD per gallon");
    expect(words).toContain(OPEN_COPY.noAnswer);
    expect(words).not.toContain("I don't remember");
    expect(words).not.toContain("What did you answer");
  });

  it("shows the region alone when the sealing instant is not a date", () => {
    const words = text(html(numberPayload, { writtenOn: { sealedAt: "not a date", timeZone: ZONE } }));
    expect(words).toContain("U.S. city average");
    expect(words).not.toContain("U.S. city average,");
    expect(words).not.toContain("Invalid");
  });

  it("names the sealing month, never the sealed figure's period or value", () => {
    const july = {
      ...numberPayload,
      figures: numberPayload.figures.map((figure) => ({ ...figure, period: "2025-07" })),
    } as unknown as Payload;
    const words = text(html(july));
    expect(words).toContain("U.S. city average, Dec 2025");
    expect(words).not.toContain("Jul 2025");
    expect(words).not.toContain("2025-07");
    expect(words).not.toContain("9.876");
    expect(words).not.toContain("U.S. EIA");
  });

  it("has no recall scale, hint or sample answer", () => {
    expect(markup).not.toMatch(/type="range"|role="slider"|data-recall-scale|placeholder=/);
    expect(markup).not.toContain("9.876");
    expect(markup).not.toContain("9.88");
  });

  it("asks for a number or No answer before breaking the seal", () => {
    const screen = mount(numberPayload);
    screen.press(OPEN_COPY.breakTheSeal);
    expect(screen.onSubmit).not.toHaveBeenCalled();
    expect(screen.has(({ props: p }) => p.children === OPEN_COPY.numberOrNoAnswer)).toBe(true);
    screen.fill("remember", "3.50");
    expect(screen.drafts().q1.text).toBe("3.50");
    screen.press(OPEN_COPY.breakTheSeal);
    expect(screen.onSubmit).toHaveBeenCalledTimes(1);
  });

  it("takes No answer", () => {
    const screen = mount(numberPayload);
    screen.press(OPEN_COPY.noAnswer);
    screen.press(OPEN_COPY.breakTheSeal);
    expect(screen.onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.drafts().q1.noAnswer).toBe(true);
  });
});

describe("Remember while storing and after a failure", () => {
  it("says it is recording and disables the controls", () => {
    const markup = html(textPayload(2), { submitting: true });
    expect(text(markup)).toContain(OPEN_COPY.recording);
    expect(markup).toMatch(/<textarea[^>]*disabled=""/);
    for (const button of markup.match(/<button[^>]*>/g) ?? []) {
      expect(button).toContain('disabled=""');
    }
  });

  it("says nothing was revealed, keeps the answer and tries again", () => {
    const drafts = { a1: { text: "Kept answer", noAnswer: false } };
    const markup = html(textPayload(1), { failed: true, drafts });
    expect(text(markup)).toContain(OPEN_COPY.recordFailed);
    expect(markup).toContain("Kept answer");
    expect(markup).toMatch(/<button[^>]*data-primary=""[^>]*>Try again<\/button>/);
    const onSubmit = vi.fn();
    const screen = mount(textPayload(1), { failed: true, onSubmit });
    screen.press(OPEN_COPY.tryAgain);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("Remember keeps what was answered", () => {
  it("marks I don't remember and No answer the same way, and typing clears it", () => {
    const text1 = mount(textPayload(1));
    text1.fill("remember", "Half a thought");
    text1.press(OPEN_COPY.dontRemember);
    const number1 = mount(numberPayload);
    number1.fill("remember", "3.5");
    number1.press(OPEN_COPY.noAnswer);
    // Both are the same mark on the draft, so both become the same no_answer entry.
    expect(text1.drafts().a1.noAnswer).toBe(true);
    expect(number1.drafts().q1.noAnswer).toBe(true);
    const pressed = (screen: ReturnType<typeof mount>, label: string) =>
      screen.find(label, ({ props: p }) => p.children === label)["aria-pressed"];
    expect(pressed(text1, OPEN_COPY.dontRemember)).toBe(true);
    expect(pressed(number1, OPEN_COPY.noAnswer)).toBe(true);
    text1.fill("remember", "Now I do");
    expect(text1.drafts().a1).toEqual({ text: "Now I do", noAnswer: false });
  });

  it("has no hint or sample answer on a text question either", () => {
    for (const markup of [html(textPayload(1)), html(textPayload(3))]) {
      expect(markup).not.toMatch(/type="range"|role="slider"|data-recall-scale|placeholder=/);
    }
  });

  it("after a failed post on the last of three, keeps every answer and only tries again", () => {
    const screen = mount(textPayload(3));
    screen.fill("remember", "One");
    screen.press(OPEN_COPY.next);
    screen.press(OPEN_COPY.dontRemember);
    screen.press(OPEN_COPY.next);
    screen.fill("remember", "Three");
    screen.press(OPEN_COPY.breakTheSeal);
    const kept = screen.drafts();
    const onSubmit = vi.fn();
    const failed = mount(textPayload(3), { failed: true, drafts: kept, onSubmit });
    failed.press(OPEN_COPY.tryAgain);
    failed.press(OPEN_COPY.tryAgain);
    // Try again only stores the same record again: no check, no move, no edit.
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(failed.heading()).toBe(QUESTIONS[0]);
    expect(failed.drafts()).toEqual({});
    expect(kept).toEqual({
      a1: { text: "One", noAnswer: false },
      a2: { text: "", noAnswer: true },
      a3: { text: "Three", noAnswer: false },
    });
    const field = failed.find("field", ({ props: p }) => p.name === "remember");
    expect(field.value).toBe("One");
    expect(field.disabled).toBe(true);
  });
});

describe("what Remember never shows", () => {
  it("leaves out the sealed answers, the letter text and the name", () => {
    for (const markup of [html(textPayload(3)), html(numberPayload), html(textPayload(3), { failed: true })]) {
      for (const secret of [...SEALED_ANSWERS, LETTER_TEXT, LETTER_NAME]) {
        expect(markup).not.toContain(secret);
      }
    }
  });

  it("keeps them out of every question of the walk, while recording and after a failure", () => {
    const shows = (screen: ReturnType<typeof mount>, secret: string) =>
      screen.has(({ props: p }) =>
        Object.values(p).some((value) => typeof value === "string" && value.includes(secret)),
      );
    const check = (screen: ReturnType<typeof mount>) => {
      // The hooks the QA walk reads on every question: the field and the one filled button.
      expect(screen.has(({ props: p }) => p.name === "remember")).toBe(true);
      expect(screen.has(({ props: p }) => p["data-primary"] === "")).toBe(true);
      for (const secret of [...SEALED_ANSWERS, LETTER_TEXT, LETTER_NAME]) {
        expect(shows(screen, secret)).toBe(false);
      }
    };
    const screen = mount(textPayload(3));
    for (const [i, question] of QUESTIONS.entries()) {
      expect(screen.heading()).toBe(question);
      check(screen);
      screen.fill("remember", `Remembered ${i + 1}`);
      screen.press(i < QUESTIONS.length - 1 ? OPEN_COPY.next : OPEN_COPY.breakTheSeal);
    }
    expect(screen.onSubmit).toHaveBeenCalledTimes(1);
    const kept = screen.drafts();
    check(mount(textPayload(3), { drafts: kept, submitting: true }));
    check(mount(textPayload(3), { drafts: kept, failed: true }));
    for (const markup of [
      html(textPayload(3), { drafts: kept, submitting: true }),
      html(textPayload(3), { drafts: kept, failed: true }),
    ]) {
      expect(markup).toContain('data-screen="remember"');
      for (const secret of [...SEALED_ANSWERS, LETTER_TEXT, LETTER_NAME]) {
        expect(markup).not.toContain(secret);
      }
    }
  });

  it("uses the quoted copy, in the calm voice", () => {
    expect(OPEN_COPY.stillUnbroken).toBe("Still unbroken. Say what you remember first.");
    expect(OPEN_COPY.whatDidYouAnswer).toBe("What did you answer, {how long ago}?");
    expect(OPEN_COPY.questionCount).toBe("{n} of {total}");
    expect(OPEN_COPY.recordFailed).toBe(
      "Your answers could not be recorded. Nothing has been revealed yet.",
    );
    const remember = [
      OPEN_COPY.stillUnbroken,
      OPEN_COPY.whatDidYouAnswer,
      OPEN_COPY.whatDidYouAnswerThen,
      OPEN_COPY.next,
      OPEN_COPY.back,
      OPEN_COPY.breakTheSeal,
      OPEN_COPY.dontRemember,
      OPEN_COPY.noAnswer,
      OPEN_COPY.recording,
      OPEN_COPY.recordFailed,
      OPEN_COPY.tryAgain,
      OPEN_COPY.writeOrDontRemember,
      OPEN_COPY.answerTooLong,
      OPEN_COPY.numberOrNoAnswer,
      OPEN_COPY.numberUnreadable,
      OPEN_COPY.readingLegend,
      ...collectStrings(OPEN_COPY.ago),
    ];
    for (const line of remember) expect(toneProblems(line), line).toEqual([]);
  });

  it("styles with spec 22 tokens and no motion", () => {
    const css = readFileSync(new URL("./Remember.module.css", import.meta.url), "utf8");
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/animation|@keyframes/);
    for (const size of css.matchAll(/font-size:\s*([\d.]+)(px|rem)/g)) {
      const px = size[2] === "rem" ? Number(size[1]) * 16 : Number(size[1]);
      expect(px).toBeGreaterThanOrEqual(16);
    }
  });
});

describe("agoText", () => {
  it.each([
    ["2025-12-20T10:00:00Z", "2026-12-25T10:00:00Z", "a year ago"],
    ["2025-09-10T10:00:00Z", "2026-12-25T10:00:00Z", "a year and 3 months ago"],
    ["2026-09-25T10:00:00Z", "2026-12-25T10:00:00Z", "3 months ago"],
    ["2026-12-10T10:00:00Z", "2026-12-25T10:00:00Z", "15 days ago"],
    ["2026-12-25T08:00:00Z", "2026-12-25T10:00:00Z", ""],
    ["not a date", "2026-12-25T10:00:00Z", ""],
  ])("%s to %s is %j", (sealed, now, expected) => {
    expect(agoText(sealed, Date.parse(now), ZONE)).toBe(expected);
  });

  it("falls back to then without a sealing date", () => {
    expect(text(html(textPayload(1), { writtenOn: undefined }))).toContain(
      OPEN_COPY.whatDidYouAnswerThen,
    );
  });
});
