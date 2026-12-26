import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);
vi.mock("@/components/live/keepsake-files", async (original) => ({
  ...(await original<object>()),
  downloadTextFile: vi.fn(),
}));

import { BackupKeyCard } from "@/components/live/BackupKeyCard";
import { LIVE_COPY } from "@/components/live/copy";
import { downloadTextFile } from "@/components/live/keepsake-files";
import { LetterCard } from "@/components/live/LetterCard";
import { LETTERS_HREF } from "@/components/letters/routes";
import { Header, type HeaderWordmark } from "@/components/shell/Header";
import { Tick } from "@/components/shell/Tick";
import { Wax } from "@/components/wax/Wax";

import { WRITE_COPY } from "./copy";
import { runScreen, type RunningScreen } from "./fake-hooks.test-data";
import { fakePage, type FakePage } from "./fake-page";
import { leavingFor } from "./leaving.test-data";
import { SealedScreen, type SealedScreenProps } from "./SealedScreen";
import { read } from "./source-files.test-data";

const KEY = "ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-234";
const NAME = "The Gothenburg job";
const HASH = "0123456789abcdef".repeat(4);
const leaving = leavingFor();
const sealed: SealedScreenProps["state"] = {
  tag: "sealed",
  letterId: "abc123DEF456ghi789jk",
  sealedAt: "2026-12-24T12:00:00.000Z",
  opensAt: "2027-12-24T12:00:00.000Z",
  offsetMs: 0,
  factors: "both",
  envelopeHash: HASH,
  onShelf: true,
};
const withKey: SealedScreenProps = {
  state: sealed,
  name: NAME,
  wax: "blue",
  timeZone: "UTC",
  appOrigin: "https://letters.example",
  backupKeyText: KEY,
  leaving,
};
const noKey: SealedScreenProps = {
  ...withKey,
  state: { ...sealed, factors: "passkey" },
  backupKeyText: null,
};

const draw = (props: SealedScreenProps) => renderToStaticMarkup(<SealedScreen {...props} />);
const wordsOf = (html: string) =>
  html.replace(/<[^>]*>/g, "|").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").split("|").map((s) => s.trim()).filter(Boolean);

let page: FakePage;
const run = (props: SealedScreenProps) => runScreen(() => SealedScreen(props), []);
const doneShown = (screen: RunningScreen) =>
  screen.has(({ props }) => props.children === WRITE_COPY.done);
const boxShown = (screen: RunningScreen) => screen.has(({ type }) => type === Tick);
function tick(screen: RunningScreen, checked: boolean) {
  const { onChange } = screen.find("box", ({ type }) => type === Tick);
  (onChange as (event: object) => void)({ target: { checked } });
}
/** Presses the wordmark. True when the page took the press from the link. */
function pressWordmark(screen: RunningScreen): boolean {
  const wordmark = screen.find("header", ({ type }) => type === Header).wordmark as HeaderWordmark;
  const preventDefault = vi.fn();
  wordmark.onClick?.({
    button: 0,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    preventDefault,
  } as never);
  return preventDefault.mock.calls.length > 0;
}

beforeEach(() => {
  page = fakePage();
  vi.stubGlobal("window", page);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SealedScreen", () => {
  it("sets the hooks tools/qa reads", () => {
    const html = draw(withKey);
    expect(html).toMatch(/data-look="22" data-screen="sealed"/);
    expect(html).not.toContain("data-fits");
    expect(html.match(/data-card="live-sealed"/g)).toHaveLength(1);
    // One drawn wax counts as two marks (KEEP_UQ1_SEALS).
    expect(html.match(/data-wax-seal=/g)).toHaveLength(2);
    expect(html.match(/data-wax=/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*data-step-heading=""[^>]*tabindex="-1"/);
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("has the words of design.md, in order, with the calendar first", () => {
    expect(wordsOf(draw(withKey))).toEqual([
      "Efterhand",
      "Sealed until",
      "24 December 2027",
      "The Gothenburg job can no longer be changed.",
      "Add the date to my calendar",
      "Save my backup key",
      "Save the letter card",
      "The calendar is your only reminder. Efterhand does not have your email.",
      LIVE_COPY.keepOpenFirst,
    ]);
  });

  it("shows the opening day in the zone the letter was sealed in", () => {
    const at = (opensAt: string, timeZone: string) =>
      wordsOf(draw({ ...withKey, state: { ...sealed, opensAt }, timeZone }));
    // Midnight on 1 May in each zone.
    expect(at("2028-04-30T10:00:00.000Z", "Pacific/Kiritimati")).toContain("1 May 2028");
    expect(at("2028-05-01T10:00:00.000Z", "Pacific/Honolulu")).toContain("1 May 2028");
  });

  it("never says the seal proves or verifies the letter", () => {
    expect(wordsOf(draw(withKey)).join(" ")).not.toMatch(/verif|certif|prove|proof|valid/i);
  });

  it("has one filled button, the calendar", () => {
    const html = draw(withKey);
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(html).toMatch(/data-primary="">Add the date to my calendar</);
  });

  it("shows the letter's own wax", () => {
    const wax = run(withKey).find("wax", ({ type }) => type === Wax);
    expect(wax).toMatchObject({ hash: HASH, wax: "blue", state: "sealed" });
  });

  it("shows a name as it was typed", () => {
    expect(wordsOf(draw({ ...withKey, name: "Cost $& more" }))).toContain(
      "Cost $& more can no longer be changed.",
    );
  });

  it("wraps a name of one long word", () => {
    expect(read("components/write/SealedScreen.module.css")).toMatch(
      /\.text,\s*\.important \{[^}]*overflow-wrap: anywhere/,
    );
  });

  it("offers no way back and no way to change the letter", () => {
    for (const props of [withKey, noKey]) {
      const html = draw(props);
      const controls = [...html.matchAll(/<(?:button|a)\b[^>]*>(.*?)<\/(?:button|a)>/g)].map((m) => m[1]);
      expect(controls.filter((text) => /back$|edit|change|leave/i.test(text ?? ""))).toEqual([]);
      expect(html).not.toMatch(/<(?:textarea|select|input)/);
      const header = run(props).find("header", ({ type }) => type === Header);
      expect(header.action).toBeUndefined();
    }
  });

  it("prints the opened cards and nothing else", () => {
    // The cards' own sheet clears a page that has one. This is for one that has none.
    expect(read("components/write/SealedScreen.module.css")).toMatch(
      /@media print \{\s*\.screenOnly \{\s*display: none !important;/,
    );
    const html = draw(withKey);
    const main = html.slice(html.indexOf('data-card="live-sealed"'));
    // Header, wax and words, each of the three buttons, and the end.
    expect(html.match(/screenOnly/g)).toHaveLength(6);
    expect(main.match(/screenOnly/g)).toHaveLength(5);
  });
});

describe("the calendar file", () => {
  it("is made in the click, and holds no name, letter text or key", () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const screen = run(withKey);
    expect(downloadTextFile).not.toHaveBeenCalled();
    screen.press("Add the date to my calendar");
    expect(fetched).not.toHaveBeenCalled();
    expect(downloadTextFile).toHaveBeenCalledOnce();
    const [text, file, type] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(file).toBe("efterhand-letter-abc123DEF456ghi789jk.ics");
    expect(type).toBe("text/calendar;charset=utf-8");
    // Long lines are folded in the file.
    const unfolded = text.replace(/\r?\n[ \t]/g, "");
    expect(unfolded).toContain("20271224");
    expect(unfolded).toContain("https://letters.example/l/abc123DEF456ghi789jk");
    for (const secret of [NAME, "Gothenburg", KEY, KEY.replace(/-/g, ""), KEY.slice(0, 9), "#k="]) {
      expect(`${unfolded}${file}`).not.toContain(secret);
    }
  });
});

describe("the cards", () => {
  it("offers the backup key only while one is held", () => {
    const offered = (props: SealedScreenProps) => wordsOf(draw(props)).includes("Save my backup key");
    expect(offered(withKey)).toBe(true);
    expect(offered({ ...withKey, state: { ...sealed, factors: "backup" } })).toBe(true);
    expect(offered(noKey)).toBe(false);
    expect(offered({ ...withKey, backupKeyText: null })).toBe(false);
    expect(offered({ ...withKey, backupKeyText: "" })).toBe(false);
    expect(offered({ ...noKey, backupKeyText: KEY })).toBe(false);
  });

  it("shows the key only once its card is opened, in place of the button", () => {
    const html = draw(withKey);
    expect(html).not.toContain(KEY);
    expect(html).not.toContain(KEY.replace(/-/g, ""));
    expect(html).not.toContain(KEY.slice(0, 4));

    const screen = run(withKey);
    expect(screen.has(({ props }) => Object.values(props).includes(KEY))).toBe(false);
    screen.press("Save my backup key");
    expect(screen.find("key card", ({ type }) => type === BackupKeyCard)).toEqual({
      letterId: sealed.letterId,
      appOrigin: withKey.appOrigin,
      keyText: KEY,
      opensAt: sealed.opensAt,
    });
    expect(screen.has(({ props }) => props.children === "Save my backup key")).toBe(false);
    expect(screen.focused()).toBe(LIVE_COPY.backupCardTitle);
  });

  it("opens the letter card with the letter's wax, and leaves the gate shut", () => {
    const screen = run(withKey);
    expect(screen.has(({ type }) => type === LetterCard)).toBe(false);
    screen.press("Save the letter card");
    expect(screen.find("letter card", ({ type }) => type === LetterCard)).toEqual({
      letterId: sealed.letterId,
      appOrigin: withKey.appOrigin,
      opensAt: sealed.opensAt,
      envelopeHash: HASH,
      wax: "blue",
    });
    expect(screen.focused()).toBe(LIVE_COPY.letterCardTitle);
    expect(boxShown(screen)).toBe(false);
    expect(doneShown(screen)).toBe(false);
  });
});

describe("a letter that is not under Your letters", () => {
  const line = WRITE_COPY.notOnShelf;

  it.each(["passkey", "both", "backup"] as const)("says so when it was sealed with %s", (factors) => {
    expect(wordsOf(draw({ ...withKey, state: { ...sealed, factors, onShelf: false } }))).toContain(line);
    expect(wordsOf(draw({ ...withKey, state: { ...sealed, factors, onShelf: true } }))).not.toContain(line);
  });
});

describe("Done", () => {
  it("waits for the opened card and the ticked box, and goes again when it is unticked", () => {
    const screen = run(withKey);
    const openFirst = () => screen.has(({ props }) => props.children === LIVE_COPY.keepOpenFirst);
    expect([openFirst(), boxShown(screen), doneShown(screen)]).toEqual([true, false, false]);

    screen.press("Save my backup key");
    expect([openFirst(), boxShown(screen), doneShown(screen)]).toEqual([false, true, false]);
    expect(screen.find("box", ({ type }) => type === Tick)).toMatchObject({
      name: "key-saved",
      label: "I have saved this key",
      checked: false,
    });

    tick(screen, true);
    expect([boxShown(screen), doneShown(screen)]).toEqual([true, true]);
    expect(screen.find("box", ({ type }) => type === Tick).checked).toBe(true);

    tick(screen, false);
    expect([boxShown(screen), doneShown(screen)]).toEqual([true, false]);
  });

  it("shows at once without a held key", () => {
    for (const props of [noKey, { ...withKey, backupKeyText: null }]) {
      const screen = run(props);
      expect([boxShown(screen), doneShown(screen)]).toEqual([false, true]);
      expect(wordsOf(draw(props))).not.toContain(LIVE_COPY.keepOpenFirst);
    }
  });

  it("goes to Your letters, or home while that page is not built", () => {
    const target = (props: SealedScreenProps) =>
      /<a\b[^>]*href="([^"]*)"[^>]*>Done<\/a>/.exec(draw(props))?.[1];
    expect(target({ ...noKey, lettersPage: true })).toBe(LETTERS_HREF);
    expect(target({ ...noKey, lettersPage: false })).toBe("/");
    // LETTERS_PAGE_BUILT, which routes.test.ts checks against the page itself.
    expect(target(noKey)).toBe(LETTERS_HREF);
  });
});

describe("a press on Done", () => {
  const goTo = vi.fn();
  const done = () =>
    run({ ...noKey, leaving: { ...leaving, goTo } }).find(
      "Done",
      ({ props }) => props.children === WRITE_COPY.done,
    ).onClick as (event: object) => void;
  const press = { button: 0, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };

  it("goes through the page, which knows of the extra history entry", () => {
    const preventDefault = vi.fn();
    done()({ ...press, preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(goTo).toHaveBeenCalledExactlyOnceWith(LETTERS_HREF);
  });

  it("is the browser's when it opens a new tab", () => {
    const preventDefault = vi.fn();
    done()({ ...press, ctrlKey: true, preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(goTo).not.toHaveBeenCalled();
  });
});

describe("leaving", () => {
  const guarded = () => page.listening.includes("beforeunload");

  it("asks until the key is said to be saved, and again when that is taken back", () => {
    const screen = run(withKey);
    expect(guarded()).toBe(true);
    screen.press("Save my backup key");
    expect(guarded()).toBe(true);
    tick(screen, true);
    expect(guarded()).toBe(false);
    tick(screen, false);
    expect(guarded()).toBe(true);
    screen.unmount();
    expect(guarded()).toBe(false);
  });

  it("never asks without a held key", () => {
    run(noKey);
    expect(guarded()).toBe(false);
  });

  it("takes the wordmark home by a full page load only while the key is at risk", () => {
    const screen = run(withKey);
    expect(pressWordmark(screen)).toBe(true);
    expect(page.loads).toEqual(["/"]);

    screen.press("Save my backup key");
    tick(screen, true);
    expect(screen.find("header", ({ type }) => type === Header).wordmark).toBe(leaving.wordmark);
    pressWordmark(screen);
    expect(page.loads).toEqual(["/"]);
  });
});
