import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OCCASIONS } from "@/components/live/occasions";
import { INITIAL_WRITE_DRAFT, type WriteDraft } from "@/components/live/write-draft";

import { WRITE_COPY } from "./copy";
import { LetterField } from "./LetterField";
import { INITIAL_PROMPT_MEMORY, type LetterProblem } from "./letter-rules";
import { LetterScreen } from "./LetterScreen";
import { leavingFor } from "./leaving.test-data";

const nothing = () => {};

const screen = (over: Partial<WriteDraft> = {}, open = false) =>
  renderToStaticMarkup(
    <LetterScreen
      draft={{ ...INITIAL_WRITE_DRAFT, ...over }}
      onDraftChange={nothing}
      promptMemory={INITIAL_PROMPT_MEMORY}
      onPromptMemoryChange={nothing}
      leaving={leavingFor(open)}
      onNext={nothing}
    />,
  );

const letterField = (text: string, problem: LetterProblem | null) =>
  renderToStaticMarkup(<LetterField id="x" text={text} problem={problem} onChange={nothing} />);

const tag = (html: string, pattern: RegExp) => pattern.exec(html)?.[0] ?? "";

describe("LetterScreen", () => {
  const html = screen();

  it("sets the hooks tools/qa reads", () => {
    expect(html.match(/data-look="22"/g)).toHaveLength(1);
    expect(html).toContain('data-screen="letter"');
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*data-primary=""[^>]*>Next<\/button>/);
  });

  it("has one h1, with the labelled name field in it", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    const heading = tag(html, /<h1.*<\/h1>/);
    const input = tag(heading, /<input[^>]*>/);
    expect(input).toContain('name="letter-name"');
    expect(input).toContain('autoComplete="off"');
    expect(input).toContain(`placeholder="${WRITE_COPY.nameLabel}"`);
    expect(input).not.toMatch(/maxlength/i);
    const id = /id="([^"]+)"/.exec(input)?.[1];
    expect(heading).toContain(`<label for="${id}"`);
    expect(heading).toContain(`>${WRITE_COPY.nameLabel}</label>`);
    expect(heading).not.toContain("<div");
  });

  it("has the letter field, named and without a limit of its own", () => {
    const area = tag(html, /<textarea[^>]*>/);
    expect(area).toContain('name="letter"');
    expect(area).toContain(`aria-label="${WRITE_COPY.stepLetter}"`);
    expect(area).toContain('autoComplete="off"');
    expect(area).toContain(`placeholder="${WRITE_COPY.letterPlaceholder}"`);
    expect(area).not.toMatch(/maxlength/i);
  });

  it("shows the draft it is given", () => {
    const filled = screen({ name: "My year", text: "Hello" });
    expect(filled).toContain('value="My year"');
    expect(filled).toMatch(/<textarea[^>]*>Hello<\/textarea>/);
  });

  it("has the wordmark and Leave in the header, and a closed dialog", () => {
    const header = tag(screen({ text: "Hello" }), /<header.*<\/header>/);
    expect(header).toMatch(/<a [^>]*href="\/"[^>]*>Efterhand<\/a>/);
    expect(header).toMatch(/<button[^>]*>Leave<\/button>/);
    expect(header.match(/<a |<button/g)).toHaveLength(2);
    expect(html).toMatch(/<dialog class="[^"]*"><\/dialog>/);
  });

  it("shows the dialog its parent opens", () => {
    const open = tag(screen({}, true), /<dialog.*<\/dialog>/);
    for (const words of [WRITE_COPY.leaveTitle, WRITE_COPY.leaveBody, WRITE_COPY.keepWriting]) {
      expect(open).toContain(words);
    }
  });

  it("marks Letter as the current step", () => {
    expect([...html.matchAll(/<li[^>]*aria-current="step"[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(["Letter"]);
    expect(html.match(/aria-current/g)).toHaveLength(1);
  });

  it("starts with the five prompts closed, tied to their button", () => {
    const button = tag(html, /<button[^>]*aria-expanded[^>]*>[^<]*/);
    expect(button).toContain('aria-expanded="false"');
    expect(button).toContain(WRITE_COPY.prompt);
    const id = /aria-controls="([^"]+)"/.exec(button)?.[1];
    const list = tag(html, /<ul.*?<\/ul>/);
    expect(list).toContain(`id="${id}"`);
    expect(tag(list, /<ul[^>]*>/)).toContain('hidden=""');
    expect([...list.matchAll(/<button[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(
      OCCASIONS.map(({ label }) => label),
    );
    expect(html.indexOf("<ul")).toBeLessThan(html.indexOf("<ol"));
  });

  it.each(["", "a".repeat(5001)])("shows no problem before the first try (case %#)", (text) => {
    const first = screen({ text });
    expect(first).not.toContain("aria-invalid");
    expect(first).not.toContain(WRITE_COPY.letterEmpty);
    expect(first).not.toContain(WRITE_COPY.letterTooLong);
  });
});

describe("LetterField", () => {
  it.each([
    ["letter_empty", "", WRITE_COPY.letterEmpty, "x-problem"],
    ["letter_too_long", "a".repeat(5001), WRITE_COPY.letterTooLong, "x-problem x-count"],
  ] as const)("shows %s and ties it to the field", (problem, text, words, describedBy) => {
    const html = letterField(text, problem);
    const area = tag(html, /<textarea[^>]*>/);
    expect(area).toContain('aria-invalid="true"');
    expect(area).toContain(`aria-describedby="${describedBy}"`);
    expect(html).toMatch(/<p id="x-problem"/);
    expect(html).toContain(renderToStaticMarkup(<>{words}</>));
  });

  it("shows the count from 4,500 characters and ties it to the field", () => {
    const below = letterField("a".repeat(4499), null);
    expect(below).not.toContain("aria-describedby");
    expect(below).not.toContain("of 5,000");
    const from = letterField("a".repeat(4500), null);
    expect(tag(from, /<textarea[^>]*>/)).toContain('aria-describedby="x-count"');
    expect(from).toMatch(/<p id="x-count"[^>]*>4,500 of 5,000 characters<\/p>/);
  });

  it("keeps text over the limit", () => {
    expect(letterField("a".repeat(5001), null)).toContain(`>${"a".repeat(5001)}</textarea>`);
  });
});

describe("LetterScreen styles", () => {
  const read = (path: string) =>
    readFileSync(join(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const css = read("src/components/write/LetterScreen.module.css");
  /** The bodies of every rule with this selector in its list, joined. */
  const rule = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, list = ""]) => list.split(",").some((one) => one.trim() === selector))
      .map(([, , body]) => body)
      .join("");

  it("uses the new look's tokens only, and the caret colour only for the caret", () => {
    const tokens = /\[data-look="22"\] \{([^}]*)\}/.exec(read("src/app/globals.css"))?.[1] ?? "";
    for (const [, token] of css.matchAll(/var\((--[\w-]+)/g)) expect(tokens).toContain(`${token}:`);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    expect(css.replace("caret-color: var(--caret);", "")).not.toContain("--caret");
  });

  it("sets the letter as design.md does", () => {
    for (const line of [
      "font-size: clamp(23px, 2.5vw, 31px);",
      "font-weight: 400;",
      "line-height: 1.48;",
      "letter-spacing: -0.01em;",
      "color: var(--ink);",
      "caret-color: var(--caret);",
      "border: 0;",
      "overflow: hidden;",
      "resize: none;",
    ]) {
      expect(rule(".letter")).toContain(line);
    }
  });

  it("draws the focus outline on both fields", () => {
    for (const name of [".name", ".letter"]) {
      expect(rule(`${name}:focus-visible`)).toContain("outline: 2px solid var(--focus);");
    }
  });

  it("has no text under 16 px, a tall enough name field, and no motion", () => {
    for (const [, size = ""] of css.matchAll(/font-size:\s*(?:clamp\()?([^;,]+)/g)) {
      expect(parseFloat(size) * (size.endsWith("rem") ? 16 : 1)).toBeGreaterThanOrEqual(16);
    }
    expect(rule(".name")).toContain("min-height: 54px;");
    expect(css).not.toMatch(/transition|animation|nowrap/);
  });

  it("shows that a name longer than its line goes on", () => {
    expect(rule(".name")).toContain("text-overflow: ellipsis;");
  });

  it("keeps the caret clear of the bottom bar, and closed prompts hidden", () => {
    expect(css).toMatch(/:root:has\(\.letter\) \{\s*scroll-padding-bottom: \d+px;/);
    expect(rule(".prompts[hidden]")).toContain("display: none;");
  });
});
