/**
 * Helpers for the browser walks (spec 12, Q1 and Q2). Most are pure: they judge
 * values a walk read from the page. The browser and container helpers at the end
 * of this file start headless Chromium with a virtual passkey, and a throwaway
 * Postgres container for the real walk. They run only when a walk test calls them.
 */

import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";

import { chromium, type Browser, type Page } from "playwright-core";

/** The app the browser walks drive: a local production build. */
export const WALK_BASE_URL = "http://localhost:3000";

/** The two widths the walks run at (Q2.1). */
export const WALK_SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/** The CSS selector for the Motion_Control (Q1, Motion_Control count check). */
export const MOTION_CONTROL_SELECTOR = 'button[aria-label*="motion" i]';

/**
 * Check the Motion_Control count. The spec needs exactly one (Q1.6 and the
 * Motion_Control acceptance criteria), so any other count fails.
 */
export function checkMotionControlCount(count: number): {
  ok: boolean;
  message: string;
} {
  if (count === 1) {
    return { ok: true, message: "PASS Motion_Control count 1" };
  }
  return {
    ok: false,
    message: `FAIL Motion_Control count ${count}, expected 1 (${MOTION_CONTROL_SELECTOR})`,
  };
}

const PLACEHOLDER_PATTERNS: readonly { term: string; pattern: RegExp }[] = [
  // "0.000" and "0.0%" must stand alone: "10.0%" or "0.0001" are real values.
  { term: "0.000", pattern: /(?<![\d.])0\.000(?!\d)/ },
  { term: "0.0%", pattern: /(?<![\d.])0\.0%/ },
  { term: "unchanged", pattern: /\bunchanged\b/i },
];

/**
 * Return the placeholder strings found in the final reveal text: "0.000",
 * "0.0%" and "unchanged". An empty array means none were found.
 */
export function findPlaceholderFigures(text: string): string[] {
  return PLACEHOLDER_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(
    ({ term }) => term,
  );
}

/** One check's outcome. `expected` says what had to hold, so a defect can quote it. */
export type StepCheck = {
  ok: boolean;
  expected: string;
  message: string;
};

export type RgbaColor = { r: number; g: number; b: number; a: number };

/**
 * Parse a computed CSS colour (`rgb(...)` or `rgba(...)`, as `getComputedStyle`
 * returns it). Returns null for anything else, so the caller can say it could not be measured.
 */
export function parseCssColor(input: string): RgbaColor | null {
  const match = input
    .trim()
    .match(
      /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/,
    );
  if (!match) return null;
  const [r, g, b] = [match[1], match[2], match[3]].map(Number);
  const a =
    match[4] === undefined ? 1 : Number(match[4]) / (match[5] ? 100 : 1);
  if ([r, g, b, a].some((value) => Number.isNaN(value))) return null;
  return { r, g, b, a };
}

/** Put a translucent foreground over an opaque background, the way the screen paints it. */
export function compositeOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const mix = (f: number, b: number) => f * fg.a + b * (1 - fg.a);
  return {
    r: mix(fg.r, bg.r),
    g: mix(fg.g, bg.g),
    b: mix(fg.b, bg.b),
    a: 1,
  };
}

/** WCAG 2.x relative luminance of an opaque colour. */
export function relativeLuminance(color: RgbaColor): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * linear(color.r) +
    0.7152 * linear(color.g) +
    0.0722 * linear(color.b)
  );
}

/** WCAG contrast ratio between two opaque colours, from 1 to 21. */
export function contrastRatio(a: RgbaColor, b: RgbaColor): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * The G1.8 floor for a text run: 4.5:1 for body text, 3:1 for large text
 * (24 px or more, or 18.66 px or more and bold, per WCAG 2.2).
 */
export function contrastFloor(input: {
  fontSizePx: number;
  fontWeight: number;
}): number {
  const large =
    input.fontSizePx >= 24 ||
    (input.fontSizePx >= 18.66 && input.fontWeight >= 700);
  return large ? 3 : 4.5;
}

/** One text run as the browser reports it. `bg` is null when no opaque background colour was found. */
export type ContrastSample = {
  text: string;
  fg: string;
  bg: string | null;
  fontSizePx: number;
  fontWeight: number;
};

/**
 * Check one text run against its floor. A run with no measurable colours is
 * reported as unmeasured, not as a pass and not as a fail.
 */
export function checkContrast(sample: ContrastSample): {
  measured: boolean;
  ok: boolean;
  ratio: number | null;
  message: string;
} {
  const floor = contrastFloor(sample);
  const fg = parseCssColor(sample.fg);
  const bg = sample.bg === null ? null : parseCssColor(sample.bg);
  if (!fg || !bg) {
    return {
      measured: false,
      ok: true,
      ratio: null,
      message: `UNMEASURED "${sample.text}": colours could not be read (${sample.fg} on ${sample.bg ?? "no opaque background"})`,
    };
  }
  const ratio = contrastRatio(compositeOver(fg, bg), bg);
  const ok = ratio >= floor;
  return {
    measured: true,
    ok,
    ratio,
    message: `${ok ? "PASS" : "FAIL"} "${sample.text}" ${ratio.toFixed(2)}:1, floor ${floor}:1`,
  };
}

export type ClippedSample = {
  tag: string;
  text: string;
  scrollWidth: number;
  clientWidth: number;
  overflowX: string;
  /** The element's `class` attribute. CSS module names keep their local name, e.g. `live_visuallyHidden__x`. */
  className: string;
};

/** Horizontal scroll on the document (Q1.6). One pixel of subpixel rounding is allowed. */
export function checkHorizontalScroll(
  scrollWidth: number,
  clientWidth: number,
): StepCheck {
  const expected = "no horizontal scroll on the document";
  if (scrollWidth <= clientWidth + 1) {
    return {
      ok: true,
      expected,
      message: `PASS ${expected} (${scrollWidth} <= ${clientWidth})`,
    };
  }
  return {
    ok: false,
    expected,
    message: `FAIL horizontal scroll: scrollWidth ${scrollWidth} is wider than clientWidth ${clientWidth}`,
  };
}

/**
 * Classes that hide text on purpose: the `.visuallyHidden` class (live.module.css)
 * and the stepper module's classes (stepper.module.css, e.g. `.name` for steps not
 * yet reached and `.announce` for the live announcer). Both use a 1px box with
 * `clip: rect(0 0 0 0)`, so their text is not visible to the reader by design.
 */
const HIDDEN_BY_DESIGN_CLASS = /visuallyHidden|stepper/i;

function isHiddenByDesign(className: string): boolean {
  return className
    .split(/\s+/)
    .some((token) => HIDDEN_BY_DESIGN_CLASS.test(token));
}

/**
 * Text clipped by its container (Q1.6): a container with overflow not visible
 * whose content is wider than its box, by more than one pixel.
 *
 * Only containers that carry a `.visuallyHidden` or stepper class are exempt,
 * because their 1px box hides text on purpose. Any other container, including
 * one only 1px wide, that clips its text is reported.
 */
export function checkClippedText(samples: readonly ClippedSample[]): StepCheck {
  const expected = "no text clipped by its container";
  const clipped = samples.filter(
    (s) =>
      s.overflowX !== "visible" &&
      !(isHiddenByDesign(s.className) && s.clientWidth <= 1) &&
      s.scrollWidth > s.clientWidth + 1,
  );
  if (clipped.length === 0) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  const first = clipped
    .slice(0, 3)
    .map((s) => `<${s.tag}> "${s.text}" (${s.scrollWidth} > ${s.clientWidth})`)
    .join("; ");
  return {
    ok: false,
    expected,
    message: `FAIL ${clipped.length} clipped container(s): ${first}`,
  };
}

/** Motion_Control count at a step (Q1.6). Wraps `checkMotionControlCount` in the StepCheck shape. */
export function checkMotionControlStep(count: number): StepCheck {
  const result = checkMotionControlCount(count);
  return {
    ok: result.ok,
    expected: "exactly one Motion_Control",
    message: result.message,
  };
}

/** Forbidden strings in the final reveal (Q1.6): "0.000", "0.0%" and "unchanged". */
export function checkForbiddenFinalText(text: string): StepCheck {
  const expected = 'none of "0.000", "0.0%", "unchanged" in the final reveal';
  const found = findPlaceholderFigures(text);
  if (found.length === 0) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL found ${found.map((term) => `"${term}"`).join(", ")} in the final reveal`,
  };
}

/** Any console or page error fails the step (Q1.6). */
export function checkConsoleErrors(messages: readonly string[]): StepCheck {
  const expected = "no console error";
  if (messages.length === 0) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL ${messages.length} console error(s): ${messages.slice(0, 3).join(" | ")}`,
  };
}

/**
 * The own-number blank check (Q1.2 receipts step). `values` are the text of
 * every own-number input inside the open Receipts_Disclosure. A walk with no
 * figure adds no own-number row, so zero inputs is the normal state. The
 * message reports the count it saw and never claims rows it did not find.
 */
export function checkOwnNumberRowsBlank(
  values: readonly string[],
): StepCheck & {
  count: number;
} {
  const expected = "every own-number row input inside the disclosure is empty";
  const filled = values.filter((value) => value.trim() !== "").length;
  if (filled > 0) {
    return {
      ok: false,
      expected,
      count: values.length,
      message: `FAIL ${filled} own-number row input(s) hold text, so the rows are not blank`,
    };
  }
  if (values.length === 0) {
    return {
      ok: true,
      expected,
      count: 0,
      message: "PASS no own-number rows added",
    };
  }
  return {
    ok: true,
    expected,
    count: values.length,
    message: `PASS own-number rows blank (${values.length} input(s), all empty)`,
  };
}

/* ---------------------------------------------------------------------------
 * Passkey prompt counting (Q1.2).
 * ------------------------------------------------------------------------- */

/**
 * Init script for `page.addInitScript`. It wraps `navigator.credentials.create`
 * and `navigator.credentials.get`, and records each call in
 * `window.__passkeyCalls` as `"create"` or `"get"` before the real call runs.
 * A call is counted even when the browser rejects it, so a cancelled prompt
 * still shows up. Plain string, so the page runs it unchanged.
 */
export const PASSKEY_INIT_SCRIPT = `(function () {
  var w = window;
  w.__passkeyCalls = [];
  var creds = w.navigator && w.navigator.credentials;
  if (!creds) return;
  ["create", "get"].forEach(function (kind) {
    var original = creds[kind];
    if (typeof original !== "function") return;
    creds[kind] = function () {
      w.__passkeyCalls.push(kind);
      return original.apply(this, arguments);
    };
  });
})();`;

/** A box in CSS pixels, as `getBoundingClientRect` reports it. */
export type BoxRect = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

/**
 * Whether two boxes overlap in both axes. Edges that only touch do not count,
 * and an empty box (zero width or height) overlaps nothing.
 */
export function rectsIntersect(a: BoxRect, b: BoxRect): boolean {
  if (a.right <= a.left || a.bottom <= a.top) return false;
  if (b.right <= b.left || b.bottom <= b.top) return false;
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

/**
 * After a step change, the Step_Heading box must not sit under the Top_Bar.
 * Fails when the two boxes overlap.
 */
export function checkStepHeadingClearOfTopBar(
  heading: BoxRect,
  topBar: BoxRect,
): StepCheck {
  const expected =
    "the Step_Heading box is not under the Top_Bar after a step change";
  if (!rectsIntersect(heading, topBar)) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL the Step_Heading box (top ${heading.top}, bottom ${heading.bottom}) overlaps the Top_Bar (bottom ${topBar.bottom})`,
  };
}

/** The risen ghost must not intersect the Keep_Section (Q1.2). */
export function checkGhostClearOfKeep(
  ghost: BoxRect,
  keep: BoxRect,
): StepCheck {
  const expected = "the risen ghost does not intersect the Keep_Section";
  if (!rectsIntersect(ghost, keep)) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: "FAIL the risen ghost intersects the Keep_Section",
  };
}

/** One orange button found on the Seal step. */
export type OrangeButton = { label: string; isPressEnvelope: boolean };

/**
 * On the Seal step the Press_Envelope is the only orange button (Q1.2). Any
 * other orange button fails and is named in the message.
 */
export function checkSealOrangeButtons(
  buttons: readonly OrangeButton[],
): StepCheck {
  const expected =
    "the Press_Envelope is the only orange button on the Seal step";
  const extra = buttons.filter((button) => !button.isPressEnvelope);
  if (extra.length === 0) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL ${extra.length} other orange button(s) on the Seal step: ${extra
      .map((button) => `"${button.label}"`)
      .join(", ")}`,
  };
}

/* ---------------------------------------------------------------------------
 * Seal checks (spec 13, Q1.3, Q1.4, U8, U9). Pure: the walk reads the page and
 * passes plain values in.
 * ------------------------------------------------------------------------- */

/** What the walk reads from one seal: its fingerprint, coarse signature and markup. */
export type SealMark = {
  hash: string | null;
  coarse: string | null;
  markup: string | null;
};

/** A seal with nothing read from it. Used when a stage could not read one. */
export const NO_SEAL: SealMark = { hash: null, coarse: null, markup: null };

/**
 * The relief paths of a seal's markup, as one string. Clip ids are normalised
 * the way `normaliseWaxSealIds` does it, so two seals with different React ids
 * compare equal when their relief is equal. Only `d` attributes count (the
 * notch, tick and ring paths).
 */
export function reliefPathOf(markup: string): string {
  const normalised = markup.replace(
    /wax-seal-[A-Za-z0-9_-]*-(left|right)/g,
    "wax-seal-$1",
  );
  return Array.from(normalised.matchAll(/\sd="([^"]*)"/g), (match) =>
    match[1].replace(/\s+/g, " ").trim(),
  ).join("|");
}

/**
 * Q1.3: the seal on the Wait step and the seal at Break the seal must have an
 * equal `data-seal-hash`, an equal normalised relief path and an equal
 * `data-coarse`. A missing value on either side fails.
 */
export function checkSealMarks(
  waitSeal: SealMark,
  breakSeal: SealMark,
): StepCheck {
  const expected =
    "Q1.3: the Wait step and Break the seal show equal data-seal-hash, relief path and data-coarse";
  const missing: string[] = [];
  if (!waitSeal.hash || !breakSeal.hash) missing.push("data-seal-hash");
  if (!waitSeal.coarse || !breakSeal.coarse) missing.push("data-coarse");
  if (!waitSeal.markup || !breakSeal.markup) missing.push("relief path");
  if (missing.length > 0) {
    return {
      ok: false,
      expected,
      message: `FAIL the seal is missing on one stage: ${missing.join(", ")}`,
    };
  }
  const differ: string[] = [];
  if (waitSeal.hash !== breakSeal.hash) differ.push("data-seal-hash");
  if (waitSeal.coarse !== breakSeal.coarse) differ.push("data-coarse");
  if (
    reliefPathOf(waitSeal.markup ?? "") !== reliefPathOf(breakSeal.markup ?? "")
  ) {
    differ.push("relief path");
  }
  if (differ.length === 0) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL the Wait step and Break the seal differ in ${differ.join(", ")}`,
  };
}

/**
 * Q1.4: a page that draws a seal must have it in the server HTML, so it shows
 * with JavaScript off. The marker is `data-landing-seal` (the Landing_Seal on
 * `/`) or a `data-seal-hash` on an `svg` (the seal on `/l/[id]`).
 */
export function checkNoJsSeal(label: string, html: string): StepCheck {
  const expected = `Q1.4: ${label} shows a seal in the server HTML with JavaScript off`;
  const found =
    /\sdata-landing-seal(=|\s|>)/.test(html) ||
    /<svg[^>]*\sdata-seal-hash="[^"]+"/.test(html);
  if (found) return { ok: true, expected, message: `PASS ${expected}` };
  return {
    ok: false,
    expected,
    message: `FAIL ${label}: no data-landing-seal or data-seal-hash in the server HTML`,
  };
}

/** U8: the seal at Break the seal is at least 160 px wide at 1440 and 120 px at 390. */
export function breakSealMinWidth(viewportWidth: number): number {
  return viewportWidth >= 1440 ? 160 : 120;
}

/**
 * U8: the seal at Break the seal is at least `minWidth` px across and sits
 * inside the viewport. `seal` is null when the page has no seal to measure.
 */
export function checkBreakSealSize(
  seal: BoxRect | null,
  viewport: { width: number; height: number },
  minWidth: number,
): StepCheck {
  const expected = `U8: the seal at Break the seal is at least ${minWidth} px wide and inside the viewport`;
  if (!seal) {
    return {
      ok: false,
      expected,
      message: "FAIL no seal found at Break the seal",
    };
  }
  const width = seal.right - seal.left;
  const inside =
    seal.left >= 0 &&
    seal.top >= 0 &&
    seal.right <= viewport.width &&
    seal.bottom <= viewport.height;
  if (width >= minWidth && inside) {
    return { ok: true, expected, message: `PASS ${expected} (${width} px)` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL the seal at Break the seal is ${width} px wide${inside ? "" : " and outside the viewport"}, expected at least ${minWidth} px inside the viewport`,
  };
}

/* ---------------------------------------------------------------------------
 * Q1.4 fail rules for the desk, the Seal step and the Step_Track (spec 14,
 * task 18). Pure: the walk reads the page and passes plain values in.
 * ------------------------------------------------------------------------- */

/** The Accent colour, `--accent: #ff7b1c` in `ceremony/scene/tokens.css`. */
export const ACCENT_COLOUR: RgbaColor = { r: 255, g: 123, b: 28, a: 1 };

/** The width at which the Press_Envelope must clear the text column (Q1.4). */
export const PRESS_CLEARANCE_WIDTH = 1440;

/**
 * The Press_Status_Line (S6.7, Q1.4). `actual` is the text the walk read from
 * `[data-press-line]`, and `expected` is the S6.7 copy for the current state.
 * An empty line fails, and so does any other text. The walk checks this before
 * the letter is stored, so a wrong line cannot pass unnoticed.
 */
export function checkPressStatusLine(
  actual: string | null,
  expected: string,
): StepCheck {
  const label = `the Press_Status_Line reads "${expected}" (S6.7)`;
  const text = (actual ?? "").trim();
  if (text === "") {
    return {
      ok: false,
      expected: label,
      message: `FAIL the Press_Status_Line is empty, expected "${expected}"`,
    };
  }
  if (text === expected) {
    return { ok: true, expected: label, message: `PASS ${label}` };
  }
  return {
    ok: false,
    expected: label,
    message: `FAIL the Press_Status_Line reads "${text}", expected "${expected}"`,
  };
}

/**
 * The Press_Envelope must not intersect the text column at 1440 px (Q1.4).
 * Other widths are not part of this rule, so they pass with a note that says so.
 */
export function checkPressEnvelopeClearOfText(
  envelope: BoxRect,
  textColumn: BoxRect,
  viewportWidth: number,
): StepCheck {
  const expected = `the Press_Envelope does not intersect the text column at ${PRESS_CLEARANCE_WIDTH} px`;
  if (viewportWidth !== PRESS_CLEARANCE_WIDTH) {
    return {
      ok: true,
      expected,
      message: `PASS not checked at ${viewportWidth} px (the rule applies at ${PRESS_CLEARANCE_WIDTH} px)`,
    };
  }
  if (!rectsIntersect(envelope, textColumn)) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL the Press_Envelope (left ${envelope.left}, right ${envelope.right}) intersects the text column (left ${textColumn.left}, right ${textColumn.right}) at ${viewportWidth} px`,
  };
}

/**
 * The Step_Track must not sit under the Top_Bar after a step change (Q1.4).
 * Fails when the two boxes overlap.
 */
export function checkStepTrackClearOfTopBar(
  track: BoxRect,
  topBar: BoxRect,
): StepCheck {
  const expected =
    "the Step_Track is not under the Top_Bar after a step change";
  if (!rectsIntersect(track, topBar)) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL the Step_Track (top ${track.top}, bottom ${track.bottom}) sits under the Top_Bar (bottom ${topBar.bottom})`,
  };
}

/**
 * The `[data-topbar-slot]` box must stay put from one step to the next (Q1.4).
 * `boxes` holds the slot's box at each step, in walk order. A missing box fails,
 * and so does any box that moves more than `tolerancePx` on any edge.
 */
export function checkTopbarSlotStable(
  boxes: readonly (BoxRect | null)[],
  tolerancePx = 1,
): StepCheck {
  const expected = "[data-topbar-slot] keeps the same box on every step";
  if (boxes.length === 0) {
    return {
      ok: false,
      expected,
      message: "FAIL no [data-topbar-slot] box was read",
    };
  }
  const missing = boxes.findIndex((box) => box === null);
  if (missing !== -1) {
    return {
      ok: false,
      expected,
      message: `FAIL [data-topbar-slot] is missing at step ${missing + 1}`,
    };
  }
  const first = boxes[0] as BoxRect;
  const moved = boxes.findIndex((box) => {
    const b = box as BoxRect;
    return (
      Math.abs(b.top - first.top) > tolerancePx ||
      Math.abs(b.left - first.left) > tolerancePx ||
      Math.abs(b.right - first.right) > tolerancePx ||
      Math.abs(b.bottom - first.bottom) > tolerancePx
    );
  });
  if (moved === -1) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  const box = boxes[moved] as BoxRect;
  return {
    ok: false,
    expected,
    message: `FAIL [data-topbar-slot] moved between steps: step 1 at top ${first.top}, step ${moved + 1} at top ${box.top}`,
  };
}

/** The paint of one Figure_Row: its computed colours, and whether the row has focus. */
export type FigureRowPaint = {
  focused: boolean;
  border: string;
  background: string;
  /** The computed outline colour. Counted only while the row is focused. */
  outline: string;
};

/**
 * No Figure_Row may paint an Accent colour in its border or background, and in
 * its outline only while focused (Q1.4). A colour that cannot be read is a
 * failure, because the walk cannot show the row is free of Accent.
 */
export function checkFigureRowsNoAccent(
  rows: readonly FigureRowPaint[],
  accent: RgbaColor = ACCENT_COLOUR,
): StepCheck {
  const expected =
    "no Figure_Row paints an Accent colour in its border or background, and in its outline only while focused";
  const problems: string[] = [];
  let unmeasured = 0;
  rows.forEach((row, index) => {
    const props: { name: string; value: string }[] = [
      { name: "border", value: row.border },
      { name: "background", value: row.background },
    ];
    if (row.focused) props.push({ name: "outline", value: row.outline });
    for (const prop of props) {
      const colour = parseCssColor(prop.value);
      if (!colour) {
        unmeasured += 1;
        problems.push(
          `row ${index + 1} ${prop.name} "${prop.value}" could not be read`,
        );
        continue;
      }
      const isAccent =
        colour.a > 0 &&
        colour.r === accent.r &&
        colour.g === accent.g &&
        colour.b === accent.b;
      if (isAccent) {
        problems.push(
          `row ${index + 1} ${prop.name} is Accent (${prop.value})`,
        );
      }
    }
  });
  if (problems.length === 0) {
    return {
      ok: true,
      expected,
      message: `PASS ${expected} (${rows.length} row(s))`,
    };
  }
  return {
    ok: false,
    expected,
    message: `FAIL ${problems.length} Accent or unreadable colour(s), ${unmeasured} unreadable: ${problems.slice(0, 3).join("; ")}`,
  };
}

/**
 * At most one Accent button on the Write or Seal screen (Q1.4). `accentLabels`
 * lists the text of every button painted Accent. A second one fails and is
 * named in the message.
 */
export function checkAccentButtonCount(
  screen: "Write" | "Seal",
  accentLabels: readonly string[],
): StepCheck {
  const expected = `at most one Accent button on the ${screen} step`;
  if (accentLabels.length <= 1) {
    return {
      ok: true,
      expected,
      message: `PASS ${expected} (${accentLabels.length} found)`,
    };
  }
  return {
    ok: false,
    expected,
    message: `FAIL ${accentLabels.length} Accent buttons on the ${screen} step: ${accentLabels
      .map((label) => `"${label}"`)
      .join(", ")}`,
  };
}

/** The phrase the live Remember counter must not show (Q1.4). */
export const TESTIFY_COUNTER_FORBIDDEN = /you wrote this on/i;

/**
 * The live Remember counter (`[data-recall-counter]`) must not say "you wrote
 * this on" (Q1.4). A missing counter fails, because the check cannot run without it.
 */
export function checkTestifyCounter(text: string | null): StepCheck {
  const expected = 'the live Remember counter does not say "you wrote this on"';
  if (text === null) {
    return {
      ok: false,
      expected,
      message: "FAIL the live Remember counter is missing",
    };
  }
  if (!TESTIFY_COUNTER_FORBIDDEN.test(text)) {
    return {
      ok: true,
      expected,
      message: `PASS ${expected} (counter reads "${text.trim()}")`,
    };
  }
  return {
    ok: false,
    expected,
    message: `FAIL the live Remember counter reads "${text.trim()}"`,
  };
}

/**
 * The fold check on an unanswered question (spec 15, R7.4). Pressing the fold
 * with question `question` unanswered must show its message once, and move focus
 * to its answer field. `focusedAnswer` is the 1-based number of the answer field
 * that has focus, or null when focus is elsewhere. `message` is the desk's line
 * for that question, with its number filled in.
 */
export function checkUnansweredFold(input: {
  question: number;
  focusedAnswer: number | null;
  bodyText: string;
  foldSummaries: number;
  message: string;
}): StepCheck {
  const expected = `the fold names question ${input.question} and focus moves to its answer field`;
  const named = input.bodyText.replace(/\s+/g, " ").includes(input.message);
  if (
    named &&
    input.focusedAnswer === input.question &&
    input.foldSummaries === 1
  ) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  const focus =
    input.focusedAnswer === null
      ? "nothing answer-shaped"
      : `answer ${input.focusedAnswer}`;
  return {
    ok: false,
    expected,
    message: `FAIL focus is on ${focus}, the line "${input.message}" is ${named ? "shown" : "missing"}, and ${input.foldSummaries} [data-fold-summary] element(s) are shown`,
  };
}

/**
 * The Remember step answers one author question (typed text) and, in the
 * one-figure variant, one figure question (a number or a scale). Without a
 * figure in the letter, no figure question is expected.
 */
export function checkTestifyKinds(input: {
  authorAnswered: number;
  figureAnswered: number;
  hasFigure: boolean;
}): StepCheck {
  const expected =
    "the Remember step answers at least one author question, and one figure question when the letter has a figure";
  const figureOk = !input.hasFigure || input.figureAnswered >= 1;
  if (input.authorAnswered >= 1 && figureOk) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return {
    ok: false,
    expected,
    message: `FAIL the Remember step answered ${input.authorAnswered} author question(s) and ${input.figureAnswered} figure question(s)`,
  };
}

/* ---------------------------------------------------------------------------
 * Browser, passkey, container and box helpers for the real walk.
 * ------------------------------------------------------------------------- */

/**
 * Start headless Chromium for the walk. It uses `CHROMIUM_PATH` when that is set,
 * otherwise Playwright's own build. The caller closes the browser.
 */
export async function launchWalkBrowser(): Promise<Browser> {
  return chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
}

/**
 * Attach a virtual WebAuthn authenticator to the page's target. It is an internal
 * CTAP2 platform authenticator with resident keys, user verification and the PRF
 * extension, so `navigator.credentials` calls complete without a real device.
 * Returns the authenticator id that the CDP session reports.
 */
export async function attachPrfAuthenticator(page: Page): Promise<string> {
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable", { enableUI: false });
  const result = (await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      hasPrf: true,
      automaticPresenceSimulation: true,
    },
  })) as { authenticatorId: string };
  return result.authenticatorId;
}

/** The image the walk database runs. It matches the image the Helm chart deploys. */
export const TEST_POSTGRES_IMAGE = "postgres:17-alpine";

/** The database created inside the throwaway container. */
export const TEST_DB_NAME = "revenant";

const TEST_DB_USER = "postgres";

/** A throwaway Postgres container. The URL holds the generated password, so never log it. */
export type TestPostgres = { name: string; databaseUrl: string };

/**
 * A new container name. It always contains "test", which the remover checks
 * before it removes anything.
 */
export function testContainerName(): string {
  return `revenant-test-pg-${randomBytes(4).toString("hex")}`;
}

/**
 * Run the docker CLI with the given argv. Returns trimmed stdout. Errors carry
 * docker's stderr, which never contains a secret, because secrets go through
 * `env` and never through argv.
 */
function runDocker(args: string[], env: NodeJS.ProcessEnv = process.env): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "docker",
      args,
      { env, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = stderr.trim() || error.message;
          reject(new Error(`docker ${args[0]} failed: ${detail}`));
          return;
        }
        resolve(stdout.trim());
      },
    );
  });
}

/**
 * The environment for one child command that needs the database. It is a fresh
 * object, so `DATABASE_URL` is passed to that command only and is never set on
 * `process.env`.
 */
export function databaseCommandEnv(databaseUrl: string): NodeJS.ProcessEnv {
  return { ...process.env, DATABASE_URL: databaseUrl };
}

/** Wait for the container's Postgres to accept TCP connections, up to `attempts` seconds. */
async function waitForPostgres(name: string, attempts: number): Promise<void> {
  for (let i = 0; i < attempts; i += 1) {
    try {
      await runDocker([
        "exec",
        name,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        TEST_DB_USER,
      ]);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`Postgres in container ${name} did not accept connections in time`);
}

/**
 * Start a throwaway Postgres container on a free loopback port and wait until it
 * accepts connections. The password reaches docker through its environment, not
 * argv. If start-up fails, the container is removed before the error is thrown.
 */
export async function startTestPostgres(): Promise<TestPostgres> {
  const name = testContainerName();
  const password = randomBytes(18).toString("base64url");
  try {
    await runDocker(
      [
        "run",
        "-d",
        "--name",
        name,
        "-e",
        "POSTGRES_PASSWORD",
        "-e",
        `POSTGRES_DB=${TEST_DB_NAME}`,
        "-p",
        "127.0.0.1::5432",
        TEST_POSTGRES_IMAGE,
      ],
      { ...process.env, POSTGRES_PASSWORD: password },
    );
    const mapping = await runDocker(["port", name, "5432"]);
    const firstLine = mapping.split("\n")[0]?.trim() ?? "";
    const port = Number(firstLine.split(":").pop());
    if (!Number.isInteger(port) || port <= 0) {
      throw new Error(`could not read the host port of container ${name}`);
    }
    await waitForPostgres(name, 60);
    return {
      name,
      databaseUrl: `postgres://${TEST_DB_USER}:${encodeURIComponent(password)}@127.0.0.1:${port}/${TEST_DB_NAME}`,
    };
  } catch (error) {
    await removeTestPostgres(name).catch(() => undefined);
    throw error;
  }
}

/**
 * Force-remove a test container. It refuses any name without "test", so it cannot
 * remove a container it did not start. A container that is already gone is not an error.
 */
export async function removeTestPostgres(name: string): Promise<void> {
  if (!name.includes("test")) {
    throw new Error(`Refusing to remove container "${name}": its name must contain "test".`);
  }
  try {
    await runDocker(["rm", "-f", "-v", name]);
  } catch (error) {
    if (error instanceof Error && /No such container/i.test(error.message)) return;
    throw error;
  }
}

/**
 * Slack, in CSS pixels, for subpixel rounding when a box is checked against the
 * box that holds it.
 */
export const BOX_INSIDE_TOLERANCE_PX = 0.5;

/**
 * Whether `inner` lies fully inside `outer` on every side, within `tolerance`.
 * An empty inner box (zero width or height) is not inside anything, so it fails.
 */
export function rectInside(
  inner: BoxRect,
  outer: BoxRect,
  tolerance: number = BOX_INSIDE_TOLERANCE_PX,
): boolean {
  if (inner.right <= inner.left || inner.bottom <= inner.top) return false;
  return (
    inner.left >= outer.left - tolerance &&
    inner.right <= outer.right + tolerance &&
    inner.top >= outer.top - tolerance &&
    inner.bottom <= outer.bottom + tolerance
  );
}

/** One check for `rectInside`, with both boxes in the message so a failure shows the geometry. */
export function checkRectInside(
  label: string,
  inner: BoxRect,
  outer: BoxRect,
): StepCheck {
  const expected = `${label} sits fully inside its container`;
  const geometry = `inner ${JSON.stringify(inner)}, outer ${JSON.stringify(outer)}`;
  if (rectInside(inner, outer)) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return { ok: false, expected, message: `FAIL ${label} is not fully inside its container (${geometry})` };
}
