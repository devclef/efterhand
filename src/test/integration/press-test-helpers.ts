/**
 * Pure helpers for the Press_Test (spec 16, Requirements 1.11 and 1.12). No
 * browser, no network. `press-test.test.ts` drives Chromium and passes the
 * measured scroll positions and timings here, and these functions decide.
 */

/** The two viewports the Press_Test runs at (Requirement 1.11). */
export const PRESS_SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

export type PressSize = (typeof PRESS_SIZES)[number];

/** Hold time for a press: the pointer is down this long before it is released. */
export const PRESS_HOLD_MS = 600;

/** How long after pointer up the Seal screen may take to show. */
export const SCREEN_CHANGE_BUDGET_MS = 2_000;

/**
 * True when the scroll position did not move between two reads. A press that
 * scrolls the page (for example by focusing a control that is off screen) makes
 * the difference non-zero.
 */
export function scrollHeld(before: number, after: number): boolean {
  return after - before === 0;
}

/** A Press_Test check result. `ok` is the verdict; `message` is the printed line. */
export type PressCheck = { ok: boolean; message: string };

/** Judge one press: the scroll position at pointer down against the one at pointer up. */
export function checkPressScroll(input: {
  target: string;
  before: number;
  after: number;
}): PressCheck {
  const label = `scrollY unchanged across a press of ${input.target}`;
  if (scrollHeld(input.before, input.after)) {
    return { ok: true, message: `PASS ${label} (${input.before})` };
  }
  return {
    ok: false,
    message: `FAIL ${label}: scrollY ${input.before} at pointer down, ${input.after} at pointer up`,
  };
}

/**
 * Judge the screen change: Seal must show within SCREEN_CHANGE_BUDGET_MS of
 * pointer up. `screen` is the page's `data-screen`, or null when it has none.
 * `elapsedMs` is the time from pointer up until Seal was first seen, or null
 * when it never was within the wait.
 */
export function checkSealShown(input: {
  screen: string | null;
  elapsedMs: number | null;
}): PressCheck {
  const label = `the Seal screen shows within ${SCREEN_CHANGE_BUDGET_MS} ms of pointer up`;
  if (
    input.screen === "seal" &&
    input.elapsedMs !== null &&
    input.elapsedMs <= SCREEN_CHANGE_BUDGET_MS
  ) {
    return { ok: true, message: `PASS ${label} (${input.elapsedMs} ms)` };
  }
  const shown = input.screen === null ? "no screen" : `"${input.screen}"`;
  const when =
    input.elapsedMs === null
      ? "never within the wait"
      : `after ${input.elapsedMs} ms`;
  return { ok: false, message: `FAIL ${label}: the page shows ${shown}, reached ${when}` };
}

/** A readable name for one Press_Test run, used as the test title. */
export function pressRunLabel(size: PressSize, reducedMotion: boolean, next: string): string {
  return `${size.width}x${size.height}, ${reducedMotion ? "reduced motion" : "motion on"}, Next by ${next}`;
}
