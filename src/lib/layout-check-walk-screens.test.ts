// The screen walk (GitHub issue #118): each walk step reads the current screen first and drives
// it by its data-screen through the spec 22 hooks. A page with no data-screen yet is waited for.
//
// The pages are stand-ins: `read` returns a scripted screen reading and `run` records the steps,
// so no browser is needed. SCREEN_READ itself is checked against the fixture pages under
// src/test/fixtures/layout-22/ through a tiny DOM stand-in.

import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { sealWalkChoices } from "../../tools/qa/layout-check.mjs";
import {
  BACKUP_ONLY_BOXES,
  END_SCREENS,
  NEW_SCREENS,
  pickScreenDriver,
  runScreenSteps,
  SCREEN_ACTION_MS,
  screenSteps,
  walkScreens,
} from "../../tools/qa/layout-screens-22.mjs";

type Reading = { screen: string | null; sign: string };
type Step = { op: string; sel?: string; sels?: string[]; name?: string | RegExp; text?: string; when?: string; unless?: string; want?: boolean };

const ROOT = resolve(__dirname, "../..");
const source = readFileSync(resolve(ROOT, "tools/qa/layout-check.mjs"), "utf8");
const screensSource = readFileSync(resolve(ROOT, "tools/qa/layout-screens-22.mjs"), "utf8");

const stepsOf = (screen: string, walk: Record<string, unknown> = {}) => screenSteps(screen, walk) as Step[];
const newScreen = (screen: string, extra = ""): Reading => ({ screen, sign: `${screen}|${extra}` });
const NONE: Reading = { screen: null, sign: "none" };

/** A scripted walk: each read returns the next reading; run records each screen's steps. */
function script(readings: Reading[]) {
  let at = 0;
  const ran: { screen: string | null; steps: Step[] }[] = [];
  const read = async () => readings[Math.min(at, readings.length - 1)];
  const wait = async () => {
    at += 1;
    return readings[Math.min(at, readings.length - 1)];
  };
  const run = async (_page: unknown, steps: Step[]) => {
    ran.push({ screen: readings[at].screen, steps });
  };
  return { read, wait, run, ran };
}

/** The selectors and names a screen's steps touch, in order. */
const touched = (steps: Step[]) => steps.map((s) => s.sels?.join(" or ") ?? s.sel ?? String(s.name ?? s.text));

describe("pickScreenDriver", () => {
  it("maps every new data-screen to its new driver", () => {
    for (const screen of NEW_SCREENS) {
      expect(pickScreenDriver({ screen })).toEqual({ kind: "new", screen });
      expect(() => stepsOf(screen, {})).not.toThrow();
    }
  });

  it("drives a data-screen with or without data-look, and has nothing for a page with no data-screen", () => {
    expect(pickScreenDriver({ screen: "seal" })).toEqual({ kind: "new", screen: "seal" });
    expect(pickScreenDriver({ screen: null })).toEqual({ kind: "none" });
    expect(pickScreenDriver(null)).toEqual({ kind: "none" });
  });

  it("names a screen it has no driver for", () => {
    expect(pickScreenDriver({ screen: "numbers" })).toEqual({ kind: "unknown", screen: "numbers" });
  });
});

describe("screenSteps uses the design.md hooks", () => {
  it("letter fills letter-name and letter, then presses the filled button", () => {
    expect(touched(stepsOf("letter", { letter: "Hello" }))).toEqual(['[name="letter-name"]', '[name="letter"]', "[data-primary]"]);
  });

  it("questions fills question-N and answer-N up to 3", () => {
    const sels = touched(stepsOf("questions", {}));
    for (const n of [1, 2, 3]) {
      expect(sels).toContain(`[name="question-${n}"]`);
      expect(sels).toContain(`[name="answer-${n}"]`);
    }
    expect(sels).not.toContain('[name="question-4"]');
    expect(sels.at(-1)).toBe("[data-primary]");
  });

  it("seal sets the backup box, presses and holds [data-press], then goes on once sealed", () => {
    const steps = stepsOf("seal", sealWalkChoices({ passkey: true, card: "offer" }));
    expect(steps.find((s) => s.sel === '[name="backup"]')?.op).toBe("check");
    expect(steps.find((s) => s.sel === "[data-press]")?.op).toBe("hold");
    expect(steps.find((s) => s.sel === "[data-existing-passkey]")).toMatchObject({ op: "existing", want: false });
    expect(steps.at(-1)).toMatchObject({ op: "click", sel: "[data-primary]", when: '[data-wax="sealed"]' });
    const skip = stepsOf("seal", sealWalkChoices({ passkey: true, card: "none" }));
    expect(skip.find((s) => s.sel === '[name="backup"]')?.op).toBe("uncheck");
  });

  it("seal switches to one passkey prompt when the walk has a passkey", () => {
    expect(stepsOf("seal", { existingPasskey: true }).find((s) => s.sel === "[data-existing-passkey]")).toMatchObject({ want: true });
  });

  it("confirm, backup-only, sealed, unlock and remember use their hooks", () => {
    expect(touched(stepsOf("confirm"))).toEqual(["[data-primary]"]);
    expect(touched(stepsOf("backup-only"))).toEqual(['[name="no-backup-understood"] or [name="key-saved"]', "[data-primary]"]);
    expect(touched(stepsOf("sealed"))).toContain('[name="key-saved"]');
    expect(touched(stepsOf("unlock", { backupKey: "K" }))).toContain('[name="backup-key"]');
    expect(stepsOf("unlock", { backupKey: "K" }).find((s) => s.sel === '[name="backup-key"]')?.text).toBe("K");
  });

  it("remember fills one answer per visit, in order", () => {
    const walk = { remember: ["first", "second"] };
    expect(stepsOf("remember", walk)[0]).toMatchObject({ sel: '[name="remember"]', text: "first" });
    expect(stepsOf("remember", walk)[0]).toMatchObject({ text: "second" });
  });

  it("waiting checks still sealed and reveal checks the result", () => {
    expect(touched(stepsOf("waiting"))).toEqual(["Still sealed", '[name="backup-key"]']);
    expect(stepsOf("waiting")[1].op).toBe("expectAbsent");
    expect(touched(stepsOf("reveal"))).toEqual(["You remembered", "You wrote"]);
  });

  it("a backup-key walk takes the backup key on Nothing was sealed; a passkey walk stops", () => {
    expect(stepsOf("failed", { passkey: false })[0].op).toBe("click");
    expect(stepsOf("failed", { passkey: true })[0].op).toBe("fail");
  });
});

describe("the box on Backup key only", () => {
  /** A stand-in page that shows only the controls in `visible` and records what is ticked and pressed. */
  function boxPage(visible: string[]) {
    const did: string[] = [];
    const locator = (sel: string) => {
      const act = (what: string) => async () => {
        if (!visible.includes(sel)) throw new Error(`${what} on hidden ${sel}`);
        did.push(`${what} ${sel}`);
      };
      const loc = { first: () => loc, isVisible: async () => visible.includes(sel), check: act("check"), click: act("click") };
      return loc;
    };
    return { page: { locator }, did };
  }

  for (const box of ['[name="no-backup-understood"]', '[name="key-saved"]']) {
    it(`ticks ${box} when that is the box shown, then goes on`, async () => {
      expect(BACKUP_ONLY_BOXES).toContain(box);
      const { page, did } = boxPage([box, "[data-primary]"]);
      await runScreenSteps(page, stepsOf("backup-only"));
      expect(did).toEqual([`check ${box}`, "click [data-primary]"]);
    });
  }

  it("stops and names both boxes when neither is shown, without pressing the filled button", async () => {
    const { page, did } = boxPage(["[data-primary]"]);
    await expect(runScreenSteps(page, stepsOf("backup-only"))).rejects.toThrow(
      'no box to tick on data-screen="backup-only": neither [name="no-backup-understood"] nor [name="key-saved"] is visible',
    );
    expect(did).toEqual([]);
  }, SCREEN_ACTION_MS * 2);

  it("leaves the Sealed screen on key-saved alone, still optional", () => {
    expect(stepsOf("sealed")).toEqual([{ op: "check", sel: '[name="key-saved"]', ifPresent: true }]);
  });
});

describe("walkScreens", () => {
  it("drives the new seal screens to Sealed, with two passkey prompts (confirm)", async () => {
    const s = script([newScreen("letter"), newScreen("questions"), newScreen("seal"), newScreen("confirm"), newScreen("sealed")]);
    const r = await walkScreens({}, {}, { until: ["sealed"], read: s.read, run: s.run, wait: s.wait });
    expect(r).toEqual({ ended: "sealed", trail: ["letter", "questions", "seal", "confirm", "sealed"] });
  });

  it("drives Seal again while the wax changes, and reaches Sealed with one prompt", async () => {
    const s = script([newScreen("seal", "blank"), newScreen("seal", "pressed"), newScreen("seal", "sealed"), newScreen("sealed")]);
    const r = await walkScreens({}, {}, { until: ["sealed"], read: s.read, run: s.run, wait: s.wait });
    expect(r.trail).toEqual(["seal", "seal", "seal", "sealed"]);
  });

  it("waits for a page that has no data-screen yet, then drives it", async () => {
    const s = script([NONE, newScreen("unlock"), newScreen("remember", "q1"), newScreen("remember", "q2"), newScreen("reveal")]);
    const walk = { backupKey: "K", remember: ["a", "b"] };
    const r = await walkScreens({}, walk, { read: s.read, run: s.run, wait: s.wait });
    expect(r).toEqual({ ended: "reveal", trail: ["unlock", "remember", "remember", "reveal"] });
    expect(s.ran.map((x) => x.screen)).toEqual(["unlock", "remember", "remember", "reveal"]);
    expect(s.ran.slice(1, 3).map((x) => x.steps[0].text)).toEqual(["a", "b"]);
  });

  it("has no old driver option left", () => {
    expect(screensSource).not.toMatch(/\bold\(page\)|ended: "old"|data-look/);
  });

  it("stops before a screen in until and after an end screen", async () => {
    expect(END_SCREENS).toEqual(["sealed", "waiting", "reveal"]);
    const s = script([newScreen("unlock"), newScreen("remember")]);
    const seen: string[] = [];
    const r = await walkScreens({}, {}, { until: ["remember"], read: s.read, run: s.run, wait: s.wait, onScreen: async (x: string) => void seen.push(x) });
    expect(r.ended).toBe("remember");
    expect(seen).toEqual(["unlock"]);
  });

  it("throws on a screen without a driver", async () => {
    const s = script([newScreen("numbers")]);
    await expect(walkScreens({}, {}, { read: s.read, run: s.run, wait: s.wait })).rejects.toThrow(/no driver for data-screen="numbers"/);
  });
});

describe("SCREEN_READ on the fixture pages", () => {
  // Every fixture page sets a data-screen on its root: the html element, or a div in the body
  // on the app-shaped pages.
  const dir = resolve(ROOT, "src/test/fixtures/layout-22");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    it(`${file} has a screen the walk can read`, () => {
      const html = readFileSync(resolve(dir, file), "utf8");
      const screen = /<(?:html|div)\b[^>]*\sdata-screen="([^"]+)"/.exec(html)?.[1] ?? null;
      expect(screen).not.toBeNull();
      expect(pickScreenDriver({ screen }).kind).toBe(NEW_SCREENS.includes(screen ?? "") ? "new" : "unknown");
    });
  }
});

describe("the seal walk keeps the virtual authenticator", () => {
  const fn = /async function sealWalk\([\s\S]*?\n}\n/.exec(source)![0];

  it("adds a CTAP2 authenticator, with PRF for passkey paths only, before it opens /seal", () => {
    const add = fn.indexOf("WebAuthn.addVirtualAuthenticator");
    expect(add).toBeGreaterThan(-1);
    expect(fn).toContain('protocol: "ctap2"');
    // PRF for a passkey path; none for the backup key only path, so its prompt fails fast.
    expect(fn).toContain("hasPrf: path.passkey");
    expect(fn.indexOf("page.goto(")).toBeGreaterThan(add);
  });

  it("never turns on Simulated_Mode", () => {
    for (const text of [source, screensSource]) {
      expect(text).not.toMatch(/simulated-port|simulatedPort|[?&]simulated=|SIMULATED/);
    }
  });
});
