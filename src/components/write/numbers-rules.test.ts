import { describe, expect, it } from "vitest";

import { LIVE_COPY } from "@/components/live/copy";
import {
  FIXTURE_SOURCE,
  catalogueMetric,
  fixtureMetric,
} from "@/components/live/test-figures.test-data";
import { emptySelfReportedRow, type SelfReportedRow } from "@/components/live/write-draft";

import { WRITE_COPY } from "./copy";
import {
  officialMessage,
  officialView,
  ownNumberProblems,
  shownOwnNumber,
  type OfficialView,
} from "./numbers-rules";
import { FOUR, FOUR_IDS, loadedWith, readyWith } from "./seal-figures.test-data";

const DAY = "2026-12-24";
const RENT: SelfReportedRow = {
  name: "My rent",
  value: "9400",
  unit: "kr per month",
  region: "Gothenburg",
  period: DAY,
};
const idsOf = ({ groups }: OfficialView) =>
  groups.map(({ key, heading, rows }) => [key, heading, rows.map(({ metricId }) => metricId)]);

describe("officialView", () => {
  it("shows the first two, and counts the rest", () => {
    const view = officialView(FOUR, [], false);
    expect(idsOf(view)).toEqual([["us", null, FOUR_IDS.slice(0, 2)]]);
    expect(view.hidden).toEqual(FOUR_IDS.slice(2));
    expect(view.limit).toBe(4);
  });

  it("shows the rest once open, under a heading for each region", () => {
    const view = officialView(FOUR, [], true);
    expect(idsOf(view)).toEqual([
      ["us", "United States", FOUR_IDS.slice(0, 2)],
      ["eu", "European Union", FOUR_IDS.slice(2)],
    ]);
    expect(view.hidden).toEqual([]);
  });

  it("never hides a ticked figure", () => {
    const view = officialView(FOUR, ["eu-diesel"], false);
    expect(idsOf(view)).toEqual([
      ["us", "United States", FOUR_IDS.slice(0, 2)],
      ["eu", "European Union", ["eu-diesel"]],
    ]);
    expect(view.hidden).toEqual(["eu-petrol-euro95"]);
  });

  it("says value with unit, period, region and publisher on every row", () => {
    const rows = officialView(FOUR, [], true).groups.flatMap((group) => group.rows);
    expect(rows.map(({ name, facts }) => [name, facts])).toEqual([
      ["Regular gasoline", "2.22 USD per gallon · Week of 21 Dec 2026 · U.S. · U.S. EIA"],
      ["Diesel", "2.22 USD per gallon · Week of 21 Dec 2026 · U.S. · U.S. EIA"],
      ...["Unleaded petrol", "Diesel"].map((name) => [
        name,
        "1.11 EUR per litre · Week of 21 Dec 2026 · EU27, weighted average · EU Weekly Oil Bulletin · As published: 1111.5 EUR per 1,000 litres",
      ]),
    ]);
    expect(rows.map(({ figure }) => figure.value)).toEqual(["2.222", "2.222", "1111.5", "1111.5"]);
  });

  it("dates every row when one figure is a fallback", () => {
    const view = officialView(readyWith(FOUR.figures, ["eu-diesel"]), [], true);
    expect(view.hasFallback).toBe(true);
    for (const { facts } of view.groups.flatMap((group) => group.rows)) {
      expect(facts).toContain("Retrieved 30 Oct 2026");
    }
    expect(officialView(FOUR, [], true).hasFallback).toBe(false);
  });

  it("labels fixture data, with its source in full", () => {
    const view = officialView(readyWith(loadedWith([fixtureMetric("fake")])), [], false);
    expect(view.groups[0]?.rows[0]?.facts).toContain(`${FIXTURE_SOURCE} · fixture data`);
  });

  it("keeps a region without a heading, last and with its region on the row", () => {
    const sweden = { ...catalogueMetric("us-diesel"), id: "se-diesel", region: "Sweden" };
    const view = officialView(
      readyWith(loadedWith([sweden, catalogueMetric("us-diesel"), catalogueMetric("eu-diesel")])),
      [],
      true,
    );
    expect(idsOf(view)).toEqual([
      ["us", "United States", ["us-diesel"]],
      ["eu", "European Union", ["eu-diesel"]],
      ["other", null, ["se-diesel"]],
    ]);
    expect(view.groups[2]?.rows[0]?.facts).toContain(" · Sweden · ");
  });

  it("holds the limit to MAX_FIGURES", () => {
    const many = Array.from({ length: 9 }, (_, i) => fixtureMetric(`m${i}`));
    expect(officialView(readyWith(loadedWith(many)), [], false).limit).toBe(6);
  });

  it.each(["loading", "failed"] as const)("has no rows while %s", (status) => {
    expect(officialView({ status }, ["us-diesel"], false)).toMatchObject({ groups: [], hidden: [], limit: 0 });
  });
});

describe("officialMessage", () => {
  it.each([
    ["loading", 0, 0, WRITE_COPY.figuresLoading],
    ["failed", 0, 0, WRITE_COPY.figuresFailed],
    ["ready", 0, 0, WRITE_COPY.figuresNone],
    ["ready", 4, 3, ""],
    ["ready", 4, 4, "Choose up to 4."],
    ["ready", 1, 1, "You can choose 1."],
  ] as const)("%s, at most %i, %i ticked: %s", (status, limit, ticked, words) => {
    expect(officialMessage(status, limit, ticked)).toBe(words);
  });
});

describe("shownOwnNumber", () => {
  const blank = emptySelfReportedRow();

  it("fills a blank one with the sealing day, until the writer empties it", () => {
    expect(shownOwnNumber(undefined, DAY, false)).toEqual({ ...blank, period: DAY });
    expect(shownOwnNumber(blank, DAY, false)).toEqual({ ...blank, period: DAY });
    expect(shownOwnNumber(blank, DAY, true)).toEqual(blank);
  });

  it("leaves a period alone once anything is typed", () => {
    for (const row of [{ ...RENT, period: "2026-11" }, { ...RENT, period: "" }]) {
      expect(shownOwnNumber(row, DAY, false)).toBe(row);
    }
  });
});

describe("ownNumberProblems", () => {
  it.each([
    ["none", undefined],
    ["a blank one", emptySelfReportedRow()],
    ["a whole one", RENT],
    ["one for a month", { ...RENT, period: "2026-11" }],
  ])("lets %s through", (_, row) => {
    expect(ownNumberProblems(row, DAY)).toBeNull();
  });

  it("names the fields at fault with the existing words", () => {
    const row = { ...RENT, name: "a".repeat(61), value: "9,400", unit: "", period: "2026-12-25" };
    expect(ownNumberProblems(row, DAY)).toEqual({
      fields: ["name", "value", "unit", "period"],
      words: {
        name: LIVE_COPY.selfReportedTextLength,
        value: LIVE_COPY.selfReportedValue,
        unit: LIVE_COPY.selfReportedTextLength,
        period: LIVE_COPY.selfReportedPeriod,
      },
      unfinished: true,
    });
    expect(ownNumberProblems({ ...RENT, value: "x" }, DAY)?.unfinished).toBe(false);
  });

  it("counts an edited period alone as half filled in", () => {
    const row = { ...emptySelfReportedRow(), period: "2026-11" };
    expect(ownNumberProblems(row, DAY)?.fields).toEqual(["name", "value", "unit", "region"]);
  });
});
