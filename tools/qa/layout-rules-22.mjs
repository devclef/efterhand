// Spec 22 browser rules for the layout check (GitHub issue #118; design.md, "Check hooks and new
// layout rules"). They apply to a page whose root has data-look="22". Pages without it keep the
// old rules in tools/qa/layout-check.mjs, unchanged.
//
// Rule IDs: layout-check.mjs already uses N1 to N8 for older rows, so, as design.md says, these
// rules are named S22-N1 to S22-N8. Every failure is a BLOCKER.
//
//   S22-N1  no sideways scroll at the given size, and also at 320 px wide.
//   S22-N2  exactly one h1, and at most one [data-primary].
//   S22-N3  on a [data-fits] page, every [data-primary] and [data-press] is fully inside the first
//           screen (document coordinates, so scrolling does not change the answer). A [data-fits]
//           page with neither fails: there is nothing to keep in view.
//   S22-N4  buttons, links outside running text and fields are at least 44 px tall. A link is in
//           running text when its nearest block holds letters or digits outside any link. A tick
//           box or radio is measured by its label (the target a finger hits), else by itself.
//   S22-N5  no text line reaches past the edge of a box that clips it (overflow hidden or clip),
//           sideways or at the bottom, and no text line overlaps another block's text or a control
//           it is not part of. Text in a visually hidden box (a screen reader label) is left out. A
//           sticky box is compared where it sits in the page's flow, not where it is stuck. What is
//           inside a fixed box is compared only with the rest of that box. A working line clamp
//           (-webkit-line-clamp on a vertical -webkit-box that hides its overflow) is a planned
//           cut: the lines after its count that lie wholly below the box are left out of every part
//           of this rule. The lines inside the count are still checked, and so is a later line that
//           shows in the box, as one does when the box is taller than its count.
//   S22-N6  text contrast at least 4.5:1 against the colour behind it; field boundary contrast at
//           least 3:1. The boundary is the drawn border (width over 0, a style other than none or
//           hidden, a colour that is not fully transparent): the bottom one, else another drawn
//           side. With no drawn border it is the field's own fill (a background colour that is not
//           fully transparent). A field with neither has no boundary to measure and is skipped, as
//           design.md asks for a borderless name and letter.
//   S22-N7  no [data-ghost], [data-ghost-pit], soil ([data-soil-canvas], [data-soil-strip]), serif
//           text, or the old orange accent (#ff7b1c, or the --accent token when a page defines it).
//   S22-N8  the computed font of every [data-look="22"] root, every text element and every control
//           is Geist, and document.fonts reports a Geist face loaded. The body does not count: in
//           the app the root is a div inside a body that keeps the old look's font.
//
// The ghost, soil, serif and orange detectors reuse the selectors and colour of the old rules in
// layout-check.mjs (GZ1 and LG1 for [data-ghost] and [data-ghost-pit], GO1 for [data-soil-strip],
// FONT1 for the --font-serif token, ACCENT_HEX and the --accent token for orange). They are copied,
// not imported: page.evaluate serialises each in-page function, so it can use nothing outside its
// own body, and layout-check.mjs imports this file.
//
// Exports:
//   S22_RULE_IDS              the rule IDs, in order.
//   S22_SIZES                 the sizes the rules run at (1440x900, 390x844).
//   S22_N1_NARROW_PX          the extra width S22-N1 checks (320).
//   S22_LEVEL                 the report level of every failure ("blocker").
//   isLook22(root)            true when root, an ancestor or a descendant has data-look="22".
//                             Runs in the page (pass it to page.evaluate) or on any DOM element.
//   readIsLook22(page)        isLook22 on the loaded page's document element.
//   S22_READ(options)         the in-page check: { "S22-N2": [problem, ...], ... } for options.ids.
//   S22_N1_READ()             the in-page sideways-scroll reading at the current size.
//   checkS22Rule(page, id)    failures [{ id, level, message }] for one rule; [] when it passes.
//   checkS22(page, ids)       failures for every rule in ids (default all).

export const S22_RULE_IDS = ["S22-N1", "S22-N2", "S22-N3", "S22-N4", "S22-N5", "S22-N6", "S22-N7", "S22-N8"];
export const S22_SIZES = ["1440x900", "390x844"];
export const S22_N1_NARROW_PX = 320;
export const S22_LEVEL = "blocker";

const S22_OPTIONS = {
  minTargetPx: 44,
  textContrast: 4.5,
  fieldContrast: 3,
  accentHex: "#ff7b1c",
};

/**
 * True when root, one of its ancestors or one of its descendants carries data-look="22".
 * With no root it reads the document element, so page.evaluate(isLook22) works as is.
 */
export function isLook22(root) {
  const el = root ?? (typeof document !== "undefined" ? document.documentElement : null);
  if (!el || typeof el.getAttribute !== "function") return false;
  if (el.getAttribute("data-look") === "22") return true;
  if (typeof el.closest === "function" && el.closest('[data-look="22"]')) return true;
  return typeof el.querySelector === "function" && !!el.querySelector('[data-look="22"]');
}

/** isLook22 on the page's document element. */
export async function readIsLook22(page) {
  return page.evaluate(isLook22);
}

/** Sideways scroll at the current size: { scrollWidth, clientWidth, width }. */
export const S22_N1_READ = () => {
  const doc = document.documentElement;
  const body = document.body;
  return {
    scrollWidth: Math.max(doc.scrollWidth, body ? body.scrollWidth : 0),
    clientWidth: doc.clientWidth,
    width: innerWidth,
  };
};

/**
 * The in-page check for S22-N2 to S22-N8. Self-contained: page.evaluate serialises it.
 * Returns an object keyed by rule ID; each value is a list of problems (empty when it passes).
 */
export const S22_READ = async ({ ids, minTargetPx, textContrast, fieldContrast, accentHex }) => {
  const out = {};
  for (const id of ids) out[id] = [];

  // --- shared helpers ---
  const css = (el) => getComputedStyle(el);
  const shown = (el) => {
    if (!el || el.getClientRects().length === 0) return false;
    const cs = css(el);
    if (cs.visibility === "hidden" || cs.visibility === "collapse") return false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (parseFloat(css(n).opacity) === 0) return false;
    }
    return true;
  };
  const box = (el) => el.getBoundingClientRect();
  const tiny = (r) => r.width <= 1 || r.height <= 1;
  const nameOf = (el) => {
    const tag = el.tagName.toLowerCase();
    const text = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || "").replace(/\s+/g, " ").trim().slice(0, 32);
    return text ? `${tag} "${text}"` : tag;
  };
  const textNodes = () => {
    const nodes = [];
    if (!document.body) return nodes;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      const el = n.parentElement;
      if (!el || el.closest("script, style, template, noscript, option") || !shown(el)) continue;
      nodes.push(n);
    }
    return nodes;
  };
  const fragmentsOf = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].filter((r) => !tiny(r));
  };
  const blockOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const d = css(n).display;
      if (d !== "inline" && d !== "contents") return n;
    }
    return document.body;
  };
  const meets = (a, b, by = 1) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > by && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > by;
  const firstFamily = (v) => (v || "").split(",")[0].trim().replace(/^["']|["']$/g, "");
  const isGeist = (fam) => /^_*geist(?![a-z])/i.test(fam) && !/fallback|mono/i.test(fam);
  const SERIF_NAMES = /^(serif|ui-serif|georgia|times|times new roman|cambria|palatino|book antiqua)$|garamond|baskerville|caslon/i;
  const FIELD_SELECTOR = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]), textarea, select';
  const BUTTON_SELECTOR = 'button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"], summary';
  const CONTROL_SELECTOR = `a[href], ${BUTTON_SELECTOR}, ${FIELD_SELECTOR}, input[type="checkbox"], input[type="radio"]`;
  const textElements = () => [...new Set(textNodes().map((n) => n.parentElement))];

  // Clipping, for S22-N5. Range.getClientRects() ignores it, so the rule works it out here.
  const hides = (v) => v === "hidden" || v === "clip";
  // Overflow does not apply to an inline box, except an inline svg.
  const overflowOf = (el) => {
    const cs = css(el);
    const applies = cs.display !== "contents" && (cs.display !== "inline" || el.tagName.toLowerCase() === "svg");
    return applies ? { x: cs.overflowX, y: cs.overflowY } : { x: "visible", y: "visible" };
  };
  const paddingBox = (el) => {
    const r = box(el);
    const cs = css(el);
    const width = (side) => parseFloat(cs[`border${side}Width`]) || 0;
    return { left: r.left + width("Left"), right: r.right - width("Right"), top: r.top + width("Top"), bottom: r.bottom - width("Bottom") };
  };
  // The next box up whose overflow can clip el. An absolute or fixed box skips the ancestors
  // between it and the box it is placed against.
  const containerOf = (el) => {
    const position = css(el).position;
    let n = el.parentElement;
    if (position !== "absolute" && position !== "fixed") return n;
    for (; n; n = n.parentElement) {
      const cs = css(n);
      if (cs.transform !== "none" || cs.filter !== "none" || cs.perspective !== "none") return n;
      if (position === "absolute" && cs.position !== "static") return n;
    }
    return null;
  };
  // True when clip-path leaves nothing of el, as inset(50%) does.
  const clipPathHides = (el) => {
    const v = css(el).clipPath;
    if (/^circle\(0(px|%)?[ )]/.test(v)) return true;
    const m = /^inset\(([^()]+)\)/.exec(v);
    if (!m) return false;
    const [top, right = top, bottom = top, left = right] = m[1].split("round")[0].trim().split(/\s+/);
    const r = box(el);
    const px = (part, size) => (part.endsWith("%") ? (parseFloat(part) / 100) * size : parseFloat(part));
    return px(top, r.height) + px(bottom, r.height) >= r.height - 0.01 || px(left, r.width) + px(right, r.width) >= r.width - 0.01;
  };
  // True when el or an ancestor is a visually hidden box: at most 1 px along an axis it clips, or
  // clipped to nothing by clip-path. Only screen readers get its text.
  const visuallyHidden = (el) => {
    for (let n = el; n; n = n.parentElement) if (clipPathHides(n)) return true;
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = containerOf(n)) {
      const { x, y } = overflowOf(n);
      const r = box(n);
      if ((hides(x) && r.width <= 1) || (hides(y) && r.height <= 1)) return true;
    }
    return false;
  };
  // A line's rect is as tall as the font, which is taller than a tight line. Trim it to the line.
  const lineBox = (r, el) => {
    const height = el instanceof SVGElement ? NaN : parseFloat(css(el).lineHeight);
    const trim = height < r.height ? (r.height - height) / 2 : 0;
    return { left: r.left, right: r.right, top: r.top + trim, bottom: r.bottom - trim };
  };

  // What read() returns while el has these inline styles. Its own inline style is put back at once.
  const readWith = (el, styles, read) => {
    const hadStyle = el.hasAttribute("style");
    const style = el.style.cssText;
    try {
      for (const [name, value] of Object.entries({ transition: "none", ...styles })) el.style.setProperty(name, value, "important");
      return read();
    } finally {
      // Through cssText, because the app's CSP blocks setAttribute("style"). Chromium leaves an
      // empty attribute behind unless it is read before it is removed.
      el.style.cssText = style;
      if (!hadStyle && el.getAttribute("style") !== null) el.removeAttribute("style");
    }
  };

  // Line clamps, for S22-N5.
  // The line count of a working clamp on el, else 0. A clamp works only on a vertical -webkit-box.
  // Chromium reports the display of a clamped one as flow-root, the same as a real flow-root, where
  // the clamp does nothing. So display is read with the clamp off.
  const clampCount = (el) => {
    const cs = css(el);
    const count = parseInt(cs.webkitLineClamp, 10);
    if (!(count > 0) || cs.webkitBoxOrient !== "vertical" || !hides(overflowOf(el).y)) return 0;
    const display = readWith(el, { "-webkit-line-clamp": "none" }, () => css(el).display);
    return /^-webkit-(inline-)?box$/.test(display) ? count : 0;
  };
  // The rects that make up el's own lines, as Chromium counts them for a clamp: text, line breaks
  // and boxes that sit in a line. A float, a placed box or a block that lays out its own lines
  // (overflow other than visible, flex, grid) adds none.
  const linePieces = (el) =>
    [...el.childNodes].flatMap((n) => {
      if (n.nodeType === 3) {
        const range = document.createRange();
        range.selectNodeContents(n);
        return [...range.getClientRects()].map((r) => lineBox(r, el));
      }
      if (n.nodeType !== 1) return [];
      const cs = css(n);
      if (cs.display === "none" || cs.float !== "none" || cs.position === "absolute" || cs.position === "fixed") return [];
      if (n.matches("br")) return [...n.getClientRects()].map((r) => lineBox(r, el));
      if (cs.display.startsWith("inline-") || n.matches("img, svg, canvas, video")) return [box(n)];
      const sameLines = ["inline", "contents"].includes(cs.display) || (["block", "list-item"].includes(cs.display) && cs.overflowY === "visible");
      return sameLines ? linePieces(n) : [];
    });
  const clampEnds = new Map();
  // Where the last line a clamp allows ends, or null when el has no working clamp or no more lines
  // than its count. Pieces share a line when the middle of one is above the bottom of the other, so
  // a name split over inline elements, or with small or raised text, counts once per line.
  const clampEnd = (el) => {
    if (!clampEnds.has(el)) {
      const count = clampCount(el);
      const bottoms = [];
      const pieces = count ? linePieces(el).filter((r) => r.bottom > r.top) : [];
      for (const r of pieces.sort((a, b) => a.top - b.top)) {
        const last = bottoms.length - 1;
        if (last >= 0 && (r.top + r.bottom) / 2 < bottoms[last]) bottoms[last] = Math.max(bottoms[last], r.bottom);
        else bottoms.push(r.bottom);
      }
      clampEnds.set(el, count && bottoms.length > count ? bottoms[count - 1] : null);
    }
    return clampEnds.get(el);
  };
  // True when a line clamp on el or a box around it hides the whole line r (a lineBox).
  const clampedAway = (r, el) => {
    for (let n = el; n; n = containerOf(n)) {
      const end = clampEnd(n);
      if (end !== null && (r.top + r.bottom) / 2 > end && r.top >= paddingBox(n).bottom - 1) return true;
    }
    return false;
  };

  // Sticky and fixed boxes, for S22-N5. While a sticky box is stuck it lies over content that
  // scrolls clear of it, so it is measured where the flow puts it.
  const stickyShifts = new Map();
  // How far a sticky box is from its place in the flow. As a relative box with no offsets it takes
  // the same space and sits in that place.
  const stickyShift = (el) => {
    if (!stickyShifts.has(el)) {
      const stuck = box(el);
      const flow = readWith(el, { inset: "auto", position: "relative" }, () => box(el));
      stickyShifts.set(el, { dx: flow.left - stuck.left, dy: flow.top - stuck.top });
    }
    return stickyShifts.get(el);
  };
  // The nearest fixed box around el (null when there is none), and the way back to the flow.
  const placeOf = (el) => {
    const place = { layer: null, dx: 0, dy: 0 };
    for (let n = el; n; n = n.parentElement) {
      const position = css(n).position;
      if (position === "fixed") {
        place.layer = n;
        break;
      }
      if (position === "sticky") {
        const { dx, dy } = stickyShift(n);
        place.dx += dx;
        place.dy += dy;
      }
    }
    return place;
  };
  const moved = (r, { dx, dy }) => ({ left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy });

  // Colour parsing and WCAG 2.2 contrast.
  const probe = document.createElement("span");
  probe.style.display = "none";
  document.documentElement.appendChild(probe);
  const rgbaOf = (value) => {
    const m = /^rgba?\(([^)]+)\)$/.exec(String(value).trim());
    if (!m) return null;
    const p = m[1].replace("/", " ").split(/[\s,]+/).filter(Boolean).map(Number);
    if (p.length < 3 || p.slice(0, 3).some((x) => !Number.isFinite(x))) return null;
    return [p[0], p[1], p[2], p.length > 3 && Number.isFinite(p[3]) ? p[3] : 1];
  };
  const resolve = (value) => {
    probe.style.color = "";
    probe.style.color = value;
    return probe.style.color === "" ? null : css(probe).color;
  };
  const over = (top, under) => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
  };
  // The opaque colour behind el: its own and its ancestors' backgrounds, composited, over white.
  const backdropOf = (el) => {
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = rgbaOf(css(n).backgroundColor);
      if (c && c[3] > 0) {
        layers.push(c);
        if (c[3] >= 1) break;
      }
    }
    let colour = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i -= 1) colour = over(layers[i], colour);
    return colour;
  };
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const hex = (c) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

  try {
    if (out["S22-N2"]) {
      const h1s = [...document.querySelectorAll("h1")].filter((el) => el.getClientRects().length > 0);
      if (h1s.length !== 1) out["S22-N2"].push(`${h1s.length} h1 headings, need exactly 1`);
      const primaries = [...document.querySelectorAll("[data-primary]")].filter(shown);
      if (primaries.length > 1) out["S22-N2"].push(`${primaries.length} [data-primary] buttons, need at most 1`);
    }

    if (out["S22-N3"] && document.querySelector("[data-fits]")) {
      const targets = [...document.querySelectorAll("[data-primary], [data-press]")].filter(shown);
      if (targets.length === 0) out["S22-N3"].push("[data-fits] page with no [data-primary] or [data-press] to keep in view");
      for (const el of targets) {
        const r = box(el);
        const top = r.top + scrollY;
        const bottom = r.bottom + scrollY;
        const left = r.left + scrollX;
        const right = r.right + scrollX;
        if (top < -0.5 || left < -0.5 || right > innerWidth + 0.5 || bottom > innerHeight + 0.5) {
          const which = el.hasAttribute("data-press") ? "[data-press]" : "[data-primary]";
          out["S22-N3"].push(`${which} ${nameOf(el)} at ${left.toFixed(0)},${top.toFixed(0)} to ${right.toFixed(0)},${bottom.toFixed(0)} is not inside the first screen ${innerWidth}x${innerHeight}`);
        }
      }
    }

    if (out["S22-N4"]) {
      // Running text: the link's block holds, in its own line flow, letters or digits outside any link.
      const nodes = textNodes();
      const inRunningText = (a) => {
        const block = blockOf(a.parentElement ?? a);
        return nodes.some((n) => block.contains(n) && !n.parentElement.closest("a") && blockOf(n.parentElement) === block && /[\p{L}\p{N}]/u.test(n.nodeValue));
      };
      const check = (el, measured, kind) => {
        if (!shown(measured)) return;
        const r = box(measured);
        if (tiny(r)) return;
        if (r.height < minTargetPx - 0.5) out["S22-N4"].push(`${kind} ${nameOf(el)} is ${r.height.toFixed(1)} px tall, need ${minTargetPx}`);
      };
      for (const el of document.querySelectorAll(BUTTON_SELECTOR)) check(el, el, "button");
      for (const el of document.querySelectorAll("a[href]")) if (shown(el) && !inRunningText(el)) check(el, el, "link");
      for (const el of document.querySelectorAll(FIELD_SELECTOR)) check(el, el, "field");
      for (const el of document.querySelectorAll('input[type="checkbox"], input[type="radio"]')) {
        const label = el.closest("label") ?? (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null);
        check(el, label && shown(label) ? label : el, "tick box");
      }
    }

    if (out["S22-N5"]) {
      const texts = textNodes().filter((n) => !visuallyHidden(n.parentElement));
      const seenLines = new Map(texts.map((n) => [n, fragmentsOf(n).filter((r) => !clampedAway(lineBox(r, n.parentElement), n.parentElement))]));

      // Cut text: follow each line up through the boxes that clip or scroll it. A box that hides
      // its overflow is at fault when the line reaches past its edge. After each box only the part
      // of the line inside it goes on, so an outer box is not blamed for what an inner one hides.
      const cuts = new Map();
      for (const node of texts) {
        for (const line of seenLines.get(node)) {
          let r = lineBox(line, node.parentElement);
          for (let n = node.parentElement; n && n !== document.body && n !== document.documentElement; n = containerOf(n)) {
            const { x, y } = overflowOf(n);
            if (x === "visible" && y === "visible") continue;
            const edge = paddingBox(n);
            const sideways = hides(x) ? Math.max(r.right - edge.right, edge.left - r.left) : 0;
            const below = hides(y) ? r.bottom - edge.bottom : 0;
            if (sideways > 1 || below > 1) {
              const cut = cuts.get(n) ?? { sideways: 0, below: 0 };
              cuts.set(n, { sideways: Math.max(cut.sideways, sideways), below: Math.max(cut.below, below) });
            }
            r = {
              left: x === "visible" ? r.left : Math.max(r.left, edge.left),
              right: x === "visible" ? r.right : Math.min(r.right, edge.right),
              top: y === "visible" ? r.top : Math.max(r.top, edge.top),
              bottom: y === "visible" ? r.bottom : Math.min(r.bottom, edge.bottom),
            };
            if (r.right <= r.left || r.bottom <= r.top) break;
          }
        }
      }
      for (const [el, { sideways, below }] of cuts) {
        if (sideways > 1) out["S22-N5"].push(`${nameOf(el)} cuts its text sideways (a line runs ${sideways.toFixed(0)} px past its edge)`);
        else out["S22-N5"].push(`${nameOf(el)} cuts its text at the bottom (a line runs ${below.toFixed(0)} px past its edge)`);
      }

      const lines = texts
        .map((n) => {
          const el = n.parentElement;
          const place = placeOf(el);
          return { el, block: blockOf(el), layer: place.layer, rects: seenLines.get(n).map((r) => moved(r, place)) };
        })
        .filter((t) => t.rects.length > 0);
      const seen = new Set();
      for (let i = 0; i < lines.length; i += 1) {
        for (let j = i + 1; j < lines.length; j += 1) {
          const a = lines[i];
          const b = lines[j];
          if (a.block === b.block || a.layer !== b.layer) continue;
          if (a.rects.some((ra) => b.rects.some((rb) => meets(ra, rb)))) {
            const key = `${nameOf(a.el)}|${nameOf(b.el)}`;
            if (!seen.has(key)) out["S22-N5"].push(`text ${nameOf(a.el)} overlaps text ${nameOf(b.el)}`);
            seen.add(key);
          }
        }
      }
      const controls = [...document.querySelectorAll(CONTROL_SELECTOR)]
        .filter((el) => shown(el) && !visuallyHidden(el))
        .map((el) => {
          const place = placeOf(el);
          // A link inside a clamped name has one rect per line, hidden lines too.
          const inline = css(el).display === "inline";
          const rects = [...el.getClientRects()].filter((r) => !tiny(r) && !clampedAway(inline ? lineBox(r, el) : r, el));
          return { el, layer: place.layer, rects: rects.map((r) => moved(r, place)) };
        });
      for (const t of lines) {
        for (const { el: c, layer, rects } of controls) {
          if (layer !== t.layer || c.contains(t.el)) continue;
          if (t.rects.some((rt) => rects.some((rc) => meets(rt, rc)))) {
            const key = `${nameOf(t.el)}|${nameOf(c)}`;
            if (!seen.has(key)) out["S22-N5"].push(`text ${nameOf(t.el)} overlaps control ${nameOf(c)}`);
            seen.add(key);
          }
        }
      }
    }

    if (out["S22-N6"]) {
      for (const el of textElements()) {
        if (el.closest(":disabled")) continue;
        const ink = rgbaOf(css(el).color);
        if (!ink) continue;
        const back = backdropOf(el);
        const r = ratio(over(ink, back), back);
        if (r < textContrast - 0.005) out["S22-N6"].push(`text ${nameOf(el)} ${hex(over(ink, back))} on ${hex(back)} is ${r.toFixed(2)}:1, need ${textContrast}:1`);
      }
      for (const el of document.querySelectorAll(FIELD_SELECTOR)) {
        if (!shown(el) || el.disabled) continue;
        const cs = css(el);
        const outside = backdropOf(el.parentElement ?? document.documentElement);
        const border = ["Bottom", "Top", "Left", "Right"]
          .filter((side) => parseFloat(cs[`border${side}Width`]) > 0 && !["none", "hidden"].includes(cs[`border${side}Style`]))
          .map((side) => rgbaOf(cs[`border${side}Color`]))
          .find((c) => c && c[3] > 0);
        const fill = rgbaOf(cs.backgroundColor);
        if (!border && !(fill && fill[3] > 0)) continue;
        const edge = border ? over(border, outside) : backdropOf(el);
        const r = ratio(edge, outside);
        if (r < fieldContrast - 0.005) out["S22-N6"].push(`field ${nameOf(el)} ${border ? "border" : "fill"} ${hex(edge)} on ${hex(outside)} is ${r.toFixed(2)}:1, need ${fieldContrast}:1`);
      }
    }

    if (out["S22-N7"]) {
      for (const sel of ["[data-ghost]", "[data-ghost-pit]", "[data-soil-canvas]", "[data-soil-strip]"]) {
        const n = document.querySelectorAll(sel).length;
        if (n > 0) out["S22-N7"].push(`${n} ${sel} element(s) in the document`);
      }
      const serifToken = firstFamily(css(document.documentElement).getPropertyValue("--font-serif"));
      for (const el of textElements()) {
        const fam = firstFamily(css(el).fontFamily);
        if (SERIF_NAMES.test(fam) || (serifToken && fam === serifToken)) out["S22-N7"].push(`text ${nameOf(el)} is set in the serif ${fam}`);
      }
      const accents = [resolve(accentHex), resolve(css(document.documentElement).getPropertyValue("--accent").trim())].filter(Boolean);
      const hasOwnText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && /\S/.test(n.nodeValue));
      for (const el of document.body ? document.body.querySelectorAll("*") : []) {
        if (!shown(el)) continue;
        const cs = css(el);
        const hits = [];
        if (hasOwnText(el) && accents.includes(cs.color)) hits.push("text");
        if (accents.includes(cs.backgroundColor)) hits.push("fill");
        for (const side of ["Top", "Right", "Bottom", "Left"]) {
          if ((parseFloat(cs[`border${side}Width`]) || 0) > 0 && cs[`border${side}Style`] !== "none" && accents.includes(cs[`border${side}Color`])) {
            hits.push("border");
            break;
          }
        }
        if (el instanceof SVGElement && (accents.includes(resolve(cs.fill)) || accents.includes(resolve(cs.stroke)))) hits.push("svg paint");
        if (hits.length) out["S22-N7"].push(`${nameOf(el)} uses the old accent colour (${hits.join(", ")})`);
      }
    }

    if (out["S22-N8"]) {
      await document.fonts.ready;
      const roots = [...document.querySelectorAll('[data-look="22"]')];
      if (roots.length === 0) out["S22-N8"].push('no [data-look="22"] root to read the font from');
      for (const root of roots) {
        const fam = firstFamily(css(root).fontFamily);
        if (!isGeist(fam)) out["S22-N8"].push(`[data-look="22"] root font is ${fam || "unset"}, need Geist`);
      }
      // Tick boxes and radios draw no glyphs, so their font does not count.
      const glyphControls = [...document.querySelectorAll(`a[href], ${BUTTON_SELECTOR}, ${FIELD_SELECTOR}`)].filter(shown);
      const els = new Set([...textElements(), ...glyphControls]);
      for (const el of els) {
        const fam = firstFamily(css(el).fontFamily);
        if (!isGeist(fam)) out["S22-N8"].push(`${nameOf(el)} font is ${fam}, need Geist`);
      }
      const loaded = [...document.fonts].some((f) => isGeist(firstFamily(f.family)) && f.status === "loaded");
      if (!loaded) out["S22-N8"].push("document.fonts reports no Geist face loaded");
    }
  } finally {
    probe.remove();
  }
  return out;
};

function sizeOf(page) {
  const v = page.viewportSize();
  if (!v) throw new Error("S22-N1 needs a page with a fixed viewport size");
  return v;
}

/** S22-N1 problems at the current size, then at S22_N1_NARROW_PX wide. The size is restored. */
async function n1Problems(page) {
  const problems = [];
  const at = async (label) => {
    const r = await page.evaluate(S22_N1_READ);
    if (r.scrollWidth > r.clientWidth) problems.push(`sideways scroll at ${label}: content ${r.scrollWidth} px in ${r.clientWidth} px`);
  };
  const size = sizeOf(page);
  await at(`${size.width}x${size.height}`);
  if (size.width !== S22_N1_NARROW_PX) {
    await page.setViewportSize({ width: S22_N1_NARROW_PX, height: size.height });
    try {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await at(`${S22_N1_NARROW_PX}x${size.height}`);
    } finally {
      await page.setViewportSize(size);
    }
  }
  return problems;
}

/** Failures for every rule in ids, as [{ id, level, message }]. [] when all pass. */
export async function checkS22(page, ids = S22_RULE_IDS) {
  for (const id of ids) if (!S22_RULE_IDS.includes(id)) throw new Error(`unknown spec 22 rule ${id}`);
  const failures = [];
  const inPage = ids.filter((id) => id !== "S22-N1");
  const found = inPage.length ? await page.evaluate(S22_READ, { ids: inPage, ...S22_OPTIONS }) : {};
  if (ids.includes("S22-N1")) found["S22-N1"] = await n1Problems(page);
  for (const id of S22_RULE_IDS) {
    for (const message of found[id] ?? []) failures.push({ id, level: S22_LEVEL, message });
  }
  return failures;
}

/** Failures for one rule, as [{ id, level, message }]. [] when it passes. */
export async function checkS22Rule(page, id) {
  return checkS22(page, [id]);
}
