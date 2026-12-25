import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { LIVE_COPY } from "@/components/live/copy";
import { fixtureMetric } from "@/components/live/test-figures.test-data";
import {
  INITIAL_WRITE_DRAFT,
  reduceWriteDraft,
  type SelfReportedRow,
  type WriteDraft,
} from "@/components/live/write-draft";

import { WRITE_COPY } from "./copy";
import { runScreen } from "./fake-hooks.test-data";
import { leavingFor } from "./leaving.test-data";
import { hasAnythingTyped } from "./letter-rules";
import { NumbersScreen, type NumbersScreenProps } from "./NumbersScreen";
import { OfficialFigures } from "./OfficialFigures";
import { OwnNumber } from "./OwnNumber";
import { questionsProblems } from "./questions-rules";
import { FOUR, FOUR_IDS, loadedWith, readyWith } from "./seal-figures.test-data";
import { SourceDetails } from "./SourceDetails";

const DAY = "2026-12-24";
const RENT: SelfReportedRow = {
  name: "My rent",
  value: "9400",
  unit: "kr per month",
  region: "Gothenburg",
  period: DAY,
};

function mount(over: Partial<WriteDraft> = {}, more: Partial<NumbersScreenProps> = {}) {
  let draft: WriteDraft = { ...INITIAL_WRITE_DRAFT, ...over };
  const onDone = vi.fn();
  const props = (): NumbersScreenProps => ({
    draft,
    onDraftChange(event) {
      draft = reduceWriteDraft(draft, event);
      running.render();
    },
    figures: FOUR,
    sealingDay: DAY,
    leaving: leavingFor(),
    onDone,
    ...more,
  });
  // Called as a function, so its hooks are the stand-ins.
  const Screen = NumbersScreen as (props: NumbersScreenProps) => ReactModule.ReactNode;
  const running = runScreen(() => Screen(props()), [OfficialFigures, OwnNumber, SourceDetails]);
  const field = (name: string) => running.find(name, ({ props: its }) => its.name === name);
  return {
    ...running,
    onDone,
    field,
    draft: () => draft,
    tick: (id: string) => running.fill(`figure-${id}`, "on"),
    boxes: () =>
      FOUR_IDS.filter((id) => running.has(({ props: its }) => its.name === `figure-${id}`)),
    done: () => running.press("Done"),
    message: () => running.find("status", ({ props: its }) => its.role === "status").children,
    html: () => renderToStaticMarkup(<NumbersScreen {...props()} />),
  };
}

const tag = (html: string, pattern: RegExp) => pattern.exec(html)?.[0] ?? "";
const words = (html: string) => html.replace(/<[^>]*>/g, "\n").split("\n").filter((part) => part.trim());

describe("the screen", () => {
  const html = mount().html();

  it("sets the hooks tools/qa reads", () => {
    expect(html.match(/data-look="22"/g)).toHaveLength(1);
    expect(html).toContain('data-screen="numbers"');
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*data-primary=""[^>]*>Done<\/button>/);
  });

  it("has one h1 and the line under it", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Add a number from today<\/h1><p[^>]*>You compare it when the letter opens\. This is optional\.<\/p>/);
  });

  it("is part of the Questions step", () => {
    const steps = tag(html, /<ol.*<\/ol>/);
    expect(words(steps)).toEqual(["Letter", "Questions", "Seal"]);
    expect(steps).toMatch(/<li[^>]*aria-current="step"[^>]*>Questions</);
  });

  it("has the wordmark, Leave and the parent's dialog", () => {
    expect(tag(html, /<header.*<\/header>/)).toMatch(/>Efterhand<\/a>.*>Leave<\/button>/);
    const open = mount({}, { leaving: leavingFor(true) }).html();
    expect(tag(open, /<dialog.*<\/dialog>/)).toContain(WRITE_COPY.leaveTitle);
  });

  it("is optional: Done goes back with nothing added", () => {
    const screen = mount();
    screen.done();
    expect(screen.onDone.mock.calls).toEqual([[]]);
  });
});

describe("the official figures", () => {
  it("shows a box, name, value, unit, period, region and publisher in each label", () => {
    const labels = mount().html().match(/<label[^>]*><input[^>]*type="checkbox".*?<\/label>/g) ?? [];
    expect(labels.map(words)).toEqual([
      ["Regular gasoline", "2.22 USD per gallon · Week of 21 Dec 2026 · U.S. · U.S. EIA"],
      ["Diesel", "2.22 USD per gallon · Week of 21 Dec 2026 · U.S. · U.S. EIA"],
    ]);
  });

  it("has Source details on each row, with the source in another tab", () => {
    const html = mount({ metricIds: ["us-diesel"] }).html();
    const details = html.match(/<details.*?<\/details>/g) ?? [];
    expect(details).toHaveLength(2);
    expect(details[1]).toContain('aria-label="Source details: Diesel, U.S."');
    expect(words(details[1] ?? "")).toEqual([
      "Source details",
      "Source name",
      "U.S. Energy Information Administration (EIA), Weekly Retail Gasoline and Diesel Prices",
      "Series ID",
      "EMD_EPD2D_PTE_NUS_DPG",
      "Source link",
      "https://example.invalid/figure-source",
      "Retrieved",
      "30 Oct 2026",
      "As published: 2.222 USD per gallon",
    ]);
    const link = tag(details[1] ?? "", /<a [^>]*>/);
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
  });

  it("ticks and unticks", () => {
    const screen = mount();
    screen.tick("us-diesel");
    expect(screen.draft().metricIds).toEqual(["us-diesel"]);
    expect(screen.field("figure-us-diesel").checked).toBe(true);
    screen.tick("us-diesel");
    expect(screen.draft().metricIds).toEqual([]);
  });

  it("opens the rest, moves to the first new one and heads each region", () => {
    const screen = mount();
    expect(screen.html()).not.toContain("<h3");
    screen.press("Show 2 more");
    expect(screen.boxes()).toEqual(FOUR_IDS);
    expect(screen.focused()).toBe("figure-eu-petrol-euro95");
    expect(screen.has(({ props }) => props.children === "Show 2 more")).toBe(false);
    for (const heading of ["United States", "European Union"]) {
      expect(screen.has(({ type, props }) => type === "h3" && props.children === heading)).toBe(true);
    }
  });

  it("keeps a ticked figure out of the button, also after it is unticked", () => {
    const screen = mount({ metricIds: ["eu-diesel"] });
    expect(screen.boxes()).toEqual(["us-gasoline-regular", "us-diesel", "eu-diesel"]);
    expect(screen.html()).toContain(">Show 1 more</button>");
    expect(words(screen.html())).toEqual(expect.arrayContaining(["United States", "European Union"]));
    screen.tick("eu-diesel");
    expect(screen.boxes()).toContain("eu-diesel");
  });

  it("disables the other boxes at the limit and states it", () => {
    const seven = Array.from({ length: 7 }, (_, i) => fixtureMetric(`m${i}`));
    const figures = readyWith(loadedWith(seven));
    const screen = mount({ metricIds: ["m0", "m1", "m2", "m3", "m4"] }, { figures });
    expect(screen.message()).toBe("");
    screen.press("Show 2 more");
    screen.tick("m5");
    expect(screen.message()).toBe("Choose up to 6.");
    expect(screen.field("figure-m6")).toMatchObject({
      disabled: true,
      "aria-describedby": "id-official-message",
    });
    expect(screen.field("figure-m5").disabled).toBe(false);
    screen.tick("m6");
    expect(screen.draft().metricIds).toHaveLength(6);
  });

  it("moves to Source details when the first new box is disabled", () => {
    const seven = Array.from({ length: 7 }, (_, i) => fixtureMetric(`m${i}`));
    const metricIds = ["m0", "m1", "m2", "m3", "m4", "m5"];
    const screen = mount({ metricIds }, { figures: readyWith(loadedWith(seven)) });
    screen.press("Show 1 more");
    expect(screen.focused()).toMatch(/^Source details: Fixture series m6/);
  });

  it("keeps the fixture label, and the note and date of a fallback figure", () => {
    const fixture = mount({}, { figures: readyWith(loadedWith([fixtureMetric("m")])) }).html();
    expect(fixture).toContain(" · fixture data<");
    expect(fixture).not.toContain(WRITE_COPY.figuresNote);
    const old = mount({}, { figures: readyWith(FOUR.figures, ["us-diesel"]) }).html();
    expect(old).toContain("fetched newer figures yet.");
    expect(old.match(/Retrieved 30 Oct 2026/g)).toHaveLength(2);
  });

  it.each<[string, NumbersScreenProps["figures"], string]>([
    ["loading", { status: "loading" }, WRITE_COPY.figuresLoading],
    ["failed", { status: "failed" }, WRITE_COPY.figuresFailed],
    ["empty", readyWith(loadedWith([])), WRITE_COPY.figuresNone],
  ])("says so in one line when they are %s, and the rest works", (_, figures, line) => {
    const screen = mount({}, { figures });
    expect(screen.message()).toBe(line);
    expect(screen.html()).not.toContain('type="checkbox"');
    expect(screen.html()).not.toMatch(/Show \d+ more/);
    for (const [name, value] of Object.entries(RENT)) screen.fill(`own-${name}`, value);
    screen.done();
    expect(screen.draft().selfReported).toEqual([RENT]);
    expect(screen.onDone).toHaveBeenCalledTimes(1);
  });
});

describe("a number only you know", () => {
  const FIELDS = ["own-name", "own-value", "own-unit", "own-region", "own-period"];

  it("has five labelled fields, with the period filled in, and says how it is sealed", () => {
    const own = mount().html().split("A number only you know")[1] ?? "";
    expect([...own.matchAll(/ name="([^"]+)"/g)].map((match) => match[1])).toEqual(FIELDS);
    expect([...own.matchAll(/<label for="([^"]+)"[^>]*>([^<]+)/g)].map((match) => match[2])).toEqual([
      "What it is",
      "Amount",
      "Unit",
      LIVE_COPY.selfReportedRegionLabel,
      LIVE_COPY.selfReportedPeriodLabel,
    ]);
    expect(tag(own, /<input[^>]*name="own-period"[^>]*>/)).toContain(`value="${DAY}"`);
    expect(own).toContain(">Sealed as you type it and labelled as your own.</p>");
    expect(own).not.toMatch(/maxlength/i);
  });

  it("does not count the filled-in period as typed", () => {
    const screen = mount();
    expect(hasAnythingTyped(screen.draft())).toBe(false);
    screen.fill("own-name", "R");
    expect(screen.draft().selfReported[0]?.period).toBe(DAY);
    screen.fill("own-name", "");
    expect(hasAnythingTyped(screen.draft())).toBe(false);
    expect(screen.field("own-period").value).toBe(DAY);
    screen.done();
    expect(screen.onDone).toHaveBeenCalledTimes(1);
  });

  it("never fills in a period the writer edited or emptied", () => {
    for (const period of ["2026-11", ""]) {
      const screen = mount();
      screen.fill("own-period", period);
      expect(screen.field("own-period").value).toBe(period);
      screen.fill("own-name", "Rent");
      screen.fill("own-value", "1");
      expect(screen.field("own-period").value).toBe(period);
      expect(screen.draft().selfReported[0]?.period).toBe(period);
    }
  });

  it("shows a number added before, and keeps its period", () => {
    const screen = mount({ selfReported: [{ ...RENT, period: "2026-11" }] });
    screen.fill("own-value", "9500");
    expect(screen.draft().selfReported).toEqual([{ ...RENT, value: "9500", period: "2026-11" }]);
  });

  it("keeps a half-filled number here, says so, and lets go once it is whole", () => {
    const screen = mount();
    screen.fill("own-name", "My rent");
    screen.fill("own-value", "9,400");
    expect(screen.field("own-value").error).toBeUndefined();
    screen.done();
    expect(screen.onDone).not.toHaveBeenCalled();
    expect(screen.focused()).toBe("own-value");
    expect(screen.field("own-name").error).toBeUndefined();
    expect(screen.field("own-value")).toMatchObject({
      error: LIVE_COPY.selfReportedValue,
      "aria-describedby": "id-own-unfinished",
    });
    expect(screen.field("own-unit").error).toBe(LIVE_COPY.selfReportedTextLength);
    expect(screen.has(({ props }) => props.children === WRITE_COPY.ownUnfinished)).toBe(true);
    for (const [name, value] of Object.entries(RENT)) screen.fill(`own-${name}`, value);
    expect(screen.has(({ props }) => props.children === WRITE_COPY.ownUnfinished)).toBe(false);
    screen.done();
    expect(screen.onDone).toHaveBeenCalledTimes(1);
    expect(screen.draft().selfReported).toEqual([RENT]);
  });

  it("is also stopped on Questions, and lets go once emptied", () => {
    const screen = mount({ answers: ["A"] });
    screen.fill("own-unit", "kr");
    expect(questionsProblems(screen.draft(), DAY).map(({ problem }) => problem)).toEqual(["self_reported_invalid"]);
    screen.done();
    screen.fill("own-unit", "");
    expect(questionsProblems(screen.draft(), DAY)).toEqual([]);
    screen.done();
    expect(screen.onDone).toHaveBeenCalledTimes(1);
  });
});
