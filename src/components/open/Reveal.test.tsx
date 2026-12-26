import { readFileSync } from "node:fs";

import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReact(
    await original<typeof ReactModule>(),
  ),
);

vi.mock("@/components/wax/BrokenWax", () => ({
  BrokenWax: (props: { wax?: string | null; size: number }) => (
    <span data-wax="broken" data-wax-colour={props.wax ?? ""} data-size={props.size} />
  ),
}));

const useFigures = vi.fn(() => ({ status: "loading" }));
vi.mock("@/components/reveal/figures-api", () => ({
  useFigures: () => useFigures(),
}));

import type { Opened } from "@/components/reveal/opening-machine";
import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { runScreen } from "@/components/write/fake-hooks.test-data";
import type { RecallRecordV2 } from "@/lib/recall";

import { OPEN_COPY } from "./copy";
import { answerSize, LONG_ANSWER, Reveal, RevealBody, type RevealProps } from "./Reveal";

const HASH = "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334";
const SEALED_AT = "2025-12-20T10:00:00.000Z";
const ZONE = "Europe/Stockholm";
const LETTER_TEXT = "Dear nobody,\nthe kitchen is still unfinished.\n\nMore later.";
const LETTER_NAME = "The move north";
const QUESTIONS = [
  "What am I most afraid of about this move?",
  "What will I miss first?",
  "Who do I call most?",
];
const SEALED = ["Being bad at the job.", "The long winters.", "Missing my sister."];
const REMEMBERED = ["Losing the choir.", "The sea.", "My brother."];

type Payload = Opened["payload"];

function textPayload(
  count: number,
  options: { format?: 1 | 2 | 3; name?: string } = {},
): Payload {
  const format = options.format ?? 3;
  const name = "name" in options ? options.name : LETTER_NAME;
  return {
    letter_text: LETTER_TEXT,
    ...(format === 3 && name !== undefined ? { name } : {}),
    written_as_of: "2025-12-20",
    metrics: [],
    figures: [],
    recall_questions: QUESTIONS.slice(0, count).map((text, i) => ({
      id: `a${i + 1}`,
      answer_type: "text",
      text,
      ...(format === 1 ? {} : { sealed_answer: SEALED[i] }),
    })),
  } as unknown as Payload;
}

function record(values: (string | null)[]): RecallRecordV2 {
  return {
    version: 2,
    answers: values.map((value, i) =>
      value === null
        ? { question_id: `a${i + 1}`, kind: "no_answer" }
        : { question_id: `a${i + 1}`, kind: "text", value },
    ),
  } as unknown as RecallRecordV2;
}

const opened = (payload: Payload): Opened =>
  ({
    letterId: "AAAAAAAAAAAAAAAAAAAAAA",
    header: { sealedAt: SEALED_AT, opensAt: "2026-12-20T00:00:00.000Z" },
    payload,
    openingKey: {} as CryptoKey,
    envelopeHash: HASH,
  }) as Opened;

function html(payload: Payload, rec: RecallRecordV2, over: Partial<RevealProps> = {}) {
  return renderToStaticMarkup(
    <Reveal opened={opened(payload)} record={rec} timeZone={ZONE} wax="blue" {...over} />,
  );
}

const text = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** The class attribute of every answer, in order. */
const answerClasses = (markup: string) =>
  [...markup.matchAll(/<p class="([^"]*)" data-answer="(remembered|wrote)"/g)].map((m) => ({
    side: m[2],
    className: m[1],
  }));

describe("Reveal with one question", () => {
  const markup = html(textPayload(1), record([REMEMBERED[0]!]));

  it("has the hooks tools/qa reads", () => {
    expect(markup.match(/data-look="22"/g)).toHaveLength(1);
    expect(markup).toContain('data-screen="reveal"');
    expect(markup).not.toContain("data-fits");
  });

  it("has exactly one h1, the name, and at most one data-primary", () => {
    expect(markup.match(/<h1/g)).toHaveLength(1);
    expect(markup).toMatch(new RegExp(`<h1[^>]*>${LETTER_NAME}</h1>`));
    expect((markup.match(/data-primary/g) ?? []).length).toBeLessThanOrEqual(1);
    expect(markup).toMatch(/<button[^>]*data-primary=""[^>]*>Save a copy<\/button>/);
    expect(markup).toMatch(/<a[^>]*href="\/seal"[^>]*>Write another<\/a>/);
  });

  it("puts the name above the question, then remembered, the broken wax and wrote", () => {
    const at = (s: string) => markup.indexOf(s);
    expect(at(LETTER_NAME)).toBeLessThan(at(QUESTIONS[0]!));
    expect(at(QUESTIONS[0]!)).toBeLessThan(at(OPEN_COPY.youRemembered));
    expect(at(OPEN_COPY.youRemembered)).toBeLessThan(at('data-wax="broken"'));
    expect(at('data-wax="broken"')).toBeLessThan(at(OPEN_COPY.youWrote));
    expect(at(REMEMBERED[0]!)).toBeLessThan(at(SEALED[0]!));
    expect(markup.match(/data-wax="broken"/g)).toHaveLength(1);
    expect(markup).toContain('data-wax-colour="blue"');
  });

  it("gives both answers the same class", () => {
    const classes = answerClasses(markup);
    expect(classes.map((c) => c.side)).toEqual(["remembered", "wrote"]);
    expect(classes[0]!.className).toBe(classes[1]!.className);
  });

  it("then shows the letter line and the letter, line breaks kept", () => {
    const words = text(markup);
    expect(words).toContain("The letter, 20 December 2025. Unchanged since it was sealed.");
    expect(markup).toContain(LETTER_TEXT);
    expect(markup.indexOf(SEALED[0]!)).toBeLessThan(markup.indexOf("The letter, "));
  });
});

describe("Reveal with three questions", () => {
  const markup = html(textPayload(3), record(REMEMBERED));

  it("shows every question once, with one wax only on the first", () => {
    for (const q of QUESTIONS) expect(markup.split(q)).toHaveLength(2);
    expect(markup.match(/data-wax="broken"/g)).toHaveLength(1);
    expect(markup.indexOf('data-wax="broken"')).toBeLessThan(markup.indexOf(QUESTIONS[1]!));
    expect(markup.match(/data-pair=""/g)).toHaveLength(3);
  });

  it("gives every pair both texts with the same class", () => {
    const classes = answerClasses(markup);
    expect(classes).toHaveLength(6);
    for (let i = 0; i < 6; i += 2) {
      expect(classes[i]!.className).toBe(classes[i + 1]!.className);
    }
    expect(markup.match(/<h1/g)).toHaveLength(1);
  });
});

describe("Reveal across seal formats", () => {
  it("format 1 has no sealed answer: 'You remembered' alone", () => {
    const markup = html(textPayload(2, { format: 1 }), record(REMEMBERED.slice(0, 2)));
    expect(markup).not.toContain(OPEN_COPY.youWrote);
    expect(markup.match(/You remembered/g)).toHaveLength(2);
    expect(markup.match(/data-wax="broken"/g)).toHaveLength(1);
    expect(markup.match(/<h1[^>]*>Your letter<\/h1>/g)).toHaveLength(1);
  });

  it("format 2 with sealed answers shows both sides", () => {
    const markup = html(textPayload(1, { format: 2 }), record([REMEMBERED[0]!]));
    expect(markup).toContain(OPEN_COPY.youWrote);
    expect(markup).toContain(SEALED[0]);
    expect(markup).toMatch(/<h1[^>]*>Your letter<\/h1>/);
  });

  it("format 3 without a name falls back to 'Your letter'", () => {
    const markup = html(textPayload(1, { name: undefined }), record([REMEMBERED[0]!]));
    expect(markup).toMatch(/<h1[^>]*>Your letter<\/h1>/);
  });

  it("a letter with no questions still shows the broken wax and the letter", () => {
    const markup = html(textPayload(0), record([]));
    expect(markup.match(/data-wax="broken"/g)).toHaveLength(1);
    expect(markup).not.toContain(OPEN_COPY.youRemembered);
    expect(markup).toContain(LETTER_TEXT);
  });
});

describe("Reveal answers", () => {
  it("a long answer on one side puts both sides in the long class", () => {
    const long = "a".repeat(LONG_ANSWER + 1);
    const markup = html(textPayload(1), record([long]));
    const classes = answerClasses(markup);
    expect(classes[0]!.className).toBe(classes[1]!.className);
    const short = answerClasses(html(textPayload(1), record(["short"])));
    expect(classes[0]!.className).not.toBe(short[0]!.className);
    expect(answerSize(long, "short")).toBe("long");
    expect(answerSize("short", long)).toBe("long");
    expect(answerSize("a".repeat(LONG_ANSWER), "short")).toBe("normal");
  });

  it("'I don't remember' shows as those words, in the answer class", () => {
    const markup = html(textPayload(1), record([null]));
    expect(markup).toMatch(/data-answer="remembered"[^>]*>I don&#x27;t remember<\/p>/);
    const classes = answerClasses(markup);
    expect(classes[0]!.className).toBe(classes[1]!.className);
  });
});

describe("Reveal letter line", () => {
  it("hides 'Unchanged' until the hash check has passed", () => {
    const markup = html(textPayload(1), record(["x"]), { hashVerified: false });
    expect(text(markup)).toContain("The letter, 20 December 2025.");
    expect(markup).not.toContain("Unchanged");
    const passed = html(textPayload(1), record(["x"]), { hashVerified: true });
    expect(passed).toContain("Unchanged since it was sealed.");
  });

  it("keeps a 5,000 character letter with its line breaks", () => {
    const line = "word ".repeat(19) + "end\n";
    const letter = line.repeat(Math.floor(5000 / line.length)).padEnd(5000, "x");
    expect(letter).toHaveLength(5000);
    const payload = { ...textPayload(1), letter_text: letter } as Payload;
    const markup = html(payload, record(["x"]));
    expect(markup).toContain(letter);
    const css = readFileSync(new URL("./Reveal.module.css", import.meta.url), "utf8");
    const block = css.match(/\.letterText \{[^}]*\}/)?.[0] ?? "";
    expect(block).toContain("white-space: pre-wrap");
    expect(block).toContain("overflow-wrap: anywhere");
    expect(css).toMatch(/\.letter \{[^}]*max-width: 720px/);
  });
});

describe("Reveal figures and actions", () => {
  const figurePayload = {
    ...textPayload(1),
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
  } as unknown as Payload;

  const ownPayload = {
    ...textPayload(1),
    metrics: [
      {
        id: "own1",
        display_name: "My rent",
        unit: "SEK per month",
        region: "My flat",
        source: "self-reported",
        series_id: "self-reported",
      },
    ],
    figures: [
      {
        kind: "self-reported",
        metric_id: "own1",
        value: "1234",
        unit: "SEK per month",
        region: "My flat",
        period: "2025-12",
        source: "self-reported",
        series_id: "self-reported",
        retrieved_at: "2025-12-20T09:00:00Z",
      },
    ],
  } as unknown as Payload;

  /** The text after the given marker, tags removed. */
  const after = (markup: string, marker: string) =>
    text(markup.slice(markup.indexOf(marker) + marker.length));

  it("with figures: questions, the letter, the table, then the actions", () => {
    useFigures.mockClear();
    const markup = html(figurePayload, record(["x"]));
    expect(useFigures).toHaveBeenCalled();
    const at = (s: string) => markup.indexOf(s);
    expect(at(QUESTIONS[0]!)).toBeLessThan(at(LETTER_TEXT));
    expect(at(LETTER_TEXT)).toBeLessThan(at("data-figures-heading"));
    expect(at("data-figures-heading")).toBeLessThan(at(OPEN_COPY.saveCopy));
    expect(at(OPEN_COPY.saveCopy)).toBeLessThan(at(OPEN_COPY.writeAnother));
    expect(markup.match(/data-figure-row=""/g)).toHaveLength(1);
    expect(markup).toContain(OPEN_COPY.yourNumbers);
    expect(markup).not.toContain("data-figures-then-now");
    expect((markup.match(/data-primary/g) ?? []).length).toBeLessThanOrEqual(1);
    // Nothing comes after the actions: the page ends cleanly after the table.
    expect(after(markup, OPEN_COPY.writeAnother)).toBe("");
  });

  it("without figures: no numbers section and no figures fetch", () => {
    useFigures.mockClear();
    const markup = html(textPayload(1), record(["x"]));
    expect(useFigures).not.toHaveBeenCalled();
    expect(markup).not.toContain("data-figures-heading");
    expect(markup).not.toContain(OPEN_COPY.yourNumbers);
    expect(markup).not.toMatch(/<table/);
    expect(markup.indexOf(LETTER_TEXT)).toBeLessThan(markup.indexOf(OPEN_COPY.saveCopy));
    expect(after(markup, OPEN_COPY.writeAnother)).toBe("");
  });

  it("with only self-reported numbers: the table, 'Only you know', no fetch", () => {
    useFigures.mockClear();
    const markup = html(ownPayload, record(["x"]));
    expect(useFigures).not.toHaveBeenCalled();
    expect(markup.match(/data-figure-row=""/g)).toHaveLength(1);
    expect(markup).toContain('data-kind="own"');
    expect(markup).toContain(OPEN_COPY.onlyYouKnow);
    expect(markup).toContain("My rent");
    expect(markup.indexOf(LETTER_TEXT)).toBeLessThan(markup.indexOf("data-figures-heading"));
    expect(markup.indexOf("data-figures-heading")).toBeLessThan(
      markup.indexOf(OPEN_COPY.saveCopy),
    );
  });

  it("'Save a copy' passes the letter, the record and the zone to saveCopy", () => {
    const onSaveCopy = vi.fn();
    const rec = record(["x"]);
    const screen = runScreen(
      () =>
        RevealBody({
          opened: opened(textPayload(1)),
          record: rec,
          timeZone: ZONE,
          onSaveCopy,
          figures: null,
        }),
      [Page, Button, Header],
    );
    screen.press(OPEN_COPY.saveCopy);
    expect(onSaveCopy).toHaveBeenCalledTimes(1);
    expect(onSaveCopy).toHaveBeenCalledWith(
      expect.objectContaining({
        record: rec,
        envelopeHash: HASH,
        timeZone: ZONE,
        header: { sealedAt: SEALED_AT, opensAt: "2026-12-20T00:00:00.000Z" },
      }),
    );
  });
});

describe("Reveal words", () => {
  it("uses no grading or comparing words", () => {
    const words = text(html(textPayload(3), record(REMEMBERED))).toLowerCase();
    for (const banned of [
      "right",
      "wrong",
      "correct",
      "accurate",
      "close",
      "near",
      "off by",
      "caught",
      "misremember",
      "same as",
      "differ",
      "match",
      "score",
    ]) {
      expect(words).not.toContain(banned);
    }
  });
});
