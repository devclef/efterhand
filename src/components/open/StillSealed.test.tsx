import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { collectStrings, toneProblems } from "@/components/copy-tone";
import type { WaxProps } from "@/components/wax/Wax";

import { OPEN_COPY } from "./copy";
import { StillSealed, startTimeLeft, timeLeftText, waxOf } from "./StillSealed";

// The real Wax draws on a canvas in the browser. Here it records what it was
// asked to draw, so the test can check the letter's own pattern and colour.
const waxCalls: WaxProps[] = [];
vi.mock("@/components/wax/Wax", () => ({
  Wax: (props: WaxProps) => {
    waxCalls.push(props);
    return <span data-wax={props.state} data-wax-colour={props.wax ?? ""} />;
  },
}));

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const HASH = "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334";
const OPENS_AT = "2028-06-01T00:00:00.000Z";
const OPENS_MS = Date.parse(OPENS_AT);
const nothing = () => {};

const render = (over: Partial<Parameters<typeof StillSealed>[0]> = {}) =>
  renderToStaticMarkup(
    <StillSealed
      letterId="abc123"
      opensAt={OPENS_AT}
      wax="blue"
      envelopeHash={HASH}
      appOrigin="http://localhost:3000"
      onRetry={nothing}
      nowMs={() => OPENS_MS - 40 * DAY}
      {...over}
    />,
  );

/** The visible text of the markup, tags removed. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

beforeEach(() => {
  waxCalls.length = 0;
});

describe("StillSealed", () => {
  it("is a new-look screen with the hooks tools/qa reads", () => {
    const html = render();
    expect(html.match(/data-look="22"/g)).toHaveLength(1);
    expect(html).toContain('data-screen="waiting"');
    expect(html).toContain("data-fits");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*data-primary=""[^>]*>Add the date to my calendar<\/button>/);
  });

  it("draws the letter's own pattern in its own colour, sealed", () => {
    render({ wax: "green", envelopeHash: HASH });
    expect(waxCalls).toHaveLength(1);
    expect(waxCalls[0]).toMatchObject({ hash: HASH, wax: "green", state: "sealed" });
  });

  it("gives letters of formats 1 and 2, which have no colour, red wax", () => {
    render({ wax: null });
    expect(waxCalls[0]?.wax).toBe("red");
    expect(waxOf(null)).toBe("red");
    expect(waxOf(undefined)).toBe("red");
    expect(waxOf("ochre")).toBe("ochre");
  });

  it("shows the header, the date, the time left and the calendar button, and nothing else", () => {
    const text = textOf(render({ nowMs: () => OPENS_MS - 40 * DAY }));
    expect(text).toMatch(
      /^Efterhand Your letters Still sealed Opens \d{1,2} (May|June) 2028 In 1 month and \d+ days? Add the date to my calendar$/,
    );
  });

  it("has no slot for a name or contents, and shows none", () => {
    const html = render();
    expect(html).not.toContain("abc123");
    expect(html).not.toMatch(/<textarea|<input/);
  });

  it("links to Your letters in the header, and nowhere else but home", () => {
    const html = render();
    expect(html).toMatch(/<nav aria-label="Pages"[^>]*><a[^>]*href="\/letters"[^>]*>Your letters<\/a><\/nav>/);
    expect(html.match(/href="[^"]*"/g)).toEqual(['href="/"', 'href="/letters"']);
  });

  it("offers to ask again by hand once the opening time is reached", () => {
    const text = textOf(render({ nowMs: () => OPENS_MS + MINUTE }));
    expect(text).toContain(OPEN_COPY.askAgain);
    expect(text).not.toMatch(/\bIn \d/);
  });
});

describe("timeLeftText", () => {
  // Local wall-clock times, so the calendar counts hold in any time zone.
  const now = new Date(2027, 0, 10, 12, 0, 0).getTime();

  it.each([
    ["months", new Date(2027, 5, 18, 12, 0, 0).getTime(), "In 5 months and 8 days"],
    ["days", now + 36 * HOUR, "In 1 day and 12 hours"],
    ["hours", now + 3 * HOUR + 5 * MINUTE, "In 3 hours and 5 minutes"],
    ["minutes", now + 59 * MINUTE, "In 59 minutes"],
    ["the last minute", now + 45 * SECOND, "In less than a minute"],
  ])("writes %s in two units at most, never seconds", (_name, opens, want) => {
    const text = timeLeftText(opens, now);
    expect(text).toBe(want);
    expect(text).not.toMatch(/second/i);
    expect(text.split(" and ").length).toBeLessThanOrEqual(2);
  });

  it("is empty at and after the opening time, and for a date that is not one", () => {
    expect(timeLeftText(now, now)).toBe("");
    expect(timeLeftText(now - MINUTE, now)).toBe("");
    expect(timeLeftText(Number.NaN, now)).toBe("");
  });
});

describe("startTimeLeft", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 10, 12, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks the server again exactly once when the time left reaches zero", () => {
    const opens = Date.now() + 2 * MINUTE;
    const onZero = vi.fn();
    const stop = startTimeLeft(opens, Date.now, nothing, onZero);
    vi.advanceTimersByTime(MINUTE);
    expect(onZero).not.toHaveBeenCalled();
    vi.advanceTimersByTime(MINUTE + SECOND);
    expect(onZero).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10 * MINUTE);
    expect(onZero).toHaveBeenCalledTimes(1);
    stop();
  });

  it("does not ask again when it starts at or after the opening time", () => {
    const onZero = vi.fn();
    const stop = startTimeLeft(Date.now() - SECOND, Date.now, nothing, onZero);
    vi.advanceTimersByTime(10 * MINUTE);
    expect(onZero).not.toHaveBeenCalled();
    stop();
  });

  it("stops when asked", () => {
    const onZero = vi.fn();
    const stop = startTimeLeft(Date.now() + 2 * MINUTE, Date.now, nothing, onZero);
    stop();
    vi.advanceTimersByTime(10 * MINUTE);
    expect(onZero).not.toHaveBeenCalled();
  });
});

describe("OPEN_COPY", () => {
  it("has the words design.md quotes", () => {
    expect(OPEN_COPY).toMatchObject({
      stillSealed: "Still sealed",
      opensOn: "Opens {date}",
      timeLeft: "In {remaining}",
      addToCalendar: "Add the date to my calendar",
    });
  });

  it.each(collectStrings(OPEN_COPY).filter((text) => text !== ""))(
    "passes the tone checks: %s",
    (text) => {
      expect(text).not.toMatch(/!/);
      // design.md quotes "That key does not look right." as final. "right"
      // there is about the shape of a typed key, never about what the reader
      // remembered, so only that grading word is allowed, and only in it.
      const problems = toneProblems(text).filter(
        (problem) => !(text === OPEN_COPY.keyLooksWrong && problem.startsWith('contains "right"')),
      );
      expect(problems).toEqual([]);
    },
  );
});
