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
//   S22-N5  no text is cut off (overflow hidden or clip with more content than box) and no text
//           line overlaps another block's text or a control it is not part of.
//   S22-N6  text contrast at least 4.5:1 against the colour behind it; field boundary contrast at
//           least 3:1 (the border when it is drawn, else the field fill).
//   S22-N7  no [data-ghost], [data-ghost-pit], soil ([data-soil-canvas], [data-soil-strip]), serif
//           text, or the old orange accent (#ff7b1c, or the --accent token when a page defines it).
//   S22-N8  the computed font of the body, every text element and every control is Geist, and
//           document.fonts reports a Geist face loaded.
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
      for (const el of document.body ? document.body.querySelectorAll("*") : []) {
        if (el.matches("input, textarea, select, script, style, template") || !shown(el)) continue;
        const cs = css(el);
        const clipsX = cs.overflowX === "hidden" || cs.overflowX === "clip";
        const clipsY = cs.overflowY === "hidden" || cs.overflowY === "clip";
        if (!clipsX && !clipsY) continue;
        if (tiny(box(el)) || !/\S/.test(el.textContent || "")) continue;
        if (clipsX && el.scrollWidth > el.clientWidth + 1) out["S22-N5"].push(`${nameOf(el)} cuts its text sideways (${el.scrollWidth} > ${el.clientWidth} px)`);
        else if (clipsY && el.scrollHeight > el.clientHeight + 1) out["S22-N5"].push(`${nameOf(el)} cuts its text at the bottom (${el.scrollHeight} > ${el.clientHeight} px)`);
      }
      const lines = textNodes().map((n) => ({ el: n.parentElement, block: blockOf(n.parentElement), rects: fragmentsOf(n) })).filter((t) => t.rects.length > 0);
      const seen = new Set();
      for (let i = 0; i < lines.length; i += 1) {
        for (let j = i + 1; j < lines.length; j += 1) {
          const a = lines[i];
          const b = lines[j];
          if (a.block === b.block) continue;
          if (a.rects.some((ra) => b.rects.some((rb) => meets(ra, rb)))) {
            const key = `${nameOf(a.el)}|${nameOf(b.el)}`;
            if (!seen.has(key)) out["S22-N5"].push(`text ${nameOf(a.el)} overlaps text ${nameOf(b.el)}`);
            seen.add(key);
          }
        }
      }
      const controls = [...document.querySelectorAll(CONTROL_SELECTOR)].filter(shown);
      for (const t of lines) {
        for (const c of controls) {
          if (c.contains(t.el)) continue;
          const crects = [...c.getClientRects()].filter((r) => !tiny(r));
          if (t.rects.some((rt) => crects.some((rc) => meets(rt, rc)))) {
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
        const width = parseFloat(cs.borderBottomWidth) || 0;
        const border = rgbaOf(cs.borderBottomColor);
        const drawn = width > 0 && cs.borderBottomStyle !== "none" && cs.borderBottomStyle !== "hidden" && border && border[3] > 0;
        const edge = drawn ? over(border, outside) : backdropOf(el);
        const r = ratio(edge, outside);
        if (r < fieldContrast - 0.005) out["S22-N6"].push(`field ${nameOf(el)} ${drawn ? "border" : "fill"} ${hex(edge)} on ${hex(outside)} is ${r.toFixed(2)}:1, need ${fieldContrast}:1`);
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
      const bodyFam = document.body ? firstFamily(css(document.body).fontFamily) : "";
      if (!isGeist(bodyFam)) out["S22-N8"].push(`body font is ${bodyFam || "unset"}, need Geist`);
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
