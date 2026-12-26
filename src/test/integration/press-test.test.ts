/**
 * Press_Test (spec 16, Requirements 1.11, 1.12 and 17.2). Skipped unless WALK=1.
 *
 * Runs against a local production build in headless Chromium. It writes a letter
 * and a question on /seal, then presses Next into the Seal screen: by a real mouse
 * hold (down, 600 ms, up) at both sizes, with and without reduced motion, by touch
 * at 390 x 844, and by Tab and Enter at 1440 x 900. The Seal screen must show
 * within 2,000 ms. Then it presses each control of the Seal screen but the wax
 * with a mouse hold. scrollY must be the same at pointer down and pointer up of
 * every press. The hold on the wax itself is in `real-walk.test.ts`.
 *
 * A product failure fails this test. The rules are in
 * `press-test-helpers.ts`. Every failing check is named in the failure.
 *
 * How to run by hand:
 *   WALK=1 npx vitest run src/test/integration/press-test.test.ts
 * With the app running at WALK_BASE_URL on a production build.
 */
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { WRITE_COPY } from "../../components/write/copy";

import { PASSKEY_INIT_SCRIPT, WALK_BASE_URL, launchWalkBrowser, passkeyCalls } from "./live-walk-helpers";
import { walkEnabled } from "./live-walk-matrix";
import {
  PRESS_HOLD_MS,
  PRESS_SIZES,
  SCREEN_CHANGE_BUDGET_MS,
  checkPressScroll,
  checkSealShown,
  pressRunLabel,
  type PressCheck,
  type PressSize,
} from "./press-test-helpers";

const PRESS_LETTER = "Press test letter: I will check the price of fuel next autumn.";
const PRESS_QUESTION = "What did you hope for the year ahead?";
const PRESS_ANSWER = "Press test answer.";

/** Whole-run budget for one Press_Test run. */
const RUN_TIMEOUT_MS = 60_000;
/** How long to wait for a control to be reachable before the press is reported as failing. */
const TARGET_TIMEOUT_MS = 5_000;

type PressRun = {
  size: PressSize;
  reducedMotion: boolean;
  /** How Next is pressed. */
  next: "hold" | "touch" | "keyboard";
};

/** The runs (Requirements 1.11 and 1.12). */
const PRESS_RUNS: readonly PressRun[] = [
  ...PRESS_SIZES.flatMap((size) =>
    [true, false].map((reducedMotion) => ({ size, reducedMotion, next: "hold" as const })),
  ),
  { size: PRESS_SIZES[1], reducedMotion: false, next: "touch" },
  { size: PRESS_SIZES[0], reducedMotion: false, next: "keyboard" },
];

/**
 * Records `window.scrollY` inside the press's own down and up events
 * (pointerdown and pointerup for mouse and touch, keydown and keyup for the
 * keyboard). The listeners are on `window` in the capture phase, so they run
 * before any handler of the page. Design section 2 asks for the up read "in the
 * same task, before the next frame", and Requirement 1.2 ends the check at
 * pointer up, before a new screen starts at its top. A read with
 * `page.evaluate` after `mouse.up()` returns comes later than that: the click
 * has run and a frame may have passed. The up read also ends at the press's
 * `click`, whichever comes first: Enter activates a button on key down, so for
 * the keyboard the screen change comes before key up.
 */
const PRESS_SCROLL_RECORDER = `(() => {
  const rec = { down: null, up: null };
  window.__pressScroll = rec;
  const onDown = () => {
    if (rec.down === null) rec.down = window.scrollY;
  };
  const onUp = () => {
    if (rec.down !== null && rec.up === null) rec.up = window.scrollY;
  };
  for (const type of ["pointerdown", "keydown"]) {
    window.addEventListener(type, onDown, true);
  }
  for (const type of ["pointerup", "keyup", "click"]) {
    window.addEventListener(type, onUp, true);
  }
})();`;

type PressScroll = { down: number | null; up: number | null };

/** Forget the last press, so the next down and up events are recorded. */
async function resetPressScroll(page: Page): Promise<void> {
  await page.evaluate(() => {
    const rec = (window as unknown as { __pressScroll: PressScroll })
      .__pressScroll;
    rec.down = null;
    rec.up = null;
  });
}

/** scrollY as read in the press's down and up events. */
async function readPressScroll(
  page: Page,
  name: string,
): Promise<{ before: number; after: number }> {
  const rec = await page.evaluate(
    () => (window as unknown as { __pressScroll: PressScroll }).__pressScroll,
  );
  if (rec.down === null || rec.up === null) {
    throw new Error(
      `no ${rec.down === null ? "down" : "up"} event reached the page for ${name}`,
    );
  }
  return { before: rec.down, after: rec.up };
}

/** Bring a control into view, or fail with the control's name. */
async function reach(locator: Locator, name: string): Promise<void> {
  await locator.first().scrollIntoViewIfNeeded({ timeout: TARGET_TIMEOUT_MS });
  const box = await locator.first().boundingBox();
  if (!box) {
    throw new Error(`${name} has no size on screen`);
  }
}

/** Centre of the first match, after it has been brought into view. */
async function centre(
  locator: Locator,
  name: string,
): Promise<{ x: number; y: number }> {
  await reach(locator, name);
  const box = await locator.first().boundingBox();
  if (!box) throw new Error(`${name} has no size on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * A real mouse press: down, a hold of PRESS_HOLD_MS, up. Returns scrollY at
 * pointer down and at pointer up.
 */
async function holdPress(
  page: Page,
  locator: Locator,
  name: string,
): Promise<{ before: number; after: number }> {
  const { x, y } = await centre(locator, name);
  await page.mouse.move(x, y);
  await resetPressScroll(page);
  await page.mouse.down();
  await page.waitForTimeout(PRESS_HOLD_MS);
  await page.mouse.up();
  return readPressScroll(page, name);
}

/** Press by touch: a tap at the control's centre. */
async function tapPress(page: Page, locator: Locator, name: string) {
  const { x, y } = await centre(locator, name);
  await resetPressScroll(page);
  await page.touchscreen.tap(x, y);
  return readPressScroll(page, name);
}

/** Press by keyboard: Tab from the last field until the control has focus, then Enter. */
async function keyPress(page: Page, locator: Locator, name: string) {
  await page.locator('[name="answer-1"]').focus();
  const focused = () => locator.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < 20 && !(await focused()); i += 1) await page.keyboard.press("Tab");
  if (!(await focused())) throw new Error(`Tab did not reach ${name}`);
  await resetPressScroll(page);
  await page.keyboard.press("Enter");
  return readPressScroll(page, name);
}

const PRESS_BY = { hold: holdPress, touch: tapPress, keyboard: keyPress };

/** Wait for the Seal screen, for SCREEN_CHANGE_BUDGET_MS from `startedAt`. */
async function measureSealShown(page: Page, startedAt: number): Promise<PressCheck> {
  const readScreen = () =>
    page.evaluate(() => document.querySelector("[data-screen]")?.getAttribute("data-screen") ?? null);
  let screen = await readScreen();
  while (screen !== "seal" && Date.now() - startedAt <= SCREEN_CHANGE_BUDGET_MS) {
    await page.waitForTimeout(50);
    screen = await readScreen();
  }
  return checkSealShown({ screen, elapsedMs: screen === "seal" ? Date.now() - startedAt : null });
}

/**
 * The controls of the Seal screen but the wax, in the order the run presses
 * them. The second box shows only once the first is unticked.
 */
function sealTargets(page: Page): { name: string; locator: Locator }[] {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  return [
    { name: "plus", locator: button(WRITE_COPY.openLater) },
    { name: "minus", locator: button(WRITE_COPY.openSooner) },
    { name: "a wax swatch", locator: page.getByRole("radio", { name: WRITE_COPY.waxNames.ochre }) },
    { name: "the backup key box", locator: page.locator('[name="backup"]') },
    { name: "the second box", locator: page.locator('[name="no-backup-understood"]') },
    { name: "the passkey switch", locator: page.locator("[data-existing-passkey]") },
  ];
}

/** Run one Press_Test: write, Next, then every control of the Seal screen. */
async function runPressTest(browser: Browser, run: PressRun): Promise<PressCheck[]> {
  const context = await browser.newContext({
    viewport: run.size,
    hasTouch: run.next === "touch",
    reducedMotion: run.reducedMotion ? "reduce" : "no-preference",
  });
  const checks: PressCheck[] = [];
  try {
    await context.addInitScript(PASSKEY_INIT_SCRIPT);
    await context.addInitScript(PRESS_SCROLL_RECORDER);
    const page = await context.newPage();
    const next = page.getByRole("button", { name: WRITE_COPY.next, exact: true });

    await page.goto(`${WALK_BASE_URL}/seal`);
    await page.locator('[name="letter"]').fill(PRESS_LETTER);
    await next.click();
    await page.locator('[name="question-1"]').fill(PRESS_QUESTION);
    await page.locator('[name="answer-1"]').fill(PRESS_ANSWER);

    const nextScroll = await PRESS_BY[run.next](page, next, "Next");
    const released = Date.now();
    checks.push(await measureSealShown(page, released));
    checks.push(checkPressScroll({ target: "Next", ...nextScroll }));

    for (const { name, locator } of sealTargets(page)) {
      try {
        checks.push(checkPressScroll({ target: name, ...(await holdPress(page, locator, name)) }));
      } catch (error) {
        // A control out of reach is a failing check, so the rest is still pressed.
        checks.push({
          ok: false,
          message: `FAIL ${name} could not be pressed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }
    // Each press did its work, and none of them opened a prompt.
    expect(await page.getByRole("radio", { name: WRITE_COPY.waxNames.ochre }).isChecked()).toBe(true);
    expect(await page.locator('[name="no-backup-understood"]').isChecked()).toBe(true);
    expect(await page.locator("[data-existing-passkey]").textContent()).toBe(WRITE_COPY.newPasskey);
    expect(await passkeyCalls(page)).toEqual([]);
    return checks;
  } finally {
    await context.close();
  }
}

describe.skipIf(!walkEnabled(process.env))("Press_Test (spec 16, 1.11 and 1.12)", () => {
  let browser: Browser | null = null;

  beforeAll(async () => {
    browser = await launchWalkBrowser();
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  });

  it.each(
    PRESS_RUNS.map((run) => [pressRunLabel(run.size, run.reducedMotion, run.next), run] as const),
  )(
    "presses without scrolling: %s",
    async (_label, run) => {
      if (!browser) throw new Error("The browser did not start.");
      const checks = await runPressTest(browser, run);
      const failed = checks.filter((check) => !check.ok).map((check) => check.message);
      expect(failed).toEqual([]);
    },
    RUN_TIMEOUT_MS,
  );
});
