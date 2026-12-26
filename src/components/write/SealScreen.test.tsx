import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { SEAL_PRESS_HOLD_MS, SEAL_PRESS_SETTLE_MS } from "@/components/live/press/constants";
import { Page } from "@/components/shell/Page";
import { Wax } from "@/components/wax/Wax";

import { WRITE_COPY } from "./copy";
import { runScreen } from "./fake-hooks.test-data";
import { leavingFor } from "./leaving.test-data";
import { SealScreen, type SealScreenProps, type SealStage } from "./SealScreen";
import { read } from "./source-files.test-data";

const HASH = "3f".repeat(32);
const WAITING: SealStage = { kind: "waiting" };
const SEALING: SealStage = { kind: "sealing" };
const STORED: SealStage = { kind: "stored", envelopeHash: HASH };

let page: EventTarget;
let now: number;
let frames: (() => void)[];
let reducedMotion: boolean;

beforeEach(() => {
  now = 1000;
  frames = [];
  reducedMotion = false;
  page = Object.assign(new EventTarget(), {
    matchMedia: () => Object.assign(new EventTarget(), { matches: reducedMotion }),
  });
  vi.stubGlobal("window", page);
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("requestAnimationFrame", (frame: () => void) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", () => void (frames = []));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function mount(over: Partial<SealScreenProps> = {}) {
  let changed: Partial<SealScreenProps> = over;
  const set = (more: Partial<SealScreenProps>) => {
    changed = { ...changed, ...more };
    running.render();
  };
  const calls = {
    onCreatePress: vi.fn(),
    onExistingPress: vi.fn(),
    onBack: vi.fn(),
    onContinue: vi.fn(),
    onWaxChange: vi.fn(),
    onOpensOnChange: vi.fn(),
  };
  const props = (): SealScreenProps => ({
    stage: { kind: "ready" },
    loaded: true,
    problem: "",
    opensOn: "2027-12-24",
    nowMs: Date.parse("2026-12-24T12:00:00Z"),
    zone: { timeZone: "UTC", fallback: false },
    wax: "blue",
    backup: "key",
    onBackupChange: (backup) => set({ backup }),
    existingPasskey: false,
    onExistingPasskeyChange: (existingPasskey) => set({ existingPasskey }),
    leaving: leavingFor(),
    ...calls,
    ...changed,
  });
  const Screen = SealScreen as (props: SealScreenProps) => ReactModule.ReactNode;
  const running = runScreen(() => Screen(props()), []);
  const press = () => running.find("wax button", ({ props: its }) => "data-press" in its);
  const wax = () => running.find("wax", ({ type }) => type === Wax);
  const text = (value: unknown): string =>
    Array.isArray(value) ? value.map(text).join("|") : typeof value === "string" ? value
      : value && typeof value === "object" && "props" in value ? text((value.props as { children?: unknown }).children) : "";
  return {
    ...running,
    ...calls,
    set,
    press,
    wax,
    down: () =>
      (press().onPointerDown as (event: object) => void)({ pointerId: 1, currentTarget: { setPointerCapture() {} } }),
    wait(ms: number) {
      now += ms;
      for (const frame of frames.splice(0)) frame();
    },
    release: (type = "pointerup") => page.dispatchEvent(new Event(type)),
    click: (detail: number) => (press().onClick as (event: object) => void)({ detail }),
    tick: (name: string, checked: boolean) =>
      (running.find(name, ({ props: its }) => its.name === name).onChange as (event: object) => void)({
        target: { checked },
      }),
    /** The words under the wax, then what is only read out. */
    status: () => text(running.find("status", ({ props: its }) => its.role === "status").children).split("|"),
    sunk: () => {
      const { ref } = running.find("holder", ({ type, props: its }) => type === "span" && !!its.ref);
      return Number((ref as { current: { style: Record<string, string> } }).current.style["--press-progress"]);
    },
    html: () => renderToStaticMarkup(<SealScreen {...props()} />),
  };
}

const plain = (html: string) => html.replace(/<[^>]*>/g, "\n").replace(/\n+/g, "\n");
const pressTag = (html: string) => /<button[^>]*data-press=""[^>]*>/.exec(html)?.[0] ?? "";

describe("the hooks and words", () => {
  let html: string;
  beforeEach(() => {
    html = mount().html();
  });

  it("sets what tools/qa reads", () => {
    expect(html).toMatch(/data-look="22" data-screen="seal" data-fits=""/);
    expect(pressTag(html)).toContain('aria-label="Hold to seal"');
    expect(pressTag(html)).toContain('type="button"');
    expect(html).toContain('data-wax="blank"');
    expect(html).not.toContain("data-primary");
  });

  it("is one 420 px column", () => {
    expect(mount().find("page", ({ type }) => type === Page)).toMatchObject({ layout: "phone", fits: true });
  });

  it("shows the words, the ticked backup box and Back", () => {
    for (const words of [
      "Hold to seal",
      "Save a backup key too. If you lose your passkey, nothing else opens this letter.",
      "I already have an Efterhand passkey",
      "Back",
    ]) {
      expect(plain(html)).toContain(`\n${words}\n`);
    }
    expect(html).toMatch(/<input[^>]*name="backup"[^>]*checked=""/);
    expect(html).not.toContain("no-backup-understood");
    const screen = mount();
    (screen.find("header", ({ props }) => "wordmark" in props).action as { onClick: () => void }).onClick();
    expect(screen.onBack).toHaveBeenCalledOnce();
  });

  it.each<[string, SealStage]>([
    ["ready", { kind: "ready" }],
    ["waiting", WAITING],
    ["sealing", SEALING],
    ["stored", STORED],
  ])("has one h1 and one filled button at most when %s", (_name, stage) => {
    const drawn = mount({ stage }).html();
    expect(drawn.match(/<h1/g)).toHaveLength(1);
    expect(drawn.match(/data-primary/g) ?? []).toHaveLength(stage.kind === "stored" ? 1 : 0);
  });
});

describe("pressing the wax", () => {
  it("does nothing on a short press, and comes back in 300 ms", () => {
    const screen = mount();
    screen.down();
    screen.wait(450);
    expect(screen.status()[0]).toBe("Keep holding");
    expect(screen.sunk()).toBe(0.5);
    screen.release();
    expect(screen.status()[0]).toBe("Hold to seal");
    screen.wait(SEAL_PRESS_SETTLE_MS / 2);
    expect(screen.sunk()).toBe(0.25);
    screen.wait(SEAL_PRESS_SETTLE_MS / 2);
    expect(screen.sunk()).toBe(0);
    // The click that a browser sends after the release.
    screen.click(1);
    expect(screen.onCreatePress).not.toHaveBeenCalled();
  });

  it("starts the prompt inside the release of a full hold, not before and once", () => {
    const screen = mount();
    screen.down();
    screen.wait(SEAL_PRESS_HOLD_MS);
    expect(screen.wax().state).toBe("pressed");
    screen.wait(5000);
    expect(screen.onCreatePress).not.toHaveBeenCalled();
    screen.release();
    expect(screen.onCreatePress).toHaveBeenCalledOnce();
    screen.click(1);
    expect(screen.onCreatePress).toHaveBeenCalledOnce();
  });

  it("starts nothing when the browser cancels the press", () => {
    const screen = mount();
    screen.down();
    screen.wait(SEAL_PRESS_HOLD_MS);
    screen.release("pointercancel");
    expect(screen.onCreatePress).not.toHaveBeenCalled();
    expect(screen.wax().state).toBe("blank");
    expect(screen.status()[0]).toBe("Hold to seal");
  });

  it("seals on one key press or assistive-technology click", () => {
    const screen = mount();
    screen.click(0);
    screen.click(0);
    expect(screen.onCreatePress).toHaveBeenCalledOnce();
  });

  it("takes a new press after it is ready again", () => {
    const screen = mount();
    screen.click(0);
    screen.set({ stage: WAITING });
    screen.set({ stage: { kind: "ready" } });
    screen.click(0);
    expect(screen.onCreatePress).toHaveBeenCalledTimes(2);
  });

  it("uses the passkey the writer has when switched, and offers the way back", () => {
    const screen = mount();
    const button = () => screen.find("switch", ({ props }) => "data-existing-passkey" in props);
    expect(button().children).toBe("I already have an Efterhand passkey");
    (button().onClick as () => void)();
    expect(button().children).toBe("Make a new passkey instead");
    screen.click(0);
    expect(screen.onExistingPress).toHaveBeenCalledOnce();
    expect(screen.onCreatePress).not.toHaveBeenCalled();
    (button().onClick as () => void)();
    expect(button().children).toBe("I already have an Efterhand passkey");
  });
});

describe("reduced motion", () => {
  it("seals on one plain click, with no hold and no sinking", () => {
    reducedMotion = true;
    const screen = mount();
    screen.down();
    screen.wait(SEAL_PRESS_HOLD_MS);
    expect(screen.status()[0]).toBe("Hold to seal");
    expect(screen.sunk()).toBe(0);
    screen.release();
    expect(screen.onCreatePress).not.toHaveBeenCalled();
    screen.click(1);
    expect(screen.onCreatePress).toHaveBeenCalledOnce();
  });

  it("turns every movement of the sheet off", () => {
    const css = read("components/write/SealScreen.module.css");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.seal \{\s*transform: none;\s*transition: none;/);
    expect(css).toContain("scale(calc(1 - 0.07 * var(--press-progress, 0)))");
    expect(css).not.toMatch(/animation|@keyframes/);
    // After the base rule, or it would lose to it.
    expect(css.indexOf("prefers-reduced-motion")).toBeGreaterThan(css.indexOf(".stored {"));
  });
});

describe("what holds the wax back", () => {
  it("asks for the second box without a backup key, and says so on a press", () => {
    const screen = mount();
    screen.tick("backup", false);
    const html = screen.html();
    expect(html).toMatch(/<input[^>]*name="no-backup-understood"/);
    expect(html).not.toMatch(/<input[^>]*name="no-backup-understood"[^>]*checked/);
    expect(plain(html)).toContain("\nI understand that a lost passkey means a lost letter.\n");

    const tag = pressTag(html);
    expect(tag).toContain('aria-disabled="true"');
    expect(tag).not.toMatch(/ disabled|tabindex/i);
    const id = / aria-describedby="([^"]+)"/.exec(tag)?.[1];
    expect(html).toContain(`<p id="${id}"`);
    expect(screen.find("reason", ({ props }) => props.id === "id-reason").children).toBe(WRITE_COPY.understandFirst);

    expect(screen.status()[1]).toBe("");
    screen.down();
    screen.wait(SEAL_PRESS_HOLD_MS);
    screen.release();
    screen.click(1);
    const first = screen.status()[1];
    expect(first).toBe(WRITE_COPY.understandFirst);
    screen.click(0);
    const second = screen.status()[1];
    expect(second?.trim()).toBe(WRITE_COPY.understandFirst);
    // Different, or a screen reader stays silent the second time.
    expect(second).not.toBe(first);
    expect(screen.onCreatePress).not.toHaveBeenCalled();

    screen.tick("no-backup-understood", true);
    expect(screen.press()).toMatchObject({ "aria-disabled": false, "aria-describedby": undefined });
    expect(screen.status()[1]).toBe("");
    screen.click(0);
    expect(screen.onCreatePress).toHaveBeenCalledOnce();
  });

  it("asks again after the backup key was ticked in between", () => {
    const screen = mount({ backup: "none-understood" });
    screen.tick("backup", true);
    expect(screen.has(({ props }) => props.name === "no-backup-understood")).toBe(false);
    screen.tick("backup", false);
    expect(screen.press()["aria-disabled"]).toBe(true);
  });

  it("waits for a date that can be used, and for the code that seals", () => {
    const screen = mount();
    const picker = () => screen.find("picker", ({ props }) => "onUnfinished" in props);
    (picker().onUnfinished as (unfinished: boolean) => void)(true);
    screen.click(0);
    expect(screen.status()[1]).toBe(WRITE_COPY.dateFirst);
    (picker().onUnfinished as (unfinished: boolean) => void)(false);
    screen.set({ loaded: false });
    screen.click(0);
    expect(screen.status()[1]?.trim()).toBe(WRITE_COPY.sealLoading);
    expect(screen.onCreatePress).not.toHaveBeenCalled();
  });
});

describe("a letter that can't be sealed as it is", () => {
  it("names the first date once the picked one became too early, and seals after a new pick", () => {
    const screen = mount({ opensOn: "2027-03-25" });
    expect(screen.press()["aria-disabled"]).toBe(false);
    screen.set({ nowMs: Date.parse("2026-12-25T12:00:00Z") });
    screen.click(0);
    const words = WRITE_COPY.openingTooSoon.replace("{date}", "26 March 2027");
    expect(screen.status()[1]).toBe(words);
    expect(screen.find("reason", ({ props }) => props.id === "id-reason").children).toBe(words);
    expect(screen.onCreatePress).not.toHaveBeenCalled();
    screen.set({ opensOn: "2027-03-26" });
    screen.click(0);
    expect(screen.onCreatePress).toHaveBeenCalledOnce();
  });

  it("says what to change on an earlier screen", () => {
    const screen = mount({ problem: WRITE_COPY.letterEmpty });
    screen.click(0);
    expect(screen.status()[1]).toBe(WRITE_COPY.letterEmpty);
    expect(plain(screen.html())).toContain(`\n${WRITE_COPY.letterEmpty}\n`);
    expect(screen.onCreatePress).not.toHaveBeenCalled();
  });
});

describe("after the hold", () => {
  it("says Waiting for your device, then Sealing, in the same live region", () => {
    const screen = mount();
    screen.click(0);
    screen.set({ stage: WAITING });
    expect(screen.status()[0]).toBe("Waiting for your device");
    screen.set({ stage: SEALING });
    expect(screen.status()[0]).toBe("Sealing");
    screen.set({ stage: STORED });
    expect(screen.status()[0]).toBe("This seal is yours alone");
  });

  it.each([WAITING, SEALING])("takes nothing while $kind", (stage) => {
    const screen = mount({ stage });
    const html = screen.html();
    const sets = html.match(/<fieldset[^>]*>.*?<\/fieldset>/g) ?? [];
    expect(sets).toHaveLength(2);
    for (const set of sets) expect(set).toMatch(/^<fieldset disabled=""/);
    // Every control but the wax and the wordmark is in one of them.
    const outside = sets.reduce((rest, set) => rest.replace(set, ""), html);
    expect(outside.match(/<(?:button|input)[^>]*>/g)).toEqual([pressTag(html)]);

    screen.down();
    screen.wait(SEAL_PRESS_HOLD_MS);
    screen.release();
    screen.click(0);
    expect(screen.onCreatePress).not.toHaveBeenCalled();
    expect(screen.status()[1]).toBe("");
  });

  it("marks the button itself as pressed, so the walk in tools/qa can't press it twice", () => {
    expect(pressTag(mount().html())).not.toContain("data-wax");
    for (const stage of [WAITING, SEALING]) {
      const tag = pressTag(mount({ stage }).html());
      expect(tag).toContain('data-wax="pressed"');
      expect(tag).toContain('aria-disabled="true"');
    }
    expect(read("../tools/qa/layout-screens-22.mjs")).toContain(`'[data-press][data-wax="pressed"], [data-wax="sealed"]'`);
  });

  it("takes no focus of its own when it opens: the page moves it to the heading", () => {
    expect(mount({ stage: WAITING }).focused()).toBeNull();
    expect(mount().focused()).toBeNull();
  });
});

describe("the stored letter", () => {
  it.each<SealStage>([{ kind: "ready" }, WAITING, SEALING])("shows no pattern and says nothing is sealed when $kind", (stage) => {
    const screen = mount({ stage });
    expect(screen.wax()).toMatchObject({ hash: null, state: stage.kind === "ready" ? "blank" : "pressed" });
    expect(plain(screen.html())).not.toMatch(/sealed|yours alone|nobody/i);
    expect(screen.html()).not.toContain('data-wax="sealed"');
  });

  it("gives the wax the stored hash, in the chosen colour", () => {
    expect(mount({ stage: STORED }).wax()).toMatchObject({ hash: HASH, state: "sealed", wax: "blue" });
  });

  it("has the news, Continue and nothing to change", () => {
    const screen = mount({ stage: STORED });
    const html = screen.html();
    expect(html.replace(/<[^>]*>/g, "")).toContain("Sealed until 24 December 2027Nobody can open it before then.");
    expect(plain(html)).toContain("\nThis seal is yours alone\n");
    expect(html).toMatch(/<button[^>]*data-primary=""[^>]*>Continue<\/button>/);
    expect(html).not.toMatch(/<input|data-press|>Back<|data-existing-passkey/);
    (screen.find("Continue", ({ props }) => props.children === "Continue").onClick as () => void)();
    expect(screen.onContinue).toHaveBeenCalledOnce();
  });

  it("moves the focus to the heading, and the wax comes back up", () => {
    const screen = mount();
    screen.down();
    screen.wait(SEAL_PRESS_HOLD_MS);
    screen.release();
    screen.set({ stage: SEALING });
    expect(screen.sunk()).toBe(1);
    screen.set({ stage: STORED });
    expect(screen.sunk()).toBe(0);
    // The stand-in node keeps the words the heading had first.
    expect(screen.focused()).toBe(WRITE_COPY.sealHeading);
  });
});
