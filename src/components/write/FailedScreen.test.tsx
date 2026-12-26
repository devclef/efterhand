import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { REAL_COPY } from "@/components/live/copy";

import { WRITE_COPY } from "./copy";
import { FailedScreen, type FailedScreenProps } from "./FailedScreen";
import type { FailureState } from "./failure-rules";
import { runScreen } from "./fake-hooks.test-data";
import { leavingFor } from "./leaving.test-data";

const press = {
  onRetry: vi.fn(),
  onBackupKey: vi.fn(),
  onNewPasskey: vi.fn(),
  onChangeNumbers: vi.fn(),
};
type Press = keyof typeof press;

const propsFor = (state: FailureState): FailedScreenProps => ({
  state,
  wax: "green",
  ...press,
  leaving: leavingFor(),
});
const draw = (state: FailureState) => renderToStaticMarkup(<FailedScreen {...propsFor(state)} />);

const failed = (kind: Extract<FailureState, { tag: "failed" }>["kind"], metricId?: string): FailureState => ({
  tag: "failed",
  kind,
  passkeyCreated: false,
  ...(metricId ? { metricId } : {}),
});

interface Row {
  row: string;
  state: FailureState;
  cause: string;
  text: string;
  /** The filled button first, then the text button. */
  buttons: [label: string, does: Press][];
}

const NETWORK = "Your letter was not sealed. Check your connection and try again.";

/** The table of design.md, word for word, and invalid_date, which is not in it. */
const ROWS: Row[] = [
  {
    row: "cancelled or timed out",
    state: { tag: "cancelled" },
    cause: "cancelled",
    text: "You closed the prompt, or it timed out. Your letter is still here.",
    buttons: [["Try again", "onRetry"], ["Seal with a backup key instead", "onBackupKey"]],
  },
  {
    row: "had a passkey, none found",
    state: { tag: "cancelled", askedForExisting: true },
    cause: "cancelled",
    text: "Your device found no Efterhand passkey. Your letter is still here.",
    buttons: [["Make a new passkey", "onNewPasskey"], ["Try again", "onRetry"]],
  },
  {
    row: "this device can't lock with a passkey",
    state: { tag: "cannot_lock", passkeyCreated: false },
    cause: "cannot_lock",
    text: "This device cannot lock a letter with a passkey. A backup key works just as well.",
    buttons: [["Seal with a backup key", "onBackupKey"], ["Try again", "onRetry"]],
  },
  {
    row: "network",
    state: failed("network"),
    cause: "failed-network",
    text: NETWORK,
    buttons: [["Try again", "onRetry"]],
  },
  {
    row: "server",
    state: failed("server"),
    cause: "failed-server",
    text: NETWORK,
    buttons: [["Try again", "onRetry"]],
  },
  {
    row: "busy",
    state: failed("busy"),
    cause: "failed-busy",
    text: "Efterhand is busy right now. Try again later. Your letter is still here.",
    buttons: [["Try again", "onRetry"]],
  },
  {
    row: "clock off",
    state: failed("clock"),
    cause: "failed-clock",
    text: "Your device clock is off by too much. Check your device time and try again.",
    buttons: [["Try again", "onRetry"]],
  },
  {
    row: "date too soon",
    state: failed("too_early"),
    cause: "failed-too_early",
    text: "A letter must open at least three months after it is sealed.",
    buttons: [["Choose another date", "onRetry"]],
  },
  {
    row: "date refused",
    state: failed("invalid_date"),
    cause: "failed-invalid_date",
    text: "Efterhand could not seal the letter with that date. Choose another date and try again. Your letter is still here.",
    buttons: [["Choose another date", "onRetry"]],
  },
  {
    row: "a figure is gone",
    state: failed("missing_then", "us-diesel"),
    cause: "failed-missing_then",
    text: "No figure is available for a gallon of diesel. Choose different figures and try again.",
    buttons: [["Change the numbers", "onChangeNumbers"]],
  },
];

/** Every piece of text on the page, in order. */
const words = (html: string) => html.replace(/<[^>]*>/g, "|").split("|").filter(Boolean);

beforeEach(() => vi.clearAllMocks());

describe.each(ROWS)("Nothing was sealed: $row", ({ state, cause, text, buttons }) => {
  const html = draw(state);

  it("has the heading, the text and the buttons, and nothing else", () => {
    expect(words(html)).toEqual(["Efterhand", "Nothing was sealed", text, ...buttons.map(([label]) => label)]);
  });

  it("fills the first button and underlines the other", () => {
    const drawn = [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)];
    expect(drawn.map(([, attributes, label]) => [label, attributes?.includes("data-primary")])).toEqual(
      buttons.map(([label], i) => [label, i === 0]),
    );
    expect(html).not.toMatch(/<button[^>]*disabled/);
  });

  it("does what each button says, and nothing before a press", () => {
    const screen = runScreen(() => FailedScreen(propsFor(state)), []);
    for (const call of Object.values(press)) expect(call).not.toHaveBeenCalled();
    for (const [label, does] of buttons) {
      vi.clearAllMocks();
      screen.press(label);
      for (const [name, call] of Object.entries(press)) {
        expect(call, `${label}: ${name}`).toHaveBeenCalledTimes(name === does ? 1 : 0);
      }
    }
  });

  it("sets the hooks tools/qa reads, and blank wax in the picked colour", () => {
    expect(html).toMatch(/data-look="22" data-screen="failed" data-fits=""/);
    expect(html.match(/data-look=/g)).toHaveLength(1);
    expect(html).toContain(`data-live-failure="${cause}"`);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*data-step-heading=""[^>]*tabindex="-1"/);
    expect(html).toContain('data-wax="blank"');
    expect(html).toContain("/wax/green-blank");
  });

  it("holds nothing of a sealed letter and nothing of the old look", () => {
    for (const sealed of [
      WRITE_COPY.sealedUntil,
      WRITE_COPY.noLongerChanged.replace("{name}", ""),
      WRITE_COPY.addToCalendar,
      WRITE_COPY.saveBackupKey,
      WRITE_COPY.saveLetterCard,
      WRITE_COPY.onlyReminder,
      WRITE_COPY.done,
    ]) {
      expect(words(html).join("|"), sealed).not.toContain(sealed);
    }
    expect(html).not.toMatch(/Sealed until|data-live-link|data-live-key|data-live-backup|\.ics|calendar/i);
    expect(html).not.toMatch(/data-soil-strip|data-live-stepper|data-topbar|data-ghost/);
  });
});

describe("the passkey a device may have kept", () => {
  it("is mentioned only when one was made", () => {
    expect(words(draw({ tag: "cannot_lock", passkeyCreated: true }))).toContain(REAL_COPY.passkeyDeleteNote);
    expect(draw({ tag: "cannot_lock", passkeyCreated: false })).not.toContain(REAL_COPY.passkeyDeleteNote);
  });
});

describe("the leave question", () => {
  it("sits inside the screen's own data-look root", () => {
    const state: FailureState = { tag: "cancelled" };
    const html = renderToStaticMarkup(<FailedScreen {...propsFor(state)} leaving={leavingFor(true)} />);
    expect(html.indexOf("Leave without sealing?")).toBeGreaterThan(html.indexOf('data-look="22"'));
  });
});
