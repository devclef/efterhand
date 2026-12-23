// The one UI date-format module (`components/ui/letter-date.ts`) owns the UI
// locale. Its formatters are checked in UTC and in an IANA zone, and no other
// source file under live, reveal, ceremony or ui may name a locale literal.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  UI_DATE_LOCALE,
  formatCount,
  formatLongDate,
  formatMonthYear,
  formatShortDateIn,
  formatTime,
} from "./letter-date";

const instant = new Date("2026-10-30T23:30:00Z");

describe("UI_DATE_LOCALE", () => {
  it("is en-GB", () => {
    expect(UI_DATE_LOCALE).toBe("en-GB");
  });
});

describe("formatters in UTC", () => {
  it("long date", () => {
    expect(formatLongDate(instant, "UTC")).toBe("30 October 2026");
  });
  it("short date", () => {
    expect(formatShortDateIn(instant, "UTC")).toBe("30 Oct 2026");
  });
  it("month and year", () => {
    expect(formatMonthYear(instant, "UTC")).toBe("October 2026");
  });
  it("time", () => {
    expect(formatTime(instant, "UTC")).toBe("23:30 UTC");
  });
});

describe("formatters in an IANA zone", () => {
  // 23:30 UTC on 30 October is 00:30 CET on 31 October in Stockholm.
  const zone = "Europe/Stockholm";
  it("long date moves to the local day", () => {
    expect(formatLongDate(instant, zone)).toBe("31 October 2026");
  });
  it("short date moves to the local day", () => {
    expect(formatShortDateIn(instant, zone)).toBe("31 Oct 2026");
  });
  it("month and year", () => {
    // 22:30 UTC on 31 March 2027 is 00:30 CEST on 1 April in Stockholm.
    expect(formatMonthYear(new Date("2027-03-31T22:30:00Z"), zone)).toBe("April 2027");
  });
  it("time", () => {
    expect(formatTime(instant, zone)).toBe("00:30 CET");
  });
});

describe("invalid instants", () => {
  const bad = new Date(Number.NaN);
  it("return an empty string", () => {
    expect(formatLongDate(bad, "UTC")).toBe("");
    expect(formatShortDateIn(bad, "UTC")).toBe("");
    expect(formatMonthYear(bad, "UTC")).toBe("");
    expect(formatTime(bad, "UTC")).toBe("");
  });
});

describe("formatCount", () => {
  it("groups thousands with a comma, as the letter count always has", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(1234)).toBe("1,234");
    expect(formatCount(5000)).toBe("5,000");
  });
});

const here = dirname(fileURLToPath(import.meta.url));
const componentsRoot = resolve(here, "..");
const SCANNED = ["live", "reveal", "ceremony", "ui"] as const;
const SHARED_MODULE = "ui/letter-date.ts";
const LOCALE_LITERAL = /(["'`])en-(GB|US)\1/;

const isTest = (name: string): boolean => /\.(test|spec)\.tsx?$/.test(name);
const isSource = (name: string): boolean => /\.tsx?$/.test(name) && !isTest(name);

function collect(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collect(full));
    else if (isSource(entry.name)) out.push(full);
  }
  return out;
}

const files = SCANNED.flatMap((folder) => collect(join(componentsRoot, folder)));
const rel = (file: string): string => relative(componentsRoot, file).split("\\").join("/");

describe("only the shared module names a locale", () => {
  it("scans a non-empty set of files", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files.map(rel)).toContain(SHARED_MODULE);
  });

  it("the shared module itself holds the literal (the scan is not vacuous)", () => {
    expect(readFileSync(join(componentsRoot, SHARED_MODULE), "utf8")).toMatch(LOCALE_LITERAL);
  });

  it("no other source file has an en-GB or en-US string literal", () => {
    const hits = files
      .filter((file) => rel(file) !== SHARED_MODULE)
      .filter((file) => LOCALE_LITERAL.test(readFileSync(file, "utf8")))
      .map(rel);
    expect(hits, hits.join("\n")).toEqual([]);
  });
});
