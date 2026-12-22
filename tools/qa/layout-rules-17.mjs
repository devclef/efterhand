// Spec 17 browser rules for the layout check (GitHub issue #577).
// Owner-only: tools/** is not an agent path.
//
// FR1 (script-focused heading draws no outline):
//   A non-interactive element that the script focuses (tabindex=-1, and not an a,
//   button, input, select, textarea or [role=button]) must draw no visible outline.
//   The Tab-next control, the first control reached by pressing Tab once from there,
//   must draw a visible focus ring. Both checks read computed styles only.
//
// CT1 (GitHub issue #579, spec 17 requirements 2.3, 2.7 and 2.10):
//   Text meets WCAG 2.2 contrast on the surface it is painted on. The contrast maths and the
//   DOM reader are src/lib/layout-check-ct1.ts. They load only when CT1 runs, so the other QA
//   tools still load on a Node without TypeScript type stripping. CT1 runs at 390x844 and
//   360x640 on the steps layout-check.mjs names. Any failing text is a BLOCKER.
//   Thresholds (src/lib/layout-check-ct1.ts): normal text 4.5:1; large text 3:1, where large means
//   24 px or more, or 18.66 px or more at weight 700. Bold text below those sizes is normal text.
//   Tests: src/lib/layout-check-ct1.test.ts (21 tests, including a fast-check property).
//
// Exports:
//   CT1_SIZES                     the viewports CT1 runs at.
//   readCt1Failures(page)         CT1 failures for the page as it is now; [] when all text passes.
//   parseColorAlpha(value)        alpha of a computed colour string (0 to 1).
//   isOutlineVisible(outline)     true when style is not none or hidden, width > 0 and colour alpha > 0.
//   frFailures(reading)           FR1 failures for one reading; [] when both checks pass.
//   readFr1Reading(page)          reads a loaded page: active element, Tab, next control. No input before the read.
//   readFr1(options)              opens a page at a URL and size, reads it with readFr1Reading, then closes the page.
//   cwFailures(reading)           CW1 failures for one reading; [] when the content column is wide enough.
//   rectOverlap(a, b)             overlap of two rects in px, or null when they do not overlap strictly.
//   goFailures(reading)           GO1 failures for one reading; [] when no text or control meets the Ghost.
//   readGo1Soil(page)             reads the [data-soil-strip] rect for GO1's reading.soil, or null.
//   readLc1Reading(page)          reads [data-figures-column] and [data-seal-group] rects from a loaded page.
//   lcFailures(reading)           LC1 failures for one reading; [] when the columns are coherent.
//   lcTrackFailures(reading)      LC1 failures for the step track gap; [] when the first line under it is clear.
//   rectGap(a, b)                 distance in px between two rects that do not overlap; 0 when they touch.
//   uqFailures(reading, opts)     UQ1 failures for one reading; [] when one wax seal and opts.wantDemoLabels
//                                 Demo labels show (default one; the /seal walk wants none).
//   readUq1Reading(page)          reads visible Demo labels (plus the Top_Bar chip) and wax seals on the Wait step.
//
// LC1 (GitHub issue #585, spec 17 D7): the Seal group sits at most 64 px right of the figures column and
//   its top lies inside the column's top and bottom. The reading is { figures, sealGroup }: each is one
//   rect { left, top, right, bottom } in CSS pixels, or null when the element is not on the page.
//   A gap of exactly 64 px passes; 65 px fails. A missing rect fails as "no measurement".
//   The column is [data-figures-column], or the marks card [data-card="marks"] when the figures
//   are not on screen (Break the seal shows the marks). LC1 also reads the step track: the
//   first text line under [data-step-track] starts at least 16 px below it (lcTrackFailures).
//
// GO1 (GitHub issue #583): no text line or control rect overlaps the Ghost drawn box. The reading is
//   { ghost, text, controls }: ghost is one rect or null, text is [{ label, rect }] (one rect per text
//   node Range), controls is [{ label, rect }]. A rect is { left, top, right, bottom } in CSS pixels,
//   the shape getBoundingClientRect returns. Edges that only touch do not overlap.
//   GO1 also tests each text rect against the optional soil rect ([data-soil-strip]); a text line that
//   overlaps the Soil strip fails with check "soil-overlap", and one closer than 8 px (touching
//   included) fails with "soil-clearance". No soil key, or soil null, skips that test.
//
// CW1 (GitHub issue #581, spec 17 D3): the [data-content-column] content box is at least
//   viewport width minus 48 px. The reading is { width, viewport }: width is the column's content
//   box width in CSS pixels (border-box width minus padding and border), viewport is the layout
//   viewport width in CSS pixels. Both are numbers; anything else fails as "no measurement".
//
// The reading shape, as produced by readFr1Reading:
//   {
//     active: { tagName, tabIndex, role, outline: { style, width, color } } | null,
//     next:   { tagName, label, outline: { style, width, color } } | null
//   }

const INTERACTIVE_TAGS = new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA"]);

/**
 * Alpha of a computed CSS colour string, from 0 (fully transparent) to 1.
 * Colours in a form this parser does not know count as opaque, so a check
 * never passes a visible outline by mistake.
 */
export function parseColorAlpha(value) {
  if (typeof value !== "string") return 1;
  const text = value.trim().toLowerCase();
  if (text === "" || text === "transparent") return 0;
  const match = /^rgba?\((.*)\)$/.exec(text);
  if (!match) return 1;
  const parts = match[1].replace("/", ",").split(/[\s,]+/).filter((part) => part !== "");
  if (parts.length < 4) return 1;
  const raw = parts[3];
  const alpha = raw.endsWith("%") ? parseFloat(raw) / 100 : parseFloat(raw);
  return Number.isFinite(alpha) ? alpha : 1;
}

/** Width in CSS pixels from a computed value such as "2px". Unknown values count as 0. */
function parseWidthPx(value) {
  const width = parseFloat(value);
  return Number.isFinite(width) ? width : 0;
}

/** True when the computed outline would be visible to a reader. */
export function isOutlineVisible(outline) {
  if (!outline) return false;
  const style = String(outline.style ?? "none").trim().toLowerCase();
  if (style === "none" || style === "hidden") return false;
  if (!(parseWidthPx(outline.width) > 0)) return false;
  return parseColorAlpha(outline.color) > 0;
}

/** True when the element is focusable by script but not by Tab, and not a control. */
function isNonInteractive(active) {
  if (!active) return false;
  const tabIndex = String(active.tabIndex ?? "");
  if (tabIndex !== "-1") return false;
  if (INTERACTIVE_TAGS.has(String(active.tagName ?? "").toUpperCase())) return false;
  if (String(active.role ?? "").toLowerCase() === "button") return false;
  return true;
}

/**
 * FR1 failures for one reading. An empty array means both checks pass.
 * Each failure names the rule, the element and what was drawn.
 */
export function frFailures(reading) {
  const failures = [];
  const active = reading?.active ?? null;
  const next = reading?.next ?? null;

  if (isNonInteractive(active) && isOutlineVisible(active.outline)) {
    failures.push({
      id: "FR1",
      check: "script-focus-outline",
      element: String(active.tagName ?? "").toLowerCase(),
      message: `Script-focused ${String(active.tagName ?? "").toLowerCase()} (tabindex -1) draws an outline: style ${active.outline.style}, width ${active.outline.width}, colour ${active.outline.color}.`,
    });
  }

  if (!next) {
    failures.push({
      id: "FR1",
      check: "tab-focus-ring",
      element: null,
      message: "Pressing Tab once reached no control, so no focus ring could be checked.",
    });
  } else if (!isOutlineVisible(next.outline)) {
    failures.push({
      id: "FR1",
      check: "tab-focus-ring",
      element: String(next.tagName ?? "").toLowerCase(),
      message: `The Tab-next ${String(next.tagName ?? "").toLowerCase()}${next.label ? ` (${next.label})` : ""} shows no focus ring.`,
    });
  }

  return failures;
}

/** Script run inside the page. Reads an element's computed outline. */
const READ_ACTIVE = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  const style = getComputedStyle(el);
  return {
    tagName: el.tagName,
    tabIndex: el.getAttribute("tabindex") ?? String(el.tabIndex),
    role: el.getAttribute("role") ?? "",
    label: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 80),
    outline: {
      style: style.outlineStyle,
      width: style.outlineWidth,
      color: style.outlineColor,
    },
  };
};

/**
 * Reads FR1 values from a page that is already at the step. It reads the active
 * element first, presses Tab once, then reads the newly focused control.
 * It sends no other input, so the first read shows the page as loaded.
 */
export async function readFr1Reading(page) {
  const active = await page.evaluate(READ_ACTIVE);
  await page.keyboard.press("Tab");
  const next = await page.evaluate(READ_ACTIVE);
  return { active, next };
}

/**
 * Opens a fresh page at a URL and size, reads FR1, then closes the page.
 * options: { browser, url, width, height, settleMs? }. The caller owns the browser.
 */
export async function readFr1(options) {
  const { browser, url, width, height, settleMs = 0 } = options;
  const context = await browser.newContext({ viewport: { width, height } });
  try {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load" });
    if (settleMs > 0) await page.waitForTimeout(settleMs);
    return await readFr1Reading(page);
  } finally {
    await context.close();
  }
}

// CT1 (GitHub issue #579). The viewports the rule runs at.
export const CT1_SIZES = ["390x844", "360x640"];

/**
 * CT1 failures for the page as it is now. Each failure names the element, its text,
 * the measured ratio and the ratio the text needs. The module is imported here, not at
 * the top of the file, so a Node that cannot load TypeScript still runs every other rule.
 */
export async function readCt1Failures(page) {
  const ct1 = await import("../../src/lib/layout-check-ct1.ts");
  const readings = await ct1.readTextContrast(page);
  return readings.flatMap((reading) => ct1.ctFailures(reading));
}

// CW1 (GitHub issue #581). The content column keeps at least this much room under a phone viewport.
export const CW1_INSET_PX = 48;

// The viewports CW1 runs at.
export const CW1_SIZES = ["390x844", "360x640"];

/**
 * CW1 failures for one reading: { width, viewport } in CSS pixels. An empty array means the
 * content column is at least viewport minus CW1_INSET_PX wide. Equal to the minimum passes.
 * Each failure starts with "CW1" and names the measured width and the minimum it needed.
 */
export function cwFailures(reading) {
  const width = reading?.width;
  const viewport = reading?.viewport;
  if (typeof width !== "number" || !Number.isFinite(width) || typeof viewport !== "number" || !Number.isFinite(viewport)) {
    return ["CW1 no [data-content-column] width to measure"];
  }
  const minimum = viewport - CW1_INSET_PX;
  if (width < minimum) {
    return [`CW1 content column ${width} px, want at least ${minimum} px (viewport ${viewport} px minus ${CW1_INSET_PX})`];
  }
  return [];
}

/** True when a rect has four finite numbers. Anything else is not a measurement. */
function isMeasuredRect(rect) {
  if (!rect) return false;
  return [rect.left, rect.top, rect.right, rect.bottom].every((value) => typeof value === "number" && Number.isFinite(value));
}

/**
 * Overlap of two rects in CSS pixels, or null when they do not overlap. The test is strict:
 * rects that only share an edge have zero overlap and return null.
 * Pure function with no DOM dependency.
 */
export function rectOverlap(a, b) {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (!(width > 0) || !(height > 0)) return null;
  return { width, height };
}

/**
 * GO1 failures for one reading. An empty array means no text line or control meets the Ghost,
 * and no text line meets the Soil strip when the reading carries one.
 * The reading is { ghost, text, controls, soil? }. soil is the [data-soil-strip] rect, or null when
 * the page has no strip. When soil is absent or null the Soil check is skipped; a measured soil
 * rect is tested against every text line. Each failure names the layer (text or control), the element
 * label and the overlap in px. A missing Ghost box or a missing rect fails as "no measurement", so a
 * check never passes silently. A missing Ghost box skips only the Ghost overlap: the Soil strip is
 * still tested against every text line, so a page with no Ghost drawn still gets its Soil reading.
 * With { ghostRequired: false } a page that draws no Ghost (ghost null) has no Ghost to overlap, so
 * that is not a failure; the caller reports it as a note. A Ghost rect that is present but not a
 * measurement still fails.
 */
export function goFailures(reading, { ghostRequired = true } = {}) {
  const ghost = reading?.ghost ?? null;
  const hasGhost = isMeasuredRect(ghost);
  const failures = hasGhost || (!ghostRequired && ghost === null)
    ? []
    : [{ id: "GO1", check: "ghost-overlap", layer: null, message: "GO1 no [data-ghost-box] rect to measure." }];

  const soil = reading?.soil ?? null;
  const layers = [
    { layer: "text", items: Array.isArray(reading?.text) ? reading.text : [] },
    { layer: "control", items: Array.isArray(reading?.controls) ? reading.controls : [] },
  ];
  for (const { layer, items } of layers) {
    for (const item of items) {
      const label = String(item?.label ?? "").trim().slice(0, 80) || layer;
      if (!isMeasuredRect(item?.rect)) {
        failures.push({ id: "GO1", check: "ghost-overlap", layer, message: `GO1 no measurement for ${layer} "${label}".` });
        continue;
      }
      const overlap = hasGhost ? rectOverlap(item.rect, ghost) : null;
      if (overlap) {
        failures.push({
          id: "GO1",
          check: "ghost-overlap",
          layer,
          message: `GO1 ${layer} "${label}" overlaps the Ghost by ${round(overlap.width)} px wide and ${round(overlap.height)} px tall.`,
        });
      }
      if (layer === "text" && isMeasuredRect(soil)) {
        const soilOverlap = rectOverlap(item.rect, soil);
        if (soilOverlap) {
          failures.push({
            id: "GO1",
            check: "soil-overlap",
            layer,
            message: `GO1 text "${label}" overlaps the Soil strip by ${round(soilOverlap.width)} px wide and ${round(soilOverlap.height)} px tall, want at least ${GO1_SOIL_CLEAR_PX} px clear.`,
          });
        } else {
          // Touching, or closer than GO1_SOIL_CLEAR_PX, fails too: the strip's drawn crest
          // rises above its box edge, so a line that only touches the box sits on the dirt.
          const gap = rectGap(item.rect, soil);
          if (gap < GO1_SOIL_CLEAR_PX) {
            failures.push({
              id: "GO1",
              check: "soil-clearance",
              layer,
              message: `GO1 text "${label}" is ${round(gap)} px from the Soil strip, want at least ${GO1_SOIL_CLEAR_PX} px clear.`,
            });
          }
        }
      }
    }
  }
  return failures;
}

// GO1: a text line must stay at least this far from the Soil strip's box. Touching fails.
export const GO1_SOIL_CLEAR_PX = 8;

/**
 * Distance in CSS px between two rects that do not overlap: the larger of the horizontal
 * and vertical gaps, 0 when they touch on an edge or a corner. Negative values never occur
 * for rects that do not overlap; callers test rectOverlap first.
 */
export function rectGap(a, b) {
  const dx = Math.max(b.left - a.right, a.left - b.right, 0);
  const dy = Math.max(b.top - a.bottom, a.top - b.bottom, 0);
  return Math.max(dx, dy);
}

/** Rounds to one decimal place for messages. */
function round(value) {
  return Math.round(value * 10) / 10;
}

// LC1 (GitHub issue #585). The Seal group may sit at most this far right of the figures column.
export const LC1_MAX_GAP_PX = 64;

// LC1: the first text line under the step track starts at least this far below the track.
// 16 px is the gap W8 already asks between the Top_Bar and a step heading.
export const LC1_TRACK_CLEAR_PX = 16;

/**
 * Script run inside the page. Reads the column the Seal group sits beside, the Seal group,
 * the step track and the nearest text line under the track, as plain rects.
 *
 * The column is [data-figures-column] when the figures show, else the marks card
 * ([data-card="marks"]): Break the seal shows the marks, not the figures, so a reader of
 * [data-figures-column] alone never measured the screen it was written for.
 */
const READ_LC1 = () => {
  const plain = (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const rectOf = (selector) => {
    const el = [...document.querySelectorAll(selector)].find(shown);
    return el ? plain(el.getBoundingClientRect()) : null;
  };
  const figuresEl = [...document.querySelectorAll("[data-figures-column]")].find(shown);
  const columnSource = figuresEl ? "[data-figures-column]" : '[data-card="marks"]';
  const figures = figuresEl ? plain(figuresEl.getBoundingClientRect()) : rectOf('[data-card="marks"]');

  const trackEl = [...document.querySelectorAll("[data-step-track]")].find(shown) ?? null;
  const track = trackEl ? plain(trackEl.getBoundingClientRect()) : null;
  let below = null;
  if (trackEl && track) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const value = (n.textContent ?? "").trim();
      const parent = n.parentElement;
      if (!value || !parent || trackEl.contains(parent) || parent.closest("script, style, noscript")) continue;
      const cs = getComputedStyle(parent);
      if (cs.visibility === "hidden" || (parent.checkVisibility && !parent.checkVisibility({ opacityProperty: true }))) continue;
      // Screen-reader-only text (a 1 px clipped box, such as "Step 1 of 4: Remember") is not drawn.
      const box = parent.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (!(r.width > 0 && r.height > 0)) continue;
        // Only lines in the track's column, from the track's top down.
        if (r.right <= track.left || r.left >= track.right || r.bottom <= track.top) continue;
        if (!below || r.top < below.rect.top) below = { label: value.slice(0, 40), rect: plain(r) };
      }
    }
  }
  return { figures, columnSource, sealGroup: rectOf("[data-seal-group]"), track, below };
};

// GO1 soil reader: the [data-soil-strip] rect for goFailures' reading.soil, or null when the page has no strip.
const READ_GO1_SOIL = () => {
  const el = document.querySelector("[data-soil-strip]");
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};

/** Reads the Soil strip rect for GO1 from a loaded page. Sends no input. */
export async function readGo1Soil(page) {
  return page.evaluate(READ_GO1_SOIL);
}

/** Reads LC1 values from a page that is already at the Break the seal step. Sends no input. */
export async function readLc1Reading(page) {
  return page.evaluate(READ_LC1);
}

/**
 * LC1 failures for one reading. An empty array means the columns are coherent:
 * the Seal group starts at most LC1_MAX_GAP_PX right of the figures column, and its top
 * lies within the column's top and bottom. Each failure names the check and the measured value.
 */
export function lcFailures(reading) {
  const figures = reading?.figures ?? null;
  const sealGroup = reading?.sealGroup ?? null;
  if (!isMeasuredRect(figures) || !isMeasuredRect(sealGroup)) {
    return [{ id: "LC1", check: "column-coherence", message: "LC1 no [data-figures-column], [data-card=\"marks\"] or [data-seal-group] rect to measure." }];
  }

  const failures = [];
  const column = reading?.columnSource ?? "[data-figures-column]";
  const gap = sealGroup.left - figures.right;
  if (gap > LC1_MAX_GAP_PX) {
    failures.push({
      id: "LC1",
      check: "column-gap",
      message: `LC1 Seal group starts ${round(gap)} px right of the column ${column}, want at most ${LC1_MAX_GAP_PX} px.`,
    });
  }
  if (sealGroup.top < figures.top || sealGroup.top > figures.bottom) {
    failures.push({
      id: "LC1",
      check: "column-top",
      message: `LC1 Seal group top ${round(sealGroup.top)} px is outside the column ${column}, ${round(figures.top)} px to ${round(figures.bottom)} px.`,
    });
  }
  return failures;
}
/**
 * LC1 step track failures for one reading. The first text line under the step track must
 * start at least LC1_TRACK_CLEAR_PX below the track's bottom; a line that touches or
 * overlaps the track fails. The reading is { track, below } from readLc1Reading. A missing
 * track fails as "no measurement"; a track with no text under it passes.
 */
export function lcTrackFailures(reading) {
  const track = reading?.track ?? null;
  if (!isMeasuredRect(track)) {
    return [{ id: "LC1", check: "track-gap", message: "LC1 no [data-step-track] rect to measure." }];
  }
  const below = reading?.below ?? null;
  if (!below) return [];
  if (!isMeasuredRect(below.rect)) {
    return [{ id: "LC1", check: "track-gap", message: `LC1 no measurement for text "${String(below.label ?? "").trim()}" under the step track.` }];
  }
  const gap = below.rect.top - track.bottom;
  if (gap >= LC1_TRACK_CLEAR_PX) return [];
  const label = String(below.label ?? "").trim().slice(0, 80) || "text";
  return [{
    id: "LC1",
    check: "track-gap",
    message: `LC1 text "${label}" starts ${round(gap)} px below the step track, want at least ${LC1_TRACK_CLEAR_PX} px.`,
  }];
}

// SF1 (GitHub issue #587, spec 17 D1, bugfix 2.1): the Seal panel fills its surface. The reading is
//   { panelWidth, surfaceWidth, creamRun, onCard? }, widths in CSS px. onCard false (a panel on the
//   desk with no [data-card], the Wait step) skips the width test and keeps the cream-strip test. creamRun is the widest run, in CSS px, of
//   cream pixels (each channel within SF1_CREAM_TOLERANCE of SF1_CREAM) on a row through the panel's
//   middle, outside the panel. A run wider than SF1_MAX_CREAM_RUN_PX is a cream strip beside the panel.
//   Any failure is a BLOCKER.
export const SF1_RATIO = 0.99;
export const SF1_CREAM = [246, 234, 212];
export const SF1_CREAM_TOLERANCE = 8;
export const SF1_MAX_CREAM_RUN_PX = 2;

/** True when an RGB triple is cream within SF1_CREAM_TOLERANCE on every channel. */
function isCream(r, g, b) {
  return (
    Math.abs(r - SF1_CREAM[0]) <= SF1_CREAM_TOLERANCE &&
    Math.abs(g - SF1_CREAM[1]) <= SF1_CREAM_TOLERANCE &&
    Math.abs(b - SF1_CREAM[2]) <= SF1_CREAM_TOLERANCE
  );
}

/**
 * Widest run of cream pixels in one row of RGBA bytes, in image pixels. Pixels with index in
 * [excludeFrom, excludeTo) belong to the panel and break a run. Pure function.
 */
export function creamRunPx(rgba, excludeFrom, excludeTo) {
  const width = Math.floor(rgba.length / 4);
  let best = 0;
  let run = 0;
  for (let x = 0; x < width; x += 1) {
    const inPanel = x >= excludeFrom && x < excludeTo;
    const i = x * 4;
    const cream = !inPanel && isCream(rgba[i], rgba[i + 1], rgba[i + 2]);
    run = cream ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

/**
 * SF1 failures for one reading. An empty array means the panel fills at least 99% of its surface
 * and no cream strip wider than SF1_MAX_CREAM_RUN_PX sits beside it.
 */
export function sfFailures(reading) {
  const panelWidth = reading?.panelWidth;
  const surfaceWidth = reading?.surfaceWidth;
  const creamRun = reading?.creamRun;
  const measured = [panelWidth, surfaceWidth, creamRun].every((value) => typeof value === "number" && Number.isFinite(value));
  if (!measured) {
    return [{ id: "SF1", check: "panel-fills-surface", message: 'SF1 no [data-seal-step], [data-live-wait] or [data-card="live-sealed"] panel, surface or cream row to measure.' }];
  }

  const failures = [];
  const minimum = SF1_RATIO * surfaceWidth;
  // The width test is for a panel inside a step card (Press the seal). A panel on the desk with
  // no card (the Wait step) is centred by design; only a cream strip beside it is a failure.
  if (reading?.onCard !== false && panelWidth < minimum) {
    failures.push({
      id: "SF1",
      check: "panel-width",
      message: `SF1 Seal panel is ${round(panelWidth)} px wide in a ${round(surfaceWidth)} px surface, want at least ${round(minimum)} px (99%).`,
    });
  }
  if (creamRun > SF1_MAX_CREAM_RUN_PX) {
    failures.push({
      id: "SF1",
      check: "cream-strip",
      message: `SF1 a cream strip ${round(creamRun)} px wide sits beside the Seal panel, want at most ${SF1_MAX_CREAM_RUN_PX} px.`,
    });
  }
  return failures;
}

/** Script run inside the page. Reads the Seal panel, its surface and the viewport. Sends no input. */
const READ_SF1 = () => {
  // Press the seal's panel, or on the Wait step the Wait panel ([data-live-wait]).
  const panel = document.querySelector("[data-seal-step]") ?? document.querySelector("[data-live-wait]");
  // The Keep step of /seal has neither: its panel is the sealed view, [data-card="live-sealed"], a
  // paper panel centred in the step by design. That attribute is on the panel itself, so
  // closest("[data-card]") would make the panel its own surface and always pass. Measure it like
  // the Wait panel instead: against its parent, for a cream strip beside it, with no width test.
  if (!panel) {
    const keep = document.querySelector('[data-card="live-sealed"]');
    const parent = keep?.parentElement;
    if (!keep || !parent) return null;
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    return { onCard: false, panel: box(keep), surface: box(parent), viewport: { width: window.innerWidth, height: window.innerHeight } };
  }
  const card = panel.closest("[data-card]");
  const surface = card ?? panel.parentElement;
  if (!surface) return null;
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };
  return {
    onCard: card !== null,
    panel: rectOf(panel),
    surface: rectOf(surface),
    viewport: { width: window.innerWidth, height: window.innerHeight },
  };
};

/** Script run in a blank page. Decodes a PNG (base64) and returns the first row as RGBA bytes. */
const DECODE_ROW = async (b64) => {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, 1).data;
  return { width: img.width, rgba: Array.from(data) };
};

/**
 * Reads SF1 values from a page already at the Press the seal step. It takes one clipped screenshot
 * row through the panel's middle, decodes it in a blank page of the same context, and measures the
 * cream run outside the panel. The row is null when the panel's middle is outside the viewport.
 */
export async function readSf1Reading(page) {
  const rects = await page.evaluate(READ_SF1);
  if (!rects) return { panelWidth: null, surfaceWidth: null, creamRun: null };
  const { panel, surface, viewport, onCard } = rects;
  const left = Math.max(0, surface.left);
  const right = Math.min(viewport.width, surface.right);
  // The middle of the panel's visible part. The Wait panel is taller than a 900 px viewport,
  // so the middle of the whole panel can sit below the fold.
  const visibleTop = Math.max(0, panel.top);
  const visibleBottom = Math.min(viewport.height, panel.bottom);
  const midY = Math.round(visibleTop + (visibleBottom - visibleTop) / 2);
  if (!(right > left) || midY < 0 || midY >= viewport.height) {
    return { panelWidth: panel.width, surfaceWidth: surface.width, creamRun: null, onCard };
  }

  const png = await page.screenshot({ clip: { x: left, y: midY, width: right - left, height: 1 } });
  const probe = await page.context().newPage();
  let row;
  try {
    await probe.goto("about:blank");
    row = await probe.evaluate(DECODE_ROW, png.toString("base64"));
  } finally {
    await probe.close();
  }

  const scale = row.width / (right - left);
  const excludeFrom = Math.round((panel.left - left) * scale);
  const excludeTo = Math.round((panel.right - left) * scale);
  const runPx = creamRunPx(row.rgba, excludeFrom, excludeTo);
  return { panelWidth: panel.width, surfaceWidth: surface.width, creamRun: runPx / scale, onCard };
}

// TT1 (GitHub issue #587, spec 17 D1, bugfix 2.2): the visible wax mark the reader presses is at least
// TT1_MIN_PX square at rest. The reading is { targets: [{ label, wax }] }, one entry per press target,
// where wax is { width, height } in CSS px of the [data-wax] mark (the transform included), or null when
// the target holds no mark. The button wrapper's size never stands in for the mark. Any failure is a BLOCKER.
export const TT1_MIN_PX = 44;

/**
 * TT1 failures for one reading. An empty array means every press target's wax mark is at least
 * TT1_MIN_PX in both width and height. A target with no measurable mark fails.
 */
export function ttFailures(reading) {
  const targets = Array.isArray(reading?.targets) ? reading.targets : [];
  if (targets.length === 0) {
    return [{ id: "TT1", check: "wax-target-size", message: "TT1 no [data-press-target] found to measure." }];
  }

  const failures = [];
  for (const target of targets) {
    const label = String(target?.label ?? "").trim().slice(0, 80) || "press target";
    const wax = target?.wax ?? null;
    const measured = wax && Number.isFinite(wax.width) && Number.isFinite(wax.height);
    if (!measured) {
      failures.push({ id: "TT1", check: "wax-target-size", message: `TT1 no [data-wax] mark measured for "${label}".` });
      continue;
    }
    if (wax.width < TT1_MIN_PX || wax.height < TT1_MIN_PX) {
      failures.push({
        id: "TT1",
        check: "wax-target-size",
        message: `TT1 wax mark for "${label}" is ${round(wax.width)} x ${round(wax.height)} px at rest, want at least ${TT1_MIN_PX} x ${TT1_MIN_PX} px.`,
      });
    }
  }
  return failures;
}

/**
 * Script run inside the page. One entry per press target: [data-press-target], or a role=button that
 * holds a [data-wax] mark. Reads the mark's rect only. Sends no input, so it reads the step at rest.
 */
const READ_TT1 = () => {
  const root = document.querySelector("[data-seal-step]") ?? document;
  const targets = Array.from(root.querySelectorAll("[data-press-target], [role='button']")).filter(
    (el) => el.matches("[data-press-target]") || el.querySelector("[data-wax]"),
  );
  return targets.map((el) => {
    const label = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 80);
    const wax = el.matches("[data-wax]") ? el : el.querySelector("[data-wax]");
    if (!wax) return { label, wax: null };
    const r = wax.getBoundingClientRect();
    return { label, wax: { width: r.width, height: r.height } };
  });
};

/** Reads TT1 values from a page at the Press the seal step, before any pointer event. Sends no input. */
export async function readTt1Reading(page) {
  return { targets: await page.evaluate(READ_TT1) };
}

// UQ1 (GitHub issue #589, spec 17 unique-quiet rules): one "Demo" label and one wax seal on the Wait
// step. The reading is { demoLabels, seals }: demoLabels counts visible [data-demo-label] elements
// plus the Top_Bar "Demo" chip (a leaf element whose text is "Demo" and that carries no
// [data-demo-label]); seals counts visible [data-wax-seal] elements on the step. The count is over
// the document, not only the first viewport: opening the Backup_Key_Card scrolls the envelope's seal
// above the fold, and the step still has exactly one seal. Any count other than 1 is a failure.
export const UQ1_WANT = 1;

/**
 * UQ1 failures for one reading. An empty array means exactly `wantDemoLabels` Demo labels (one by
 * default; none on a real letter sealed on /seal) and exactly `wantSeals` [data-wax-seal] marks (one by
 * default) are visible. Each failure
 * names the count, what was counted and the count wanted.
 */
export function uqFailures(reading, { wantDemoLabels = UQ1_WANT, wantSeals = UQ1_WANT } = {}) {
  const demoLabels = reading?.demoLabels;
  const seals = reading?.seals;
  const measured = [demoLabels, seals].every((value) => typeof value === "number" && Number.isFinite(value));
  if (!measured) {
    return [{ id: "UQ1", check: "unique-demo-label-and-seal", message: "UQ1 no Demo label or wax seal count to measure." }];
  }

  const failures = [];
  if (demoLabels !== wantDemoLabels) {
    failures.push({
      id: "UQ1",
      check: "unique-demo-label",
      message: `UQ1 ${demoLabels} visible "Demo" labels, want ${wantDemoLabels}.`,
    });
  }
  if (seals !== wantSeals) {
    failures.push({
      id: "UQ1",
      check: "unique-wax-seal",
      message: `UQ1 ${seals} visible wax seals in the first viewport, want ${wantSeals}.`,
    });
  }
  return failures;
}

/**
 * Script run inside the page. Counts visible Demo labels, the Top_Bar Demo chip and wax seals on
 * the step. Visible means laid out (a client rect with width and height) and not hidden by
 * visibility. Seals are counted across the document, so a reader who has scrolled the open
 * Backup_Key_Card into view still gets the one envelope seal. Sends no input.
 */
const READ_UQ1 = (demoLabel) => {
  const visible = (el) => {
    if (!el) return false;
    if (getComputedStyle(el).visibility === "hidden") return false;
    const rects = el.getClientRects();
    if (rects.length === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const labels = [...document.querySelectorAll("[data-demo-label]")].filter(visible).length;
  const chips = [...document.body.querySelectorAll("*")].filter(
    (el) =>
      el.children.length === 0 &&
      el.textContent.trim() === demoLabel &&
      !el.closest("[data-demo-label]") &&
      visible(el),
  ).length;
  const seals = [...document.querySelectorAll("[data-wax-seal]")].filter(visible).length;
  return { demoLabels: labels + chips, seals };
};

/** Reads UQ1 values from a page at the Wait step. Sends no input. */
export async function readUq1Reading(page) {
  return page.evaluate(READ_UQ1, "Demo");
}

// WH1 (GitHub issue #712): on the Wait step the page has exactly one visible h1, no visible h2 sits
// above the step content, and document.activeElement is that h1 after arrival. The reading is
// { h1Count, h1Top, activeIsH1, activeTag, activeId, activeTop, contentTop, h2Before }:
//   h1Count      number of visible h1 elements.
//   h1Top        top of the single h1 in CSS pixels, or null when there is not exactly one.
//   activeIsH1   true when document.activeElement is the single visible h1.
//   activeTag    tag name of document.activeElement (lower case), or null.
//   activeId     id of document.activeElement, or null.
//   activeTop    top of document.activeElement in CSS pixels, or null.
//   contentTop   top of the step content ([data-card="live-sealed"]) in CSS pixels, or null.
//   h2Before     { text, top } for the first visible h2 whose top is above the step content, or null.
// Every failure names the offending value and its y position. The reader is readWh1Reading in layout-check.mjs.

/**
 * WH1 failures for one reading. An empty array means one visible h1, no visible h2 above the step
 * content, and focus on that h1.
 */
export function wh1Failures(reading) {
  const failures = [];
  const fail = (message) => failures.push({ id: "WH1", check: "wait-heading-focus", message: `WH1 ${message}` });
  const count = reading?.h1Count;
  if (typeof count !== "number" || !Number.isFinite(count)) {
    return [{ id: "WH1", check: "wait-heading-focus", message: "WH1 no h1 count to measure." }];
  }
  if (count !== 1) {
    fail(`${count} visible h1 elements, want 1.`);
  }
  if (typeof reading.contentTop !== "number" || !Number.isFinite(reading.contentTop)) {
    fail("no step content ([data-card=\"live-sealed\"]) to measure against.");
  }
  const h2 = reading.h2Before;
  if (h2 && typeof h2.top === "number") {
    fail(`visible h2 "${h2.text}" at y ${Math.round(h2.top)} sits above the step content at y ${Math.round(reading.contentTop ?? 0)}, want none.`);
  }
  if (reading.activeIsH1 !== true) {
    const who = reading.activeTag ? `${reading.activeTag}${reading.activeId ? `#${reading.activeId}` : ""}` : "nothing";
    const where = typeof reading.activeTop === "number" ? ` at y ${Math.round(reading.activeTop)}` : "";
    const h1 = typeof reading.h1Top === "number" ? ` (the h1 is at y ${Math.round(reading.h1Top)})` : "";
    fail(`document.activeElement is ${who}${where}, want the single h1${h1}.`);
  }
  return failures;
}

// TB1 (GitHub issue #715, spec 21 Requirement 5, design A3): one Top_Bar on every route and state.
// Each reading is one route and state at one Checked_Size:
//   { route, state, size, topbar, wordmark, controls, motion, demoChip, demoLabels, strays }
//   topbar, wordmark, controls: one rect { left, top, right, bottom } in CSS px, or null when not on the page.
//   motion, demoChip: a rect or null (null means the control is not drawn on that route, which passes).
//   demoLabels: [rect], every visible Demo label on the page. A label outside the bar fails.
//   strays: [{ label, rect }], controls or Demo labels drawn between the bar and the page content.
// Failures: a box of the bar, Wordmark, Controls_Group, Motion_Control or Demo_Chip outside [data-topbar];
// a Demo label outside the bar; a stray control below the bar's bottom; and, across the readings at one
// size, a Wordmark left edge or Controls_Group right edge that differs by more than TB1_TOLERANCE_PX.
// Pure function of the readings. Any failure is a BLOCKER.
export const TB1_TOLERANCE_PX = 1;

/** True when rect lies inside bar, allowing TB1_TOLERANCE_PX of slack on every edge. */
function tb1Contained(rect, bar) {
  return (
    rect.left >= bar.left - TB1_TOLERANCE_PX &&
    rect.right <= bar.right + TB1_TOLERANCE_PX &&
    rect.top >= bar.top - TB1_TOLERANCE_PX &&
    rect.bottom <= bar.bottom + TB1_TOLERANCE_PX
  );
}

/**
 * TB1 failures for a set of readings. An empty array means every reading keeps its controls
 * inside one Top_Bar, and every Wordmark and Controls_Group edge agrees within TB1_TOLERANCE_PX
 * across the routes measured at the same size. Each failure names the route, state, size and check.
 */
export function tb1Failures(readings) {
  const list = Array.isArray(readings) ? readings : [];
  const failures = [];
  const where = (reading) => `${reading.route}${reading.state ? ` (${reading.state})` : ""} at ${reading.size}`;
  const fail = (reading, check, message) => {
    failures.push({ id: "TB1", check, route: reading.route, state: reading.state ?? null, size: reading.size, message: `TB1 ${message}` });
  };

  for (const reading of list) {
    const bar = reading?.topbar ?? null;
    if (!isMeasuredRect(bar)) {
      fail(reading, "topbar-missing", `no [data-topbar] measured on ${where(reading)}.`);
      continue;
    }
    if (!isMeasuredRect(reading.wordmark)) {
      fail(reading, "wordmark-missing", `no Wordmark measured on ${where(reading)}.`);
    } else if (!tb1Contained(reading.wordmark, bar)) {
      fail(reading, "wordmark-outside-bar", `Wordmark is outside [data-topbar] on ${where(reading)}.`);
    }
    if (!isMeasuredRect(reading.controls)) {
      fail(reading, "controls-missing", `no Controls_Group measured on ${where(reading)}.`);
    } else if (!tb1Contained(reading.controls, bar)) {
      fail(reading, "controls-outside-bar", `Controls_Group is outside [data-topbar] on ${where(reading)}.`);
    }
    if (isMeasuredRect(reading.motion) && !tb1Contained(reading.motion, bar)) {
      fail(reading, "motion-outside-bar", `Motion_Control is outside [data-topbar] on ${where(reading)}.`);
    }
    if (isMeasuredRect(reading.demoChip) && !tb1Contained(reading.demoChip, bar)) {
      fail(reading, "demo-chip-outside-bar", `Demo_Chip is outside [data-topbar] on ${where(reading)}.`);
    }
    for (const label of Array.isArray(reading.demoLabels) ? reading.demoLabels : []) {
      if (isMeasuredRect(label) && !tb1Contained(label, bar)) {
        fail(reading, "demo-label-outside-bar", `a Demo label sits outside [data-topbar] on ${where(reading)}.`);
        break;
      }
    }
    for (const stray of Array.isArray(reading.strays) ? reading.strays : []) {
      if (isMeasuredRect(stray?.rect) && stray.rect.top >= bar.bottom - TB1_TOLERANCE_PX) {
        fail(reading, "stray-below-bar", `"${String(stray.label ?? "").trim().slice(0, 40)}" takes a row below [data-topbar] on ${where(reading)}.`);
        break;
      }
    }
  }

  // Across the routes at one size, every Wordmark left edge and Controls_Group right edge must agree.
  const sizes = [...new Set(list.map((reading) => reading?.size))];
  for (const size of sizes) {
    const group = list.filter((reading) => reading?.size === size);
    const edges = [
      { name: "Wordmark left", check: "wordmark-left", value: (r) => (isMeasuredRect(r.wordmark) ? r.wordmark.left : null) },
      { name: "Controls_Group right", check: "controls-right", value: (r) => (isMeasuredRect(r.controls) ? r.controls.right : null) },
    ];
    for (const edge of edges) {
      const measured = group.map((reading) => ({ reading, value: edge.value(reading) })).filter((item) => item.value !== null);
      if (measured.length < 2) continue;
      const min = Math.min(...measured.map((item) => item.value));
      const max = Math.max(...measured.map((item) => item.value));
      if (max - min <= TB1_TOLERANCE_PX) continue;
      for (const { reading, value } of measured) {
        // A reading is flagged when another reading at this size is more than the tolerance away from it.
        if (Math.max(value - min, max - value) > TB1_TOLERANCE_PX) {
          fail(
            reading,
            edge.check,
            `${edge.name} is ${round(value)} px on ${where(reading)}; the routes at ${size} span ${round(min)} to ${round(max)} px, want within ${TB1_TOLERANCE_PX} px.`,
          );
        }
      }
    }
  }
  return failures;
}
// Spec 21 requirement 6 (design A4, issue #719): the rows LS1, HC1 and FG1 on the landing page and
// the footer. LS1 (the landing seal inside the First_Viewport) is measured in layout-check.mjs, with
// its own minimum widths. The pure rules for HC1 and FG1 and the blocker classification live here.

// LS1 (L1.2) minimum landing seal width. Measured at the sizes LS1 runs at (1440 and 390 as before,
// and 1280, the First_Viewport size added by spec 21).
export const LS1_MIN_PX = { 1440: 160, 1280: 160, 390: 120 };
// LS1 blocks at these sizes only (spec 21 requirement 6). Elsewhere a failure is polish.
export const LS1_BLOCKER_SIZES = ["1280x800", "1440x900"];

// HC1 runs where the Landing_Ghost is drawn (LG1 hides it below 900 px). It always blocks.
export const HC1_SIZES = ["1440x900", "1280x800"];
const HC1_TOLERANCE_PX = 0.5;

// The Ghost_Body_Box: the drawing's box less the G1 margins (12% each side, 15.5% top, 12% bottom).
export function ghostBodyBox(box) {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  return {
    left: box.left + 0.12 * width,
    right: box.right - 0.12 * width,
    top: box.top + 0.155 * height,
    bottom: box.bottom - 0.12 * height,
  };
}

/** True when inner lies inside outer, allowing HC1_TOLERANCE_PX of slack on every edge. */
function hc1Inside(inner, outer) {
  return (
    inner.left >= outer.left - HC1_TOLERANCE_PX &&
    inner.right <= outer.right + HC1_TOLERANCE_PX &&
    inner.top >= outer.top - HC1_TOLERANCE_PX &&
    inner.bottom <= outer.bottom + HC1_TOLERANCE_PX
  );
}

/** True when two rects overlap by more than an edge touch. */
function hc1Meets(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/**
 * HC1 failures. envelope is the visible [data-landing-seal] (the Hero_Envelope), seal is the wax
 * seal inside it, ghost is the Landing_Ghost's drawn box, headlines are the h1's line boxes. Each
 * rect is { left, top, right, bottom } in CSS px, or null when it was not measured. Pure. An empty
 * array passes: the envelope lies inside the ghost body box, the seal lies inside the envelope, and
 * no headline line box meets the envelope or the body box.
 */
export function hc1Failures({ envelope, seal, ghost, headlines }) {
  if (!isMeasuredRect(envelope)) return ["HC1.1 no visible [data-landing-seal] to measure"];
  if (!isMeasuredRect(ghost)) return ["HC1.1 no Landing_Ghost box to measure"];
  const body = ghostBodyBox(ghost);
  const out = [];
  if (!hc1Inside(envelope, body)) out.push("HC1.1 Hero_Envelope is not inside the Landing_Ghost body box");
  if (!isMeasuredRect(seal)) out.push("HC1.2 no seal to measure inside the Hero_Envelope");
  else if (!hc1Inside(seal, envelope)) out.push("HC1.2 seal is not inside the Hero_Envelope");
  const lines = Array.isArray(headlines) ? headlines.filter(isMeasuredRect) : [];
  if (lines.some((line) => hc1Meets(line, envelope))) out.push("HC1.3 a headline line box meets the Hero_Envelope");
  if (lines.some((line) => hc1Meets(line, body))) out.push("HC1.3 a headline line box meets the Landing_Ghost body box");
  return out;
}

// FG1 (spec 21 requirement 5): the Footer_Gap on every route at these sizes is at most FG1_MAX_GAP_PX.
export const FG1_MAX_GAP_PX = 64;
export const FG1_GAP_SIZES = ["1440x900", "1280x800", "390x844"];
// At 360 x 640 FG1 checks only the #199 case: the footer sits below all page content, with no overlap.
export const FG1_OVERLAP_SIZES = ["360x640"];

/**
 * FG1 failures for one reading. gap is the distance in CSS px from the bottom of the page's content
 * box (the bottom of <main>, which includes its reserved padding) to the top of the footer's first
 * line of text, or null when it was not measured. overlaps is true when the footer box starts above
 * the content box bottom. checkGap and checkOverlap pick the checks for the size. Pure.
 */
export function fg1Failures({ gap, overlaps, checkGap, checkOverlap }) {
  const out = [];
  if (checkOverlap && overlaps) out.push("FG1 (#199) the footer overlaps the page content");
  if (checkGap) {
    if (gap === null || gap === undefined || Number.isNaN(gap)) out.push("FG1 no Footer_Gap to measure (no footer text or no <main>)");
    else if (gap > FG1_MAX_GAP_PX) out.push(`FG1 Footer_Gap is ${round(gap)} px, need at most ${FG1_MAX_GAP_PX} px`);
  }
  return out;
}

/**
 * Whether a row that is not always a blocker blocks at this size. HC1 and FG1 always block (their
 * sizes are set where they run). LS1 blocks only at LS1_BLOCKER_SIZES. Pure.
 */
export function specBlockerAt(id, size) {
  if (id === "HC1" || id === "FG1") return true;
  if (id === "LS1") return LS1_BLOCKER_SIZES.includes(size);
  return false;
}
