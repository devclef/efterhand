#!/usr/bin/env node
// Efterhand layout check (spec 22 design.md, "Check hooks and new layout rules").
// Owner-only: tools/** is not an agent path.
//
// One command opens every page of the app in headless Chromium at each size, walks the
// sealing and opening flows through the spec 22 hooks (tools/qa/layout-screens-22.mjs), and
// on every screen it reaches runs the rules in tools/qa/layout-rules-22.mjs and the
// neutrality rows. It prints one line per result. Every page gets the same rules: there is
// one look.
//
// Rules, on every screen:
//   S22-N1  no sideways scroll, also at 320 px
//   S22-N2  exactly one h1, at most one [data-primary]
//   S22-N3  on [data-fits], [data-primary] or [data-press] fully inside the first screen
//   S22-N4  buttons, links outside running text and fields at least 44 px tall
//   S22-N5  no text cut or overlapping other text or a control
//   S22-N6  text contrast at least 4.5:1, field borders 3:1
//   S22-N7  no [data-ghost], [data-ghost-pit], soil canvas, serif or old accent colour
//   S22-N8  the computed font is Geist and it has loaded
//   NT1     no judgement word and no exclamation mark in UI copy (neutrality.md, tone.md)
//   NT2     no red or green text (neutrality.md)
//   walk    a flow that cannot be finished, or a page root without its data-screen hook
//
// What is opened, by stage group (--stages):
//   landing      /                       (data-screen="home")
//   seal         /seal, walked to Sealed three ways: with a passkey, with a passkey and the
//                backup key card, and with the backup key only. A Chrome DevTools virtual
//                authenticator answers the passkey prompts (CTAP2, with PRF for the passkey
//                walks and without it for the backup key walk). Simulated_Mode is never used.
//   opening      QA letters on /l/<id>, sealed with --seed-letters (tools/qa/qa-letters.mjs):
//                Still sealed, then Unlock with the backup key, Remember and Reveal, for a
//                letter with figures and one without.
//   letter-page  /l/<unknown id>             (data-screen="not-found")
//   letters      /letters and /open
//   how          /how-it-is-sealed
//
// Line format: <PASS|BLOCKER|polish|note> <id> <name> <WxH> <stage> <detail>.
//
// Usage:
//   npm run layout-check -- --url http://localhost:3000
//   npm run layout-check -- --url http://localhost:3000 --sizes 390x844
//   npm run layout-check -- --url http://localhost:3000 --stages seal,opening --seed-letters
//
// Options:
//   --url <origin>      Required. The running app. Start it first, with its migrations run.
//   --seed-letters      Seal fresh QA letters into the database DATABASE_URL names, which
//                       must be a throwaway test or qa database, and walk them. Without it
//                       the opening walks are notes.
//   --sizes <WxH,...>   Viewports. Default 1440x900,390x844 (design.md).
//   --all-sizes         Seven sizes from 360x640 to 2560x1440, for a wider pass.
//   --only-sizes a,b    Every section only at these sizes.
//   --stages a,b        Only these stage groups (layout-scope.mjs STAGE_GROUPS).
//   --jobs N            Sections run N at a time in one browser (default 4).
//   --quiet             Prints only BLOCKER lines, "could not run" notes and the summary.
//                       The full output always goes to <shots>/layout-check.log.
//   --save-blockers f   Writes the run's BLOCKER and polish rows to f (JSON).
//   --baseline f|main   Marks each BLOCKER new or already on main; only new ones fail.
//                       "main" asks tools/qa/layout-baseline.mjs for the cached main run.
//   --shots <dir>       Screenshots go to <dir>/<WxH>/<stage>.png. Default layout-check-shots.
//   --chromium <path>   Chromium binary. Default $CHROMIUM_PATH, then /usr/bin/chromium.
//
// Results:
//   BLOCKER  Fails the run: every S22 rule, NT1 and NT2 failure, and a walk that stops.
//   polish   Reported, never fails the run.
//   note     A walk that could not start (no QA letters) or a check that could not run.
//
// Exit codes: 0 no (new) blocker. 1 at least one. 2 the check could not start (bad
// arguments, no Chromium, or the app does not answer at --url). 3 the run did not finish.
// A browser that closes part-way is started again and the section re-run once. SIGHUP is
// ignored; SIGTERM and SIGINT stop the run and still print the summary.

import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  ALL_STAGE_GROUPS,
  baselineGaps,
  blockersFile,
  matchBaseline,
  PAGES,
  parseSizeList,
  parseStages,
  readBlockersFile,
  resultOf,
  sectionRuns,
  summaryLines,
} from "./layout-scope.mjs";
import { checkS22, S22_RULE_IDS } from "./layout-rules-22.mjs";
import { readScreen, walkScreens } from "./layout-screens-22.mjs";

export const DEFAULT_SIZES = ["1440x900", "390x844"];
const ALL_SIZES = ["360x640", "390x844", "1024x768", "1280x800", "1440x900", "1920x1080", "2560x1440"];
export const DEFAULT_JOBS = 4;

// How long a page may take to show its [data-screen] root after load.
const FIRST_SCREEN_MS = 15000;
const SEAL_PATH = "/seal";
const SEAL_LETTER = "A letter for the layout check.";
const OPENING_ROUTE = "/l/<qa-letter>";
const QA_LETTERS_NOTE = "no QA letter: run with --seed-letters and DATABASE_URL naming a throwaway test or qa database";

// The seal walks. Each one starts a fresh browser context with its own virtual authenticator,
// which holds no Efterhand passkey yet, so none presses "I already have an Efterhand passkey".
export const SEAL_PATHS = [
  { key: "passkey", label: "with a passkey", passkey: true, card: "none" },
  { key: "passkey-card", label: "with a passkey and the backup key card", passkey: true, card: "offer" },
  { key: "backup-only", label: "with the backup key only", passkey: false, card: "none" },
];

// The choices a seal path makes on the screens (layout-screens-22.mjs).
export function sealWalkChoices(path) {
  return {
    passkey: path.passkey,
    backup: !path.passkey || path.card === "offer",
    backupCard: path.card === "offer",
    existingPasskey: false,
    letter: SEAL_LETTER,
  };
}

// The opening walks, one per QA letter that opens. The answers go into name="remember".
export const OPENING_WALKS = [
  { key: "qa-figures", fixture: "figures", answers: () => ["Remembered for the QA walk", "12"] },
  { key: "qa-questions", fixture: "questions", answers: () => ["Remembered for the QA walk", "Remembered again"] },
];

// The seal routes allow a few seals per client per hour (rate-limit.ts). Each sealing walk
// sends its own X-Forwarded-For from TEST-NET-2 (198.51.100.0/24, RFC 5737), so the walks of
// one run do not use up one client's seals. The limits in the app stay as they are.
let sealClientCount = 0;
export function sealWalkClient(n) {
  return `198.51.100.${(n % 254) + 1}`;
}
async function asOwnSealClient(page) {
  sealClientCount += 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": sealWalkClient(sealClientCount) });
}

// What a run against `url` must fix before the seal walks can measure /seal, from the HTML
// /seal served, or null when the sealing flow is there. Pure, so tests check it.
export function sealSetupWarning(html, url) {
  const start = `Start the app with RP_ID=localhost APP_ORIGIN=${url}.`;
  if (html.includes('id="live-unavailable-heading"')) {
    return `${SEAL_PATH} says sealing is not available on this server (no RP_ID), so the seal walks are not measured. ${start}`;
  }
  if (!html.includes('data-seal-mode="real"')) {
    return `${SEAL_PATH} does not show the sealing flow, so the seal walks are not measured. ${start}`;
  }
  return null;
}

// The neutrality rows, in the page: judgement words, exclamation marks, and red or green text.
// Text a reader or author typed ([data-user-content]) is never checked.
const NEUTRALITY = () => {
  const JUDGEMENT = /\b(soared|plunged|skyrocketed|finally|cheaper|dearer|better|worse)\b/i;
  const hueName = (css) => {
    const parts = css.match(/[\d.]+/g);
    if (!parts || parts.length < 3) return null;
    if (parts.length > 3 && Number(parts[3]) < 0.5) return null;
    const [r, g, b] = parts.slice(0, 3).map((v) => Number(v) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d < 0.25 || max < 0.4) return null;
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    if (h <= 15 || h >= 345) return "red";
    if (h >= 80 && h <= 170) return "green";
    return null;
  };
  const judgement = new Set();
  const exclaim = new Set();
  const colour = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent.trim();
    const el = n.parentElement;
    if (!text || !el || el.closest("script, style, noscript")) continue;
    if (el.closest("[data-user-content]")) continue;
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const match = text.match(JUDGEMENT);
    if (match) judgement.add(match[0].toLowerCase());
    if (text.includes("!")) exclaim.add(text.slice(0, 40));
    const hue = hueName(getComputedStyle(el).color);
    if (hue) colour.add(`${hue} text "${text.slice(0, 40)}"`);
  }
  return { judgement: [...judgement], exclaim: [...exclaim], colour: [...colour] };
};

async function checkNeutrality(page, ctx) {
  const r = await page.evaluate(NEUTRALITY);
  if (r.judgement.length) ctx.rep.add("blocker", "NT1", `judgement word in UI copy: ${r.judgement.join(", ")}`);
  if (r.exclaim.length) ctx.rep.add("blocker", "NT1", `exclamation mark in UI copy: ${r.exclaim.slice(0, 3).map((t) => `"${t}"`).join(", ")}`);
  if (r.colour.length) ctx.rep.add("blocker", "NT2", `${r.colour.slice(0, 3).join("; ")} (red and green are not used for text)`);
  if (!r.judgement.length && !r.exclaim.length && !r.colour.length) ctx.rep.add("ok", "NT1", "no judgement words, exclamation marks or red or green text");
}

// S22-N1 to S22-N8 at the page's current size: one BLOCKER row per failure, else one PASS row per rule.
async function reportS22(page, ctx) {
  const failures = await checkS22(page);
  for (const id of S22_RULE_IDS) {
    const mine = failures.filter((f) => f.id === id);
    if (mine.length === 0) ctx.rep.add("ok", id, "pass", "look-22");
    for (const f of mine) ctx.rep.add(f.level, id, f.message, "look-22");
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Waits until no finite CSS animation or transition is running, so the rules read the settled layout.
async function settle(page, maxMs = 5000) {
  await page.waitForFunction(
    () => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity),
    null,
    { timeout: maxMs },
  ).catch(() => {});
  await sleep(200);
}

/** A stage name as a file name: anything but letters, digits, spaces and dashes becomes "_". */
export function shotName(stage) {
  return String(stage).replace(/[^a-z0-9 -]+/gi, "_");
}

// One screen: its own stage, a screenshot, then every rule. Exported for the walk tests.
export async function measure(page, ctx, stage) {
  ctx.rep.stage(stage);
  await settle(page);
  const dir = join(ctx.shotsDir, ctx.size);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${shotName(stage)}.png`);
  await guard(ctx, "shot", async () => {
    await page.screenshot({ path: file });
    ctx.rep.add("ok", "shot", file);
  });
  await guard(ctx, "S22", () => reportS22(page, ctx));
  await guard(ctx, "NT1", () => checkNeutrality(page, ctx));
}

/**
 * The stage name for each screen a walk reaches: the walk's key, then the screen. A screen
 * the walk sees again (Seal while the wax changes, Remember once per question) gets a count.
 */
export function screenStages(key) {
  const seen = new Map();
  return (screen) => {
    const n = (seen.get(screen) ?? 0) + 1;
    seen.set(screen, n);
    return `${key}/${n === 1 ? screen : `${screen} ${n}`}`;
  };
}

export async function guard(ctx, label, fn) {
  try {
    await fn();
  } catch (error) {
    if (error instanceof NotOnBuild) ctx.rep.add("note", label, `not on this build: ${error.message}`);
    else ctx.rep.add("note", label, `could not run: ${String(error.message ?? error).split("\n")[0]}`);
  }
}

// A walk that cannot start (no QA letters). guard() prints it as a note.
class NotOnBuild extends Error {}

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];

// Waits for the page's [data-screen] root. Returns its value, or null when none shows.
async function firstScreen(page) {
  await page.locator("[data-screen]").first().waitFor({ state: "attached", timeout: FIRST_SCREEN_MS }).catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  return (await readScreen(page)).screen;
}

// Walks screens from the current page, measuring each one on arrival. Returns the walk's end,
// or null after a BLOCKER that names where it stopped.
async function walkAndMeasure(page, ctx, key, walk, options) {
  const stageOf = screenStages(key);
  try {
    return await walkScreens(page, walk, { ...options, onScreen: (screen) => measure(page, ctx, stageOf(screen)) });
  } catch (error) {
    const screen = (await readScreen(page)).screen;
    ctx.rep.add("blocker", "walk", `the ${key} walk stopped on data-screen ${screen ?? "none"}: ${firstLine(error)}`);
    return null;
  }
}

// The pages a reader opens directly (layout-scope.mjs PAGES), each with its data-screen.
export async function pageSection(context, ctx, group) {
  for (const { stage, path, screens } of PAGES.filter((p) => p.group === group)) {
    const page = await context.newPage();
    try {
      await page.goto(`${ctx.base}${path}`, { waitUntil: "load" });
      const screen = await firstScreen(page);
      await measure(page, ctx, stage);
      if (!screens.includes(screen)) {
        ctx.rep.add("blocker", "walk", `${path} has data-screen ${screen ?? "none"} on its root, want ${screens.join(" or ")}`);
      }
    } finally {
      await page.close();
    }
  }
}

// One seal path: /seal to Sealed, every screen measured. A walk that does not reach Sealed is a BLOCKER.
export async function sealWalk(browser, ctx, path) {
  ctx.rep.log(`seal walk ${path.label} at ${ctx.size}`);
  const context = await browser.newContext({ viewport: { width: ctx.w, height: ctx.h }, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: path.passkey, automaticPresenceSimulation: true },
    });
    await asOwnSealClient(page);
    await page.goto(`${ctx.base}${SEAL_PATH}`, { waitUntil: "load" });
    if (!(await firstScreen(page))) {
      ctx.rep.stage(`${path.key}/start`);
      ctx.rep.add("blocker", "walk", `${SEAL_PATH} shows no [data-screen] root, so the seal walk ${path.label} cannot start`);
      return;
    }
    const r = await walkAndMeasure(page, ctx, path.key, sealWalkChoices(path), {});
    if (!r) return;
    if (r.ended !== "sealed") {
      ctx.rep.add("blocker", "walk", `the seal walk ${path.label} ended on data-screen ${r.ended}, want sealed`);
      return;
    }
    ctx.rep.add("ok", "walk", `sealed ${path.label}: ${r.trail.join(" > ")}`);
    // The Sealed screen's steps opened the backup key card in place: the page is read again.
    if (path.card === "offer") await measure(page, ctx, `${path.key}/sealed with the card`);
  } finally {
    await context.close();
  }
}

// Seals a fresh set of QA letters (tools/qa/qa-letters.mjs) into the database DATABASE_URL
// names and returns the one for `fixture`, with its backup key. The helper refuses a database
// whose name has no "test" or "qa". Without --seed-letters it throws NotOnBuild.
// With --seed-letters, any other failure is also kept in `failures`. main() then ends the run
// as INCOMPLETE with exit 3, so a gate that could not measure the opening walks never passes.
export const qaSeed = { on: false, failures: new Set() };
const sealQaLetters = async (options) => (await import("./qa-letters.mjs")).writeQaLetters(options);
export async function qaLetter(ctx, fixture, write = sealQaLetters) {
  if (!qaSeed.on) throw new NotOnBuild(QA_LETTERS_NOTE);
  try {
    const got = await write({ databaseUrl: process.env.DATABASE_URL });
    const letter = got.letters.find((l) => l.fixture === fixture);
    if (!letter) throw new Error(`the QA helper sealed no "${fixture}" letter`);
    return { ...letter, backupKey: got.backupKey };
  } catch (error) {
    qaSeed.failures.add(`the QA letters could not be sealed: ${firstLine(error?.message || error?.code || error)}`);
    throw error;
  }
}

// Opens a QA letter's link. Returns the page, or null after a BLOCKER for a page that does not load.
async function openLetter(context, ctx, letter, key) {
  const page = await context.newPage();
  const res = await page.goto(`${ctx.base}${letter.link}`, { waitUntil: "load" });
  if (!res || res.status() !== 200) {
    ctx.rep.stage(`${key}/start`);
    ctx.rep.add("blocker", "walk", `${OPENING_ROUTE} answered HTTP ${res?.status() ?? "none"}`);
    await page.close();
    return null;
  }
  await firstScreen(page);
  return page;
}

// The still-sealed letter: Still sealed and nothing else, no unlock step.
export async function stillSealed(context, ctx) {
  const letter = await qaLetter(ctx, "still-sealed");
  const page = await openLetter(context, ctx, letter, "still-sealed");
  if (!page) return;
  try {
    const r = await walkAndMeasure(page, ctx, "still-sealed", {}, { until: ["unlock", "remember", "reveal"] });
    if (r && r.ended !== "waiting") ctx.rep.add("blocker", "walk", `a still-sealed letter shows data-screen ${r.ended}, want waiting`);
    else if (r) ctx.rep.add("ok", "walk", "the still-sealed letter shows Still sealed and no unlock step");
  } finally {
    await page.close();
  }
}

// One opening walk: Unlock with the backup key, Remember once per question, then Reveal.
export async function openingWalk(context, ctx, p) {
  const letter = await qaLetter(ctx, p.fixture);
  const page = await openLetter(context, ctx, letter, p.key);
  if (!page) return;
  try {
    const r = await walkAndMeasure(page, ctx, p.key, { backupKey: letter.backupKey, remember: p.answers() }, {});
    if (r && r.ended !== "reveal") ctx.rep.add("blocker", "walk", `the ${p.key} walk ended on data-screen ${r.ended}, want reveal`);
    else if (r) ctx.rep.add("ok", "walk", `${p.key}: ${r.trail.join(" > ")}`);
  } finally {
    await page.close();
  }
}

// One section: one stage group at one size.
async function runGroup(browser, opts, group, size, rep) {
  const [w, h] = size.split("x").map(Number);
  const ctx = { size, w, h, base: opts.url, shotsDir: opts.shots, rep, stage: null };
  rep.setContext(ctx);
  rep.log(`\n==== ${group} ${size} ====`);
  if (group === "seal") {
    for (const path of SEAL_PATHS) await guard(ctx, "walk", () => sealWalk(browser, ctx, path));
    return;
  }
  const context = await browser.newContext({ viewport: { width: w, height: h } });
  try {
    if (group === "opening") {
      await guard(ctx, "walk", () => stillSealed(context, ctx));
      for (const p of OPENING_WALKS) await guard(ctx, "walk", () => openingWalk(context, ctx, p));
    } else {
      await pageSection(context, ctx, group);
    }
  } finally {
    await context.close();
  }
}

export function parseArgs(argv) {
  const opts = { url: null, sizes: DEFAULT_SIZES, shots: "layout-check-shots", chromium: null, stages: null, onlySizes: null, quiet: false, jobs: DEFAULT_JOBS, baseline: null, saveBlockers: null, seedLetters: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const take = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      return value;
    };
    if (arg === "--url") opts.url = take();
    else if (arg === "--sizes") opts.sizes = parseSizeList(take());
    else if (arg === "--all-sizes") opts.sizes = ALL_SIZES;
    else if (arg === "--shots") opts.shots = take();
    else if (arg === "--chromium") opts.chromium = take();
    else if (arg === "--stages") opts.stages = parseStages(take());
    else if (arg === "--only-sizes") opts.onlySizes = parseSizeList(take(), "--only-sizes");
    else if (arg === "--quiet") opts.quiet = true;
    else if (arg === "--baseline") opts.baseline = take();
    else if (arg === "--save-blockers") opts.saveBlockers = take();
    else if (arg === "--seed-letters") opts.seedLetters = true;
    else if (arg === "--jobs") {
      const raw = take();
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 16) throw new Error(`--jobs must be a whole number from 1 to 16, not "${raw}"`);
      opts.jobs = n;
    } else if (arg === "--help" || arg === "-h") opts.help = true;
    else throw new Error(`unknown option ${arg}`);
  }
  if (!opts.help) {
    if (!opts.url) throw new Error("--url is required, for example --url http://localhost:3000");
    try {
      opts.url = new URL(opts.url).origin;
    } catch {
      throw new Error(`--url is not a URL: ${opts.url}`);
    }
    if (opts.onlySizes) opts.sizes = opts.sizes.filter((s) => opts.onlySizes.includes(s));
  }
  return opts;
}

const LEVEL_LABEL = { blocker: "BLOCKER", polish: "polish", note: "note", ok: "PASS" };

// One report per section. `emit` receives every output line as { kind, text }:
// kind is "log", "stage" or the row level; `couldNotRun` marks a note about a
// check that threw. The run prints the lines of each section in section order.
export function makeReport(emit = (line) => console.log(line.text)) {
  const items = [];
  const rows = [];
  const counts = { blocker: 0, polish: 0, note: 0 };
  let ctx = null;
  return {
    items,
    rows,
    counts,
    setContext(next) {
      ctx = next;
    },
    log(text) {
      emit({ kind: "log", text });
    },
    stage(stage) {
      if (!ctx) return;
      ctx.stage = stage;
      emit({ kind: "stage", text: `\n[${ctx.size}] ${stage}` });
    },
    // One line per result: <level> <id> <name> <WxH> <stage> <detail>.
    add(level, check, detail, name = "-") {
      if (level in counts) counts[level] += 1;
      const stage = ctx?.stage ?? null;
      const row = { level, size: ctx?.size, stage, check, name, detail };
      if (level === "blocker") items.push(row);
      if (level === "blocker" || level === "polish") rows.push(row);
      emit({
        kind: level,
        couldNotRun: level === "note" && /could not run/.test(String(detail)),
        text: `  ${LEVEL_LABEL[level].padEnd(7)} ${check.padEnd(6)} ${name.padEnd(8)} ${ctx?.size ?? "-"} ${stage ?? "-"} ${detail}`,
      });
    },
  };
}

// --quiet keeps BLOCKER lines and the notes about a check that could not run.
export function quietKeeps(line) {
  return line.kind === "blocker" || line.couldNotRun === true;
}

// The sections of a run, in the order the output prints them: each size, then each stage
// group. --stages drops the other groups; --only-sizes is already applied to opts.sizes.
// Pure, so tests can check what a scoped run covers.
export function planSections(opts) {
  const scope = { stages: opts.stages ?? null, onlySizes: opts.onlySizes ?? null };
  const all = [];
  for (const size of opts.sizes) {
    for (const group of ALL_STAGE_GROUPS) all.push({ name: `${group} ${size}`, label: group, size, group });
  }
  return all.filter((s) => sectionRuns({ group: s.group, size: s.size }, scope));
}

// The S22 rules for the page as it is now, for tools/qa/journey-check.mjs. Each result is
// { id, name, status: "pass"|"fail", detail }, and detail ends in threshold=<...>.
async function s22Results(page, ids) {
  const failures = await checkS22(page, ids);
  return ids.map((id) => {
    const mine = failures.filter((f) => f.id === id).map((f) => f.message);
    return { id, name: "look-22", status: mine.length ? "fail" : "pass", detail: `${mine.length ? mine.slice(0, 3).join("; ") : "pass"} threshold=design.md ${id}` };
  });
}

/** S22-N1 to S22-N7 on the page as it is now. The journey check also passes the size and route. */
export async function runPhoneChecks(page) {
  return s22Results(page, S22_RULE_IDS.filter((id) => id !== "S22-N8"));
}

/** S22-N8 (Geist on every text element, and loaded) on the page as it is now. */
export async function runFontCheck(page) {
  return (await s22Results(page, ["S22-N8"]))[0];
}

function printUsage() {
  console.log(`Usage: npm run layout-check -- --url <origin> [--sizes WxH,WxH] [--all-sizes] [--only-sizes WxH,WxH] [--stages ${ALL_STAGE_GROUPS.join(",")}] [--baseline <file>|main] [--save-blockers <file>] [--seed-letters] [--quiet] [--jobs N] [--shots <dir>] [--chromium <path>]`);
}

async function loadBaseline(opts, out) {
  if (!opts.baseline) return { rows: null, note: null };
  try {
    let file;
    let label;
    if (opts.baseline === "main") {
      const { resolveBaseline } = await import("./layout-baseline.mjs");
      const got = await resolveBaseline({ log: (text) => out(`baseline: ${text}`) });
      file = got.file;
      label = `main ${got.commit.slice(0, 12)}${got.cached ? " (cached)" : " (built for this run)"}`;
    } else {
      file = resolve(opts.baseline);
      label = opts.baseline;
    }
    const data = readBlockersFile(JSON.parse(readFileSync(file, "utf8")));
    const run = { sizes: opts.sizes, onlySizes: opts.onlySizes, stages: opts.stages };
    const gaps = baselineGaps(data.run, run);
    const gapNote = gaps.length ? `; it did not cover ${gaps.join(", ")}, so blockers there count as new` : "";
    const partial = data.complete ? "" : "; the baseline run did not finish";
    return { rows: data.blockers, note: `${label}${gapNote}${partial}` };
  } catch (error) {
    const note = `${opts.baseline === "main" ? "main" : opts.baseline} could not be used (${firstLine(error)}); every BLOCKER counts as new`;
    return { rows: [], note };
  }
}

async function main() {
  const started = Date.now();
  // Loaded here, not at the top, so a missing package gets a plain message and exit 2 instead of a stack trace.
  let chromium;
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    console.error("layout-check: playwright-core is not installed in this checkout. Run `npm ci` once, then run the check again.");
    return 2;
  }
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`layout-check: ${error.message}`);
    printUsage();
    return 2;
  }
  if (opts.help) {
    printUsage();
    return 0;
  }
  qaSeed.on = opts.seedLetters;

  try {
    const res = await fetch(opts.url, { redirect: "manual" });
    await res.body?.cancel();
  } catch (error) {
    console.error(`layout-check: the app does not answer at ${opts.url} (${error.cause?.code ?? error.message}). Start it first.`);
    return 2;
  }

  let setupWarning = null;
  if (sectionRuns({ group: "seal" }, { stages: opts.stages })) {
    try {
      const res = await fetch(`${opts.url}${SEAL_PATH}`);
      setupWarning = sealSetupWarning(await res.text(), opts.url);
    } catch {
      // The walk reports a page that does not load.
    }
  }
  if (sectionRuns({ group: "opening" }, { stages: opts.stages }) && !opts.seedLetters) {
    const note = `the opening walks are not measured: ${QA_LETTERS_NOTE}.`;
    setupWarning = setupWarning ? `${setupWarning} Also, ${note}` : note;
  }

  const executablePath = opts.chromium ?? process.env.CHROMIUM_PATH ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);
  if (executablePath && !existsSync(executablePath)) {
    console.error(`layout-check: no Chromium at ${executablePath}. Pass --chromium <path>.`);
    return 2;
  }

  opts.shots = resolve(opts.shots);
  mkdirSync(opts.shots, { recursive: true });
  const logFile = join(opts.shots, "layout-check.log");
  writeFileSync(logFile, "");
  // A closed terminal must not stop the run: the log file still gets every line.
  process.stdout.on("error", () => {});
  const out = (text, toStdout = true) => {
    try {
      appendFileSync(logFile, `${text}\n`);
    } catch {
      // The log is a copy; stdout still has the line.
    }
    if (toStdout) console.log(text);
  };
  const print = (line) => out(line.text, !opts.quiet || quietKeeps(line));

  const baseline = await loadBaseline(opts, out);

  // Playwright's own SIGHUP and SIGTERM handlers close the browser and leave the script
  // running, so every later row failed and the run died before its summary. The run handles them here.
  const launch = () => chromium.launch({ executablePath, headless: true, handleSIGHUP: false, handleSIGINT: false, handleSIGTERM: false });
  const holder = { browser: null, relaunching: null };
  try {
    holder.browser = await launch();
  } catch (error) {
    console.error(`layout-check: could not start Chromium: ${firstLine(error)}`);
    return 2;
  }
  const freshBrowser = async (old) => {
    if (holder.browser !== old && holder.browser.isConnected()) return holder.browser;
    if (!holder.relaunching) {
      holder.relaunching = launch().then(
        (b) => {
          holder.browser = b;
          holder.relaunching = null;
          return b;
        },
        (error) => {
          holder.relaunching = null;
          throw error;
        },
      );
    }
    return holder.relaunching;
  };
  let stopped = null;
  process.on("SIGHUP", () => out(`layout-check: SIGHUP ignored (the terminal closed); the run goes on. Full output: ${logFile}`, false));
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
      if (stopped) process.exit(3);
      stopped = signal;
      out(`layout-check: ${signal}: stopping; the summary covers what ran`);
      holder.browser?.close().catch(() => {});
    });
  }

  out(`Efterhand layout check: ${opts.url}`);
  out(`Sizes: ${opts.sizes.length ? opts.sizes.join(", ") : "none"}. Screenshots: ${opts.shots}`);
  if (opts.onlySizes) out(`Only sizes: ${opts.onlySizes.join(", ")}`);
  out(`Stages: ${opts.stages ? opts.stages.join(", ") : `all (${ALL_STAGE_GROUPS.join(", ")})`}. Jobs: ${opts.jobs}. Full output: ${logFile}`);
  if (setupWarning) out(`Setup: ${setupWarning}`);

  const sections = planSections(opts);
  const results = new Array(sections.length).fill(null);

  async function runSection(section) {
    let retried = false;
    for (;;) {
      const lines = [];
      const rep = makeReport((line) => lines.push(line));
      if (retried) lines.push({ kind: "log", couldNotRun: true, text: `  note    ${section.label.padEnd(6)} -        ${section.size} - the browser closed during "${section.name}"; started again and ran the section again` });
      const browser = holder.browser;
      const t0 = Date.now();
      let error = null;
      try {
        await runGroup(browser, opts, section.group, section.size, rep);
      } catch (e) {
        error = e;
      }
      const lost = !browser.isConnected();
      if (lost && !stopped && !retried) {
        retried = true;
        try {
          await freshBrowser(browser);
          continue;
        } catch (e) {
          error = e;
        }
      }
      if (error) rep.add("note", section.label, `could not run: ${firstLine(error)}`);
      const incomplete = lost ? `${section.name} (${stopped ? `stopped by ${stopped}` : "the browser closed again"})` : null;
      return { rep, lines, ms: Date.now() - t0, incomplete };
    }
  }

  let next = 0;
  let printed = 0;
  const flush = () => {
    while (printed < sections.length && results[printed]) {
      for (const line of results[printed].lines) print(line);
      printed += 1;
    }
  };
  const worker = async () => {
    while (!stopped && next < sections.length) {
      const i = next++;
      results[i] = await runSection(sections[i]);
      flush();
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(opts.jobs, sections.length) }, worker));
  } finally {
    await holder.browser?.close().catch(() => {});
  }
  for (let i = printed; i < sections.length; i++) {
    if (results[i]) for (const line of results[i].lines) print(line);
  }

  const counts = { blocker: 0, polish: 0, note: 0 };
  const items = [];
  const rows = [];
  const incomplete = [];
  for (let i = 0; i < sections.length; i++) {
    const r = results[i];
    if (!r) {
      incomplete.push(`${sections[i].name} (not started: stopped by ${stopped ?? "an error"})`);
      continue;
    }
    for (const k of Object.keys(counts)) counts[k] += r.rep.counts[k];
    items.push(...r.rep.items);
    rows.push(...r.rep.rows);
    if (r.incomplete) incomplete.push(r.incomplete);
  }
  incomplete.push(...qaSeed.failures);

  out("\nSections (seconds):", false);
  for (let i = 0; i < sections.length; i++) out(`  ${sections[i].name}: ${results[i] ? (results[i].ms / 1000).toFixed(1) : "not run"}`, false);

  if (opts.saveBlockers) {
    const file = resolve(opts.saveBlockers);
    mkdirSync(dirname(file), { recursive: true });
    const run = { url: opts.url, sizes: opts.sizes, onlySizes: opts.onlySizes, stages: opts.stages };
    writeFileSync(file, `${JSON.stringify(blockersFile({ rows, counts, run, complete: incomplete.length === 0 }), null, 2)}\n`);
  }

  const marked = baseline.rows ? matchBaseline(items, baseline.rows) : null;
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  out("\n==== Summary ====");
  if (items.length) {
    out("Blockers:");
    const list = marked ? marked.blockers : items;
    for (const item of list) {
      const tag = marked ? (item.onMain ? "(already on main) " : "(new) ") : "";
      out(`  [${item.size}] ${item.stage ?? "-"}  ${item.check}  ${tag}${item.detail}`);
    }
  }
  for (const line of summaryLines({ counts, marked, incomplete, baselineNote: baseline.note })) out(line);
  if (setupWarning) out(`Setup: ${setupWarning}`);
  out(`Time: ${seconds} s`);
  const result = resultOf({ counts, marked, incomplete });
  out(result.line);
  return result.code;
}

// Runs only as a command, so tools/qa/journey-check.mjs and the tests can import it.
const invokedAsScript = (() => {
  try {
    return !!process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (invokedAsScript) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(`layout-check: ${error.stack ?? error}`);
      process.exitCode = 2;
    },
  );
}
