// Static-markup tests for SealedView (spec 08, R24.10). Rendered with
// renderToStaticMarkup and createElement, as the other live static-markup tests
// do. A fixed `nowMs` decides which side of the opening time a render is on.
// Before it, the view shows the still-sealed statement, the opening date and the
// time left in its two largest units. From it on, it shows the done line and a
// relative "Go to your letter" link. The link built from APP_ORIGIN, its Copy
// control and the keep-the-link note show on both sides. It must carry no letter
// text and no figure value.
//
// These tests have no DOM, so the update timer and the clipboard call are tested
// through the helpers the view uses.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIVE_COPY, REAL_COPY } from "./copy";
import { formatLocalDateTime } from "./format";
import { startRemainingTimer } from "./remaining-timer";
import { INITIAL_KEEP_GATE, type KeepGateState } from "./seal-step/keep-gate";
import { copyText, SealedView, type SealedState, type SealedViewProps } from "./SealedView";

// Static markup cannot press a control, so a test sets the gate state the view
// starts from, and the leave guard's argument is recorded. The presses
// themselves run in seal-step/keep-walk.test.ts.
const keepStub = vi.hoisted(() => ({
  gate: null as KeepGateState | null,
  guard: [] as boolean[],
}));

vi.mock("./seal-step/keep-gate", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./seal-step/keep-gate")>();
  return {
    ...actual,
    get INITIAL_KEEP_GATE() {
      return keepStub.gate ?? actual.INITIAL_KEEP_GATE;
    },
  };
});

vi.mock("./seal-step/leave-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./seal-step/leave-guard")>()),
  useLeaveGuard: (active: boolean) => {
    keepStub.guard.push(active);
  },
}));

afterEach(() => {
  keepStub.gate = null;
  keepStub.guard = [];
});

const APP_ORIGIN = "https://letters.example";
const LETTER_ID = "abc123letterid00";

// The letter opens seven months after the fixed `nowMs`, with a zero offset.
const NOW_MS = Date.parse("2026-11-02T12:00:00.000Z");
const OPENS_AT = "2027-06-02T12:00:00.000Z";
const atOpening = () => Date.parse(OPENS_AT);

function sealed(overrides: Partial<SealedState> = {}): SealedState {
  return {
    tag: "sealed",
    letterId: LETTER_ID,
    sealedAt: new Date(NOW_MS).toISOString(),
    opensAt: OPENS_AT,
    offsetMs: 0,
    factors: "passkey",
    envelopeHash:
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    onShelf: true,
    ...overrides,
  };
}

function renderHtml(overrides: Partial<SealedViewProps> = {}): string {
  const state = overrides.state ?? sealed();
  return renderToStaticMarkup(
    createElement(SealedView, {
      state,
      appOrigin: APP_ORIGIN,
      nowMs: () => NOW_MS,
      ...overrides,
    }),
  );
}

/** The text of the opening status line, which must be a role="status" element. */
function statusLine(html: string, value: "ticking" | "done"): string | undefined {
  const line = html.match(new RegExp(`<p[^>]*data-live-countdown="${value}"[^>]*>([^<]*)`));
  expect(line?.[0]).toContain('role="status"');
  return line?.[1];
}

/** Visible text: tags stripped and the HTML entities decoded. */
function renderText(overrides: Partial<SealedViewProps> = {}): string {
  return renderHtml(overrides)
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

describe("SealedView — before the opening time", () => {
  it("shows the still-sealed statement and the opening date", () => {
    const txt = renderText();
    expect(txt).toContain(REAL_COPY.stillSealed);
    const time = formatLocalDateTime(OPENS_AT);
    expect(time).not.toBe("");
    expect(txt).toContain(LIVE_COPY.opensAt.replace("{time}", time));
    // The placeholder is filled, never shown raw.
    expect(renderHtml()).not.toContain("{time}");
  });

  it("shows no seconds for a letter months away", () => {
    const secondsLeft = (Date.parse(OPENS_AT) - NOW_MS) / 1_000;
    const txt = renderText();
    expect(txt).not.toMatch(/\bseconds?\b/i);
    expect(txt).not.toContain(String(secondsLeft));
    expect(txt).not.toContain(secondsLeft.toLocaleString("en-US"));
  });

  // Months are counted in the local zone, so these times are local ones: the
  // result is then the same in every zone, whatever its clock changes.
  const timeLeftAtNoon = (opensAt: Date) =>
    statusLine(
      renderHtml({
        state: sealed({ opensAt: opensAt.toISOString() }),
        nowMs: () => new Date(2026, 10, 2, 12).getTime(),
      }),
      "ticking",
    );

  it("shows only the time left, in months, on the status line, marked ticking", () => {
    expect(timeLeftAtNoon(new Date(2027, 5, 2, 12))).toBe("Opens in 7 months");
    expect(statusLine(renderHtml(), "ticking")).toMatch(/^Opens in \d months\b/);
  });

  it("shows months and days when the opening is not a whole number of months away", () => {
    expect(timeLeftAtNoon(new Date(2027, 1, 6, 12))).toBe("Opens in 3 months and 4 days");
  });

  it("counts seconds only in the last minute", () => {
    const at = (msLeft: number) =>
      statusLine(renderHtml({ nowMs: () => atOpening() - msLeft }), "ticking");
    expect(at(61_000)).toBe("Opens in 1 minute");
    expect(at(59_000)).toBe("Opens in 59 seconds");
    expect(at(1)).toBe("Opens in 1 second");
  });

  it("corrects the time left by the server offset", () => {
    const html = renderHtml({
      state: sealed({ offsetMs: 30_000 }),
      nowMs: () => atOpening() - 75_000,
    });
    expect(statusLine(html, "ticking")).toBe("Opens in 45 seconds");
  });

  it("shows the link, the Copy control and the keep-link note at once", () => {
    const html = renderHtml();
    expect(html).toMatch(/<span[^>]*data-live-link[^>]*>([^<]*)/);
    for (const text of [
      `${APP_ORIGIN}/l/${LETTER_ID}`,
      LIVE_COPY.linkLabel,
      LIVE_COPY.copyLink,
      LIVE_COPY.keepLink,
    ]) {
      expect(html).toContain(text);
    }
  });

  it("does not show the done line or Go to your letter, even one millisecond before", () => {
    for (const html of [renderHtml(), renderHtml({ nowMs: () => atOpening() - 1 })]) {
      expect(html).not.toContain(LIVE_COPY.countdownDone);
      expect(html).not.toContain(LIVE_COPY.goToLetter);
      expect(html).not.toContain("data-live-goto");
      expect(html).not.toContain(`href="/l/${LETTER_ID}"`);
    }
  });

  it("shows no time left when the opening time is not a date", () => {
    const html = renderHtml({ state: sealed({ opensAt: "not a date" }) });
    expect(statusLine(html, "ticking")).toBe("");
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("data-live-goto");
  });

  it("gives the heading the step-heading marker and makes it focusable", () => {
    const h1 = renderHtml().match(/<h1[^>]*>/)?.[0] ?? "";
    expect(h1).toContain('data-step-heading=""');
    expect(h1).toContain('tabindex="-1"');
  });
});

describe("SealedView — from the opening time on", () => {
  const opened = () => renderHtml({ nowMs: atOpening });

  it("shows the done line, marked done, and keeps the opening date", () => {
    const html = opened();
    expect(statusLine(html, "done")).toBe(LIVE_COPY.countdownDone);
    expect(html).toContain(formatLocalDateTime(OPENS_AT));
  });

  it("uses the clock corrected by the server offset", () => {
    const html = renderHtml({
      state: sealed({ offsetMs: 5_000 }),
      nowMs: () => atOpening() - 5_000,
    });
    expect(html).toContain('data-live-countdown="done"');
  });

  it("shows the link text built from appOrigin, with a Copy control and the keep-link note", () => {
    const html = opened();
    expect(html).toContain(`${APP_ORIGIN}/l/${LETTER_ID}`);
    expect(html).toContain(LIVE_COPY.copyLink);
    expect(html).toContain(LIVE_COPY.keepLink);
    expect(html).toMatch(
      /<span[^>]*class="[^"]*linkText[^"]*"[^>]*data-live-link/,
    );
  });

  it("links Go to your letter to the relative /l/<id>, never to APP_ORIGIN", () => {
    const html = opened();
    const anchor = html.match(/<a [^>]*data-live-goto[^>]*>/)?.[0] ?? "";
    expect(anchor).toContain(`href="/l/${LETTER_ID}"`);
    expect(html).not.toContain(`href="${APP_ORIGIN}/l/${LETTER_ID}"`);
    expect(html).not.toContain("aria-disabled");
  });
});

describe("SealedView — Copy feedback", () => {
  const LINK = `${APP_ORIGIN}/l/${LETTER_ID}`;

  it("mounts an empty status of its own on both sides of the opening time", () => {
    for (const html of [renderHtml(), renderHtml({ nowMs: atOpening })]) {
      const line = html.match(/<p[^>]*data-live-copy-status[^>]*>([^<]*)<\/p>/);
      expect(line?.[0]).toContain('role="status"');
      expect(line?.[1]).toBe("");
      // The time left, this one, and the one of the letter card's image.
      expect(html.match(/role="status"/g)).toHaveLength(3);
    }
  });

  it("tells the reader to select the link and copy it by hand after a failure", () => {
    expect(LIVE_COPY.linkCopyFailed).toMatch(/not copied.*select the link.*copy it by hand/i);
  });

  it("copies the text and returns true", async () => {
    const writeText = vi.fn(async () => undefined);
    expect(await copyText({ writeText }, LINK)).toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(LINK);
  });

  it("returns false when the write is rejected", async () => {
    const writeText = () => Promise.reject(new Error("denied"));
    expect(await copyText({ writeText }, LINK)).toBe(false);
  });

  it("returns false when the write throws", async () => {
    const writeText = () => {
      throw new Error("blocked");
    };
    expect(await copyText({ writeText }, LINK)).toBe(false);
  });

  it("returns false when the browser has no clipboard", async () => {
    expect(await copyText(undefined, LINK)).toBe(false);
  });
});

describe("startRemainingTimer", () => {
  const OPENS_MS = Date.parse(OPENS_AT);

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Starts the timer `msLeft` before the opening time and counts its updates. */
  function start(msLeft: number) {
    vi.setSystemTime(OPENS_MS - msLeft);
    const onUpdate = vi.fn();
    const stop = startRemainingTimer(() => OPENS_MS - Date.now(), onUpdate);
    return { onUpdate, stop };
  }

  it("updates at once, then once a minute", () => {
    const { onUpdate, stop } = start(60 * 60_000);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(59_999);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onUpdate).toHaveBeenCalledTimes(2);
    stop();
  });

  it("updates each second in the last minute and stops at the opening time", () => {
    const { onUpdate } = start(3_000);
    vi.advanceTimersByTime(2_999);
    expect(onUpdate).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(1);
    expect(onUpdate).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reads the clock again at each step, so a clock that jumped ahead ends it", () => {
    const { onUpdate } = start(60 * 60_000);
    vi.setSystemTime(OPENS_MS + 1);
    vi.advanceTimersByTime(60_000);
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never stops on a reading from before the opening time", () => {
    // Every clock read takes a millisecond, so the opening time can fall
    // between the timer's read and the update's own.
    for (const msLeft of [1, 2, 3, 4]) {
      let now = OPENS_MS - msLeft;
      let shown = 0;
      startRemainingTimer(
        () => OPENS_MS - now++,
        () => {
          shown = now++;
        },
      );
      vi.advanceTimersByTime(60_000);
      expect(vi.getTimerCount()).toBe(0);
      expect(shown).toBeGreaterThanOrEqual(OPENS_MS);
    }
  });

  it("clears its timer when stopped", () => {
    const { onUpdate, stop } = start(10_000);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(20_000);
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("starts no timer after the opening time or without a valid one", () => {
    start(0);
    start(-1);
    startRemainingTimer(() => Number.NaN, vi.fn());
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("SealedView — backup-key reminder", () => {
  it("shows the key reminder for a backup seal", () => {
    expect(renderText({ state: sealed({ factors: "backup" }) })).toContain(
      LIVE_COPY.keyReminder,
    );
  });

  it("shows the key reminder for a both seal", () => {
    expect(renderText({ state: sealed({ factors: "both" }) })).toContain(
      LIVE_COPY.keyReminder,
    );
  });

  it("hides the key reminder for a passkey-only seal", () => {
    expect(renderText({ state: sealed({ factors: "passkey" }) })).not.toContain(
      LIVE_COPY.keyReminder,
    );
  });

  it("never renders the key itself after a backup seal, only the reminder", () => {
    const html = renderHtml({ state: sealed({ factors: "backup" }) });
    expect(html).not.toContain("data-live-key");
    expect(html).not.toContain("keyGroup");
    expect(html).not.toMatch(/[A-Z0-9]{4}-[A-Z0-9]{4}/);
    expect(html).toContain(LIVE_COPY.keyReminder);
  });
});

describe("SealedView — shows no letter text or figure (R15.13)", () => {
  it("renders none of a sample letter text or figure value", () => {
    const sampleLetter = "Dear future self, the autumn was quiet.";
    const sampleFigure = "3.412";
    // These are never passed to SealedView, which has no props for them; the
    // check guards against a future change that leaks them in.
    const html = renderHtml();
    expect(html).not.toContain(sampleLetter);
    expect(html).not.toContain(sampleFigure);
  });
});

describe("SealedView — backup key card offer (R21.3, R21.4)", () => {
  const KEY_TEXT = "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A";

  it("offers no card for a passkey-only letter, even when a key is held", () => {
    const html = renderHtml({ state: sealed({ factors: "passkey" }), getBackupKeyText: () => KEY_TEXT });
    expect(html).not.toContain("data-live-backup-offer");
    expect(html).not.toContain("data-live-backup-card");
  });

  it("offers the card for a backup-only letter while the key is held", () => {
    const html = renderHtml({ state: sealed({ factors: "backup" }), getBackupKeyText: () => KEY_TEXT });
    expect(html).toContain("data-live-backup-offer");
    expect(html).toContain(LIVE_COPY.backupCardShow);
  });

  it("offers the card for a letter sealed with both wraps while the key is held", () => {
    const html = renderHtml({ state: sealed({ factors: "both" }), getBackupKeyText: () => KEY_TEXT });
    expect(html).toContain("data-live-backup-offer");
  });

  it("offers no card when the key is no longer held", () => {
    const html = renderHtml({ state: sealed({ factors: "backup" }), getBackupKeyText: () => null });
    expect(html).not.toContain("data-live-backup-offer");
  });

  it("shows the card markup only after the writer asks for it, so the offer alone shows no key", () => {
    const html = renderHtml({ state: sealed({ factors: "both" }), getBackupKeyText: () => KEY_TEXT });
    expect(html).not.toContain("data-live-backup-card");
    expect(html).not.toContain("data-live-key");
    expect(html).not.toContain(KEY_TEXT);
  });
});

describe("SealedView — the finish gate for a held backup key", () => {
  const KEY_TEXT = "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A";
  const HELD = ["backup", "both"] as const;

  function renderGate(
    factors: SealedState["factors"],
    gate: Partial<KeepGateState> = {},
    overrides: Partial<SealedViewProps> = {},
  ): string {
    keepStub.gate = { ...INITIAL_KEEP_GATE, ...gate };
    keepStub.guard = [];
    return renderHtml({
      state: sealed({ factors }),
      getBackupKeyText: () => KEY_TEXT,
      nowMs: atOpening,
      ...overrides,
    });
  }

  it.each(HELD)("asks for the card first and shows no key text (%s)", (factors) => {
    const html = renderGate(factors);
    expect(html).toContain(LIVE_COPY.keepOpenFirst);
    expect(html).toContain("data-live-backup-offer");
    expect(html).not.toContain("data-live-keep-confirm");
    expect(html).not.toContain("data-live-backup-card");
    for (const group of KEY_TEXT.split("-")) expect(html).not.toContain(group);
    expect(html).not.toContain("#k=");
  });

  it.each(HELD)("shows the card, then the checkbox, once opened (%s)", (factors) => {
    const html = renderGate(factors, { cardOpened: true });
    expect(html).not.toContain("data-live-backup-offer");
    const card = html.indexOf("data-live-backup-card");
    expect(card).toBeGreaterThan(-1);
    // The gate is after the end of the printed card, in a group print hides.
    const afterCard = html.slice(html.indexOf("</section>", card));
    expect(afterCard).toMatch(/^<\/section><\/div><div class="[^"]*noPrint/);
    expect(afterCard).toContain("data-live-keep-confirm");
  });

  it.each(HELD)("guards the page until the key is confirmed (%s)", (factors) => {
    const opened = { cardOpened: true };
    const ticked = { cardOpened: true, confirmed: true };
    for (const [gate, active] of [
      [{}, true],
      [opened, true],
      [ticked, false],
      [{ ...ticked, finished: true }, false],
    ] as const) {
      renderGate(factors, gate);
      expect(keepStub.guard, JSON.stringify(gate)).toEqual([active]);
    }
  });

  it.each(HELD)("withholds Go to your letter until the key is confirmed (%s)", (factors) => {
    for (const gate of [{}, { cardOpened: true }]) {
      const html = renderGate(factors, gate);
      expect(html).toContain('data-live-countdown="done"');
      expect(html).not.toContain("data-live-goto");
      expect(html).not.toContain(`href="/l/${LETTER_ID}"`);
    }
    for (const finished of [false, true]) {
      expect(renderGate(factors, { cardOpened: true, confirmed: true, finished })).toContain(
        "data-live-goto",
      );
    }
  });

  it.each([
    ["a passkey-only letter", "passkey", KEY_TEXT],
    ["a backup-only letter whose key is not held", "backup", null],
    ["a both letter whose key is not held", "both", null],
    ["a both letter with an empty key", "both", ""],
  ] as const)("has no gate, no prompt and an open link for %s", (_name, factors, key) => {
    const html = renderGate(factors, {}, { getBackupKeyText: () => key });
    expect(keepStub.guard).toEqual([false]);
    expect(html).not.toContain("data-live-keep-");
    expect(html).not.toContain(LIVE_COPY.keepFinish);
    expect(html).toContain("data-live-goto");
  });
});

describe("SealedView — the U6 sentence", () => {
  it("shows the seal sentence exactly once on the sealed page (U6.1)", () => {
    const text = renderText();
    const count = text.split(LIVE_COPY.sealDrawnFrom).length - 1;
    expect(count).toBe(1);
  });

  it("never says the seal verifies, certifies or proves the letter (U6.2)", () => {
    expect(LIVE_COPY.sealDrawnFrom).not.toMatch(/verif|certif|prove|proof|valid/i);
  });
});
