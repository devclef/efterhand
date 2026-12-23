import { describe, expect, it } from "vitest";
import { BRAND } from "@/lib/brand";
import { buildIcs, escapeText, type IcsInput } from "./build-ics";
import { parseIcs } from "./test-support";

const BASE: IcsInput = {
  letterId: "abc123",
  opensAt: "2026-11-02T20:00:00.000Z",
  link: "https://letters.example/l/abc123",
  summary: "Your letter opens",
  description: "Open your letter: https://letters.example/l/abc123",
  domain: "letters.example",
  dtstamp: "2026-11-01T10:00:00.000Z",
};

/** Physical lines of an .ics text, without the trailing CRLF. */
function physicalLines(text: string): string[] {
  return text.slice(0, -2).split("\r\n");
}

describe("buildIcs output", () => {
  it("matches the exact calendar text for a fixed letter", () => {
    const expected = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      `PRODID:-//${BRAND.name}//Letter//EN`,
      "BEGIN:VEVENT",
      "UID:abc123@letters.example",
      "DTSTAMP:20261101T100000Z",
      "DTSTART:20261102T200000Z",
      "DTEND:20261102T201500Z",
      "SUMMARY:Your letter opens",
      "DESCRIPTION:Open your letter: https://letters.example/l/abc123",
      "URL:https://letters.example/l/abc123",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:Your letter opens",
      "TRIGGER:PT0S",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    expect(buildIcs(BASE)).toBe(`${expected.join("\r\n")}\r\n`);
  });

  it("uses CRLF only and ends with CRLF", () => {
    const out = buildIcs(BASE);
    expect(out.endsWith("\r\n")).toBe(true);
    expect(out.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("adds the link to the description when the caller left it out", () => {
    const parsed = parseIcs(buildIcs({ ...BASE, description: "Your letter is ready." }));
    expect(parsed.description).toBe(`Your letter is ready.\n${BASE.link}`);
  });

  it("states the event as a 15-minute event from the opening time", () => {
    const parsed = parseIcs(buildIcs(BASE));
    expect(parsed.opensAt).toBe("2026-11-02T20:00:00.000Z");
    expect(parsed.endsAt).toBe("2026-11-02T20:15:00.000Z");
    expect(parsed.uid).toBe("abc123@letters.example");
    expect(parsed.url).toBe(BASE.link);
    expect(parsed.prodid).toBe(`-//${BRAND.name}//Letter//EN`);
  });

  it("carries a display alarm that fires at the start", () => {
    const parsed = parseIcs(buildIcs(BASE));
    expect(parsed.alarm).toEqual({
      action: "DISPLAY",
      trigger: "PT0S",
      description: BASE.summary,
    });
  });

  it("rejects an opening time or stamp that is not a date", () => {
    expect(() => buildIcs({ ...BASE, opensAt: "not a date" })).toThrow(RangeError);
    expect(() => buildIcs({ ...BASE, dtstamp: "" })).toThrow(RangeError);
  });
});

describe("escapeText", () => {
  it("escapes backslash, semicolon, comma and newline", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
  });

  it("escapes a backslash before n so it is not read as a newline", () => {
    expect(escapeText("\\n")).toBe("\\\\n");
  });
});

describe("escaping in the file", () => {
  it("escapes special characters in SUMMARY and reads them back", () => {
    const summary = "Pick: a, b; c\\d\nend";
    const out = buildIcs({ ...BASE, summary });
    expect(physicalLines(out)).toContain("SUMMARY:Pick: a\\, b\\; c\\\\d\\nend");
    expect(parseIcs(out).summary).toBe(summary);
  });

  it("turns CRLF and lone CR into a single escaped newline", () => {
    const out = buildIcs({ ...BASE, summary: "one\r\ntwo\rthree" });
    expect(physicalLines(out)).toContain("SUMMARY:one\\ntwo\\nthree");
    expect(parseIcs(out).summary).toBe("one\ntwo\nthree");
  });
});

describe("folding", () => {
  it("leaves a line of exactly 75 octets on one physical line", () => {
    // "SUMMARY:" is 8 octets, so 67 more makes 75.
    const out = buildIcs({ ...BASE, summary: "x".repeat(67) });
    expect(physicalLines(out)).toContain(`SUMMARY:${"x".repeat(67)}`);
  });

  it("folds a 76-octet line after 75 octets with CRLF and one space", () => {
    const out = buildIcs({ ...BASE, summary: "x".repeat(68) });
    const lines = physicalLines(out);
    expect(lines).toContain(`SUMMARY:${"x".repeat(67)}`);
    expect(lines).toContain(" x");
  });

  it("does not split a two-byte character across lines", () => {
    // "é" is 2 octets. The first line holds 33 of them (8 + 66 = 74 octets);
    // a 34th would need 76 octets. Each continuation holds 74 octets of content
    // plus its leading space, so the remaining 7 fit on one continuation line.
    const out = buildIcs({ ...BASE, summary: "é".repeat(40) });
    const lines = physicalLines(out);
    expect(lines).toContain(`SUMMARY:${"é".repeat(33)}`);
    expect(lines).toContain(` ${"é".repeat(7)}`);
    expect(parseIcs(out).summary).toBe("é".repeat(40));
  });

  it("keeps a four-byte emoji whole when folding", () => {
    // Each emoji is 4 octets. 8 + 4 * 16 = 72 fits; the 17th would need 76.
    const summary = "😀".repeat(20);
    const out = buildIcs({ ...BASE, summary });
    const lines = physicalLines(out);
    expect(lines[lines.findIndex((l) => l.startsWith("SUMMARY:"))]).toBe(
      `SUMMARY:${"😀".repeat(16)}`,
    );
    expect(parseIcs(out).summary).toBe(summary);
  });
});

describe("content", () => {
  it("holds only the strings passed in and the fixed property names", () => {
    const parsed = parseIcs(buildIcs(BASE));
    expect(new Set(parsed.names)).toEqual(
      new Set([
        "PRODID",
        "VERSION",
        "UID",
        "DTSTAMP",
        "DTSTART",
        "DTEND",
        "SUMMARY",
        "DESCRIPTION",
        "URL",
        "ACTION",
        "TRIGGER",
      ]),
    );
  });
});

// --- RFC 5545 structural validation -------------------------------------------

interface IcsComponent {
  name: string;
  props: { name: string; value: string }[];
  children: IcsComponent[];
}

/**
 * Checks the physical form (RFC 5545 section 3.1): every line ends in CRLF and
 * is at most 75 octets. Then unfolds and parses the component tree, throwing on
 * an unbalanced BEGIN/END.
 */
function parseRfc5545(text: string): IcsComponent {
  expect(text.endsWith("\r\n")).toBe(true);
  expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  const encoder = new TextEncoder();
  for (const line of physicalLines(text)) {
    expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
  }

  const logical = text.slice(0, -2).replace(/\r\n[ \t]/g, "").split("\r\n");
  const root: IcsComponent = { name: "", props: [], children: [] };
  const stack: IcsComponent[] = [root];
  for (const line of logical) {
    const colon = line.indexOf(":");
    expect(colon).toBeGreaterThan(0);
    const name = line.slice(0, colon).split(";")[0].toUpperCase();
    const value = line.slice(colon + 1);
    const top = stack[stack.length - 1];
    if (name === "BEGIN") {
      const child: IcsComponent = { name: value, props: [], children: [] };
      top.children.push(child);
      stack.push(child);
    } else if (name === "END") {
      expect(top.name).toBe(value);
      stack.pop();
    } else {
      top.props.push({ name, value });
    }
  }
  expect(stack).toHaveLength(1);
  expect(root.children).toHaveLength(1);
  return root.children[0];
}

function propValues(component: IcsComponent, name: string): string[] {
  return component.props.filter((p) => p.name === name).map((p) => p.value);
}

function only(component: IcsComponent, name: string): string {
  const values = propValues(component, name);
  expect(values, `${component.name} must have exactly one ${name}`).toHaveLength(1);
  return values[0];
}

const UTC_DATE_TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/;

function utcMs(value: string): number {
  const m = UTC_DATE_TIME.exec(value);
  expect(m, `${value} must be a UTC date-time`).not.toBeNull();
  const [, y, mo, d, h, mi, s] = (m as RegExpExecArray).map(Number);
  return Date.UTC(y, mo - 1, d, h, mi, s);
}

/** Validates the parts of RFC 5545 this file uses, and returns the VEVENT. */
function validateRfc5545(text: string): IcsComponent {
  const calendar = parseRfc5545(text);
  expect(calendar.name).toBe("VCALENDAR");
  expect(only(calendar, "VERSION")).toBe("2.0");
  expect(only(calendar, "PRODID")).not.toBe("");

  const events = calendar.children.filter((c) => c.name === "VEVENT");
  expect(events).toHaveLength(1);
  const event = events[0];
  expect(only(event, "UID")).not.toBe("");
  utcMs(only(event, "DTSTAMP"));
  const start = utcMs(only(event, "DTSTART"));

  const hasEnd = propValues(event, "DTEND").length > 0;
  const hasDuration = propValues(event, "DURATION").length > 0;
  expect(hasEnd !== hasDuration, "exactly one of DTEND or DURATION").toBe(true);
  if (hasEnd) {
    expect(utcMs(only(event, "DTEND"))).toBeGreaterThan(start);
  } else {
    expect(only(event, "DURATION")).toMatch(/^P(?!$)(\d+W|(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+S)?)?)$/);
  }

  for (const alarm of event.children.filter((c) => c.name === "VALARM")) {
    const action = only(alarm, "ACTION");
    only(alarm, "TRIGGER");
    if (action === "DISPLAY") only(alarm, "DESCRIPTION");
  }
  return event;
}

describe("RFC 5545 validation", () => {
  const LONG: IcsInput = {
    ...BASE,
    summary: `Your letter opens, ${"é".repeat(30)}; ${"😀".repeat(10)}`,
    description: `Open your letter here:\n${BASE.link}\n${"x".repeat(200)}`,
  };

  it.each([
    ["the fixed letter", BASE],
    ["long, multi-byte text", LONG],
    ["an opening across a daylight-saving change", { ...BASE, opensAt: "2027-03-27T23:00:00.000Z" }],
  ])("is a valid timed event with an end for %s", (_label, input) => {
    const event = validateRfc5545(buildIcs(input));
    expect(only(event, "DTSTART")).toMatch(UTC_DATE_TIME);
    expect(utcMs(only(event, "DTSTART"))).toBe(Date.parse(input.opensAt));
    expect(propValues(event, "DURATION")).toEqual([]);
  });

  it("keeps the UID, link and alarm the same for the same letter", () => {
    const first = buildIcs(BASE);
    const later = buildIcs({ ...BASE, dtstamp: "2027-01-01T00:00:00.000Z" });
    const a = parseIcs(first);
    const b = parseIcs(later);
    expect(b.uid).toBe(a.uid);
    expect(b.url).toBe(a.url);
    expect(b.description).toBe(a.description);
    expect(b.alarm).toEqual(a.alarm);
    expect(a.uid).toBe(`${BASE.letterId}@${BASE.domain}`);
    expect(a.url).toBe(BASE.link);
    expect(a.description).toContain(BASE.link);
    expect(a.alarm).toEqual({ action: "DISPLAY", trigger: "PT0S", description: BASE.summary });
  });

  it("holds no letter text, figure or key", () => {
    const letterText = "Dear me, the thing I fear most is the move in spring.";
    const figure = "3.412";
    const backupKey = "ABCD-EFGH-JKMN-PQRS";
    const out = buildIcs(BASE);
    const unfolded = out.replace(/\r\n[ \t]/g, "");
    for (const secret of [letterText, figure, backupKey, "#k="]) {
      expect(unfolded).not.toContain(secret);
    }
  });
});
