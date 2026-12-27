#!/usr/bin/env node
// The whole-product walk (GitHub issue #144). Owner and platform-dev tool.
//
// It builds the app (next build), starts it (next start) against a throwaway Postgres
// database, and walks the product in headless Chromium the way a person would. A Chrome
// DevTools virtual authenticator answers every passkey prompt. Simulated_Mode and the demo
// routes are never used.
//
// Walks:
//   passkey      Home, then /seal: write, make a passkey, seal. Find it under Your letters.
//                On the way, open Numbers from Questions and come back. Seal a second letter
//                with the same passkey, in blue wax, and see both on the shelf.
//   formats      The QA seeds (tools/qa/qa-letters.mjs) in formats 1, 2 and 3: a still-sealed
//                letter shows only its seal; the others unlock with a passkey or with the
//                backup key, then Remember, Reveal and Save a copy, whose file must hold the
//                letter. The QR_SEED letter opens from the link a backup key card's QR code
//                holds (/l/<id>#k=<key>), which fills in the key.
//   backup-only  /seal with the backup key only, the backup key card, its print view, then
//                the card's printed link. That link stops at Still sealed: a new letter opens
//                months later. The formats walk is the one that opens a letter from a QR link.
//   pages        How it is sealed, a letter link that matches no letter, and Open a letter,
//                where a pasted link must lead to its letter. Then a seal whose passkey prompt
//                is refused, which must end on Nothing was sealed.
//
// Every walk runs at 1440x900, 390x844 and 320x640, once more with reduced motion, and once
// keyboard-only (Tab, Enter, Space and an arrow key for the wax; letters are typed into fields).
// Each screen gets a screenshot in <out>/<run>/<walk>/, and <out>/report.md puts each one
// next to its mockup and lists every failure.
//
// Usage (from the worktree root):
//   node tools/qa/product-walk.mjs [--out product-walk-shots] [--skip-build] [--walks a,b]
//                                  [--chromium <path>]
//
// Database: DATABASE_URL, when set, must name a throwaway test or qa database
// (assertQaDatabaseUrl). Without it the script starts postgres:17-alpine with Docker or Podman
// and removes it at the end. With neither, it stops with exit 2 and says what is missing.
// The connection string is never printed. Nor is a seed's backup key: messages go through
// withoutKeys, and a filled key field is covered in every screenshot.
//
// Exit codes: 0 every walk finished. 1 at least one failure. 2 the walk could not start.

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import {
  SCREEN_ACTION_MS,
  SCREEN_CHANGE_MS,
  SCREEN_POLL_MS,
  readScreen,
  runScreenSteps,
  screenSteps,
  waitForScreenChange,
  walkScreens,
} from "./layout-screens-22.mjs";
import { assertQaDatabaseUrl, qaFixtures, qaFormatFixtures, writeQaLetters } from "./qa-letters.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

// --- The plan (pure) ---------------------------------------------------------------

export const VIEWPORTS = ["1440x900", "390x844", "320x640"];
/** The size the reduced-motion and keyboard runs use. */
export const MODE_VIEWPORT = "1440x900";

export const WALKS = [
  { key: "passkey", label: "seal with a passkey, twice, and find both under Your letters" },
  { key: "formats", label: "open the seeded letters in formats 1, 2 and 3" },
  { key: "backup-only", label: "seal with the backup key only and follow the card's link to Still sealed" },
  { key: "pages", label: "How it is sealed, no letter here, Open a letter, and a seal whose prompt is refused" },
];

/**
 * Every run: each walk at each viewport, then once with reduced motion and once by keyboard.
 * @param {{ walks?: typeof WALKS, viewports?: string[] }} [options]
 */
export function walkPlan({ walks = WALKS, viewports = VIEWPORTS } = {}) {
  const runs = [];
  for (const walk of walks) {
    const modes = [
      ...viewports.map((viewport) => ({ viewport, reducedMotion: false, input: "mouse", mode: "default" })),
      { viewport: MODE_VIEWPORT, reducedMotion: true, input: "mouse", mode: "reduced-motion" },
      { viewport: MODE_VIEWPORT, reducedMotion: false, input: "keyboard", mode: "keyboard" },
    ];
    for (const m of modes) {
      const [width, height] = m.viewport.split("x").map(Number);
      runs.push({ id: `${walk.key}-${m.viewport}-${m.mode}`, walk: walk.key, width, height, ...m });
    }
  }
  return runs;
}

// --- Screens and mockups (pure) ------------------------------------------------------

const M22 = ".kiro/specs/22-one-of-a-kind/mockups";
const M23 = ".kiro/specs/23-in-hindsight/mockups";

/**
 * The mockup for each screen the walks reach, relative to the worktree root. `phone` is used
 * below PHONE_WIDTH, `figures` on a Reveal of a letter with figures. null means no mockup.
 * Every NEW_SCREENS screen has a row, plus the pages the walks reach that have no data-screen
 * driver, and the states with a mockup of their own: seal-blue (another wax), seal-stored
 * (just sealed) and cancelled (Nothing was sealed after a refused prompt; its data-screen is
 * "failed"). A mockup no row uses is in MOCKUP_EXCLUSIONS.
 */
export const SCREEN_MOCKUPS = {
  home: { desktop: `${M23}/home.png`, phone: `${M23}/home-phone.png` },
  letter: { desktop: `${M22}/write.png`, phone: `${M22}/write-phone.png` },
  questions: { desktop: `${M22}/questions.png`, phone: `${M22}/questions-phone.png` },
  numbers: { desktop: `${M22}/numbers.png`, phone: `${M22}/numbers-phone.png` },
  seal: { desktop: `${M22}/seal.png` },
  "seal-blue": { desktop: `${M22}/seal-blue.png` },
  "seal-stored": { desktop: `${M22}/seal-pressed.png` },
  confirm: { desktop: `${M22}/confirm.png` },
  failed: { desktop: `${M22}/no-passkey.png` },
  cancelled: { desktop: `${M22}/cancelled.png` },
  // design.md "Backup key only" links the same picture.
  "backup-only": { desktop: `${M22}/no-passkey.png` },
  sealed: { desktop: `${M22}/sealed.png` },
  card: { desktop: `${M22}/cards.png`, phone: `${M22}/cards-phone.png` },
  print: { desktop: `${M22}/cards.png`, phone: `${M22}/cards-phone.png` },
  "letters-locked": { desktop: `${M22}/letters-locked.png` },
  letters: { desktop: `${M22}/letters.png` },
  waiting: { desktop: `${M22}/waiting.png` },
  unlock: { desktop: `${M22}/unlock.png` },
  remember: { desktop: `${M22}/remember.png` },
  reveal: {
    desktop: `${M22}/reveal.png`,
    phone: `${M22}/reveal-phone.png`,
    figures: `${M22}/reveal-numbers.png`,
    figuresPhone: `${M22}/reveal-numbers-phone.png`,
  },
  open: { desktop: `${M22}/open.png` },
  how: { desktop: `${M22}/how.png`, phone: `${M22}/how-phone.png` },
  "not-found": { desktop: `${M22}/not-found.png` },
};

/** Every mockup no screen is compared with, and why. */
export const MOCKUP_EXCLUSIONS = {
  [`${M22}/home.png`]: "spec 23 replaced this Home; the walk uses spec 23's home.png",
  [`${M22}/home-phone.png`]: "spec 23 replaced this Home; the walk uses spec 23's home-phone.png",
};

export const PHONE_WIDTH = 600;

/**
 * The mockup path for one screen at one width, or null. A shot name like "remember 2" or
 * "reveal saved" uses the screen before the space.
 * @param {string} screen
 * @param {{ width?: number, figures?: boolean }} [options]
 */
export function mockupFor(screen, { width = 1440, figures = false } = {}) {
  const row = SCREEN_MOCKUPS[String(screen).split(" ")[0]];
  if (!row) return null;
  const phone = width < PHONE_WIDTH;
  if (figures && row.figures) return phone && row.figuresPhone ? row.figuresPhone : row.figures;
  return phone && row.phone ? row.phone : row.desktop;
}

/** A name as a file name: anything but letters, digits and dashes becomes "-". */
export function fileName(text) {
  return String(text).replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "");
}

/** Where one screenshot goes: <out>/<run>/<walk part>/<nn>-<screen>.png. */
export function shotPath(outDir, runId, part, index, screen) {
  return join(outDir, fileName(runId), fileName(part), `${String(index).padStart(2, "0")}-${fileName(screen)}.png`);
}

const cell = (text) => String(text).replace(/\|/g, "\\|").replace(/\n/g, " ");
/** A path for the report: relative to the report's folder, with forward slashes. */
const linkFrom = (reportDir, file) => relative(reportDir, file).split(sep).join("/");
const img = (src, alt) => `<img src="${src}" alt="${cell(alt)}" width="240">`;

/**
 * The Markdown report: one table row per screen with its screenshot next to its mockup,
 * then the failures. `rows` items: { run, part, screen, shot, mockup } (shot absolute,
 * mockup relative to `root` or null). `failures` items: { run, part, screen, message }.
 * @param {{ rows: object[], failures: object[], reportDir: string, root?: string,
 *   notes?: string[], runs?: number }} input
 */
export function buildReport({ rows, failures, reportDir, root = ROOT, notes = [], runs }) {
  const out = ["# Efterhand product walk", ""];
  out.push(`Runs: ${runs ?? new Set(rows.map((r) => r.run)).size}. Screens: ${rows.length}. Failures: ${failures.length}.`, "");
  for (const n of notes) out.push(`- ${n}`);
  if (notes.length) out.push("");
  out.push("## Screens", "");
  out.push("| Run | Walk | Screen | Screenshot | Mockup |");
  out.push("|---|---|---|---|---|");
  for (const r of rows) {
    const shot = r.shot ? img(linkFrom(reportDir, r.shot), `${r.screen} at ${r.run}`) : "no screenshot";
    const mock = r.mockup ? img(linkFrom(reportDir, join(root, r.mockup)), `mockup ${r.mockup}`) : "no mockup";
    out.push(`| ${cell(r.run)} | ${cell(r.part)} | ${cell(r.screen)} | ${shot} | ${mock} |`);
  }
  out.push("", "## Failures", "");
  if (failures.length === 0) out.push("None.");
  for (const f of failures) out.push(`- **${cell(f.run)}** ${cell(f.part)}, on ${cell(f.screen ?? "no screen")}: ${cell(f.message)}`);
  out.push("");
  return out.join("\n");
}

function seedFixture(fixture) {
  const f = [...qaFixtures(0), ...qaFormatFixtures(0)].find((x) => x.fixture === fixture);
  if (!f) throw new Error(`no QA seed named ${fixture}`);
  return f;
}

/** The letter text one seed holds. */
export function seedLetterText(fixture) {
  return seedFixture(fixture).payload.letter_text;
}

/** Throws unless the text of a saved copy holds the seed's whole letter. */
export function checkSavedCopy(text, fixture) {
  if (!text.includes(seedLetterText(fixture))) throw new Error(`the file from Save a copy does not hold the letter text of ${fixture}`);
}

/** What a reader types on Remember for one seed: "12" for a number question. */
export function rememberAnswers(fixture) {
  const f = seedFixture(fixture);
  const answers = f.payload.recall_questions.map((q) => (q.answer_type === "number" ? "12" : "Remembered for the product walk"));
  return { answers, figures: f.payload.figures.length > 0 };
}

export function parseArgs(argv) {
  const opts = { out: "product-walk-shots", skipBuild: false, walks: WALKS.map((w) => w.key), chromium: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${arg} needs a value`);
      return v;
    };
    if (arg === "--out") opts.out = value();
    else if (arg === "--skip-build") opts.skipBuild = true;
    else if (arg === "--chromium") opts.chromium = value();
    else if (arg === "--walks") {
      opts.walks = value().split(",").filter(Boolean);
      const unknown = opts.walks.filter((w) => !WALKS.some((x) => x.key === w));
      if (unknown.length) throw new Error(`unknown walk ${unknown.join(", ")}; known: ${WALKS.map((w) => w.key).join(", ")}`);
    } else if (arg === "--help" || arg === "-h") opts.help = true;
    else throw new Error(`unknown option ${arg}`);
  }
  return opts;
}

/** The arguments that start the throwaway Postgres container. The password is random. */
export function postgresRunArgs({ name, port, password }) {
  return ["run", "-d", "--rm", "--name", name, "-e", `POSTGRES_PASSWORD=${password}`, "-e", "POSTGRES_DB=efterhand_qa", "-p", `127.0.0.1:${port}:5432`, "postgres:17-alpine"];
}

/**
 * The app's environment: localhost passkeys on the walk's port. No demo flag is set.
 * scripts/migrate.mjs prefers MIGRATE_DATABASE_URL over DATABASE_URL, so an inherited
 * owner URL would migrate the owner's database. It is set to the walk's guarded
 * DATABASE_URL, or removed when there is none.
 */
export function appEnv(port, env) {
  const out = { ...env, PORT: String(port), HOSTNAME: "127.0.0.1", RP_ID: "localhost", APP_ORIGIN: `http://localhost:${port}`, NEXT_TELEMETRY_DISABLED: "1" };
  if (env.DATABASE_URL) out.MIGRATE_DATABASE_URL = env.DATABASE_URL;
  else delete out.MIGRATE_DATABASE_URL;
  return out;
}

/**
 * The walk for opening one seeded QA letter. A format 1 letter has no sealed answers,
 * so its Reveal shows "You remembered" and no "You wrote" (screenSteps("reveal")).
 * With `fromLink` the page fills in the key itself, so the walk types none.
 */
export function openingWalk(letter, answers, { fromLink = false } = {}) {
  return { backupKey: letter.backupKey ?? "", unlockWith: fromLink ? "link" : letter.unlock, remember: answers, sealedAnswers: letter.format !== 1 };
}

/**
 * The seed that opens from its QR link. Every format still has another past-dated backup key
 * seed (figures in format 2), so typing the key is walked in each format too.
 */
export const QR_SEED = "questions";

const bareKey = (key) => key.replace(/-/g, "");

/** The link a backup key card's QR code holds, as backupKeyFragmentUrl in BackupKeyCard.tsx. */
export function qrLink(base, letter) {
  return `${base}${letter.link}#k=${bareKey(letter.backupKey)}`;
}

/** Throws, without naming the key, unless the field holds the link's key and the link lost it. */
export function checkLinkKey({ field, hash, key }) {
  if (field === "") throw new Error("the QR link left the backup key field empty");
  if (bareKey(field) !== bareKey(key)) throw new Error("the backup key field does not hold the QR link's key");
  if (hash !== "") throw new Error("the backup key is still in the address bar");
}

/** A message with every backup key taken out: a #k= link, or a key with or without hyphens. */
export function withoutKeys(text) {
  return String(text)
    .replace(/#k=[^\s"'`<>)]*/g, "#k=[key]")
    .replace(/\b(?:[0-9A-HJKMNP-TV-Z]{4}-?){6}[0-9A-HJKMNP-TV-Z]{3}\b/g, "[key]");
}

/** What the Now column says while GET /api/figures runs: REVEAL_COPY.nowLoading. */
export const FIGURES_LOADING_TEXT = "Loading this figure.";
/** Past the page's own 30 s limit (FIGURES_TIMEOUT_MS), after which it says the request failed. */
export const FIGURES_WAIT_MS = 35000;

/** What Numbers says while the official figures load: WRITE_COPY.figuresLoading. */
export const NUMBERS_LOADING_TEXT = "Loading the official figures.";
/** The heading for a link that matches no letter: OPEN_COPY.notFoundHeading. */
export const NOT_FOUND_HEADING = "No letter here";
/** The first wax after red, the one the walk starts with: WRITE_COPY.waxNames.blue. */
export const BLUE_WAX_LABEL = "Blue wax";

/** The heading of the status line between two opening screens: OPEN_COPY.oneMoment. */
export const ONE_MOMENT_HEADING = "One moment";

/** Where wax without its pattern is right: before the letter is stored. */
const PLAIN_WAX_SCREENS = ["seal", "confirm"];

/**
 * Waits until every sealed wax shows its pattern. Until the browser has drawn it, the page
 * shows a plain pressed wax (Wax.tsx), and data-wax changes when the drawing takes over. If the
 * drawing fails the plain picture stays, so this gives up quietly and the screenshot shows it.
 */
export async function waitForWax(page, screen, timeout = SCREEN_ACTION_MS) {
  if (PLAIN_WAX_SCREENS.includes(String(screen).split(" ")[0])) return;
  await page.waitForFunction(() => !document.querySelector('[data-wax="pressed"]'), null, { timeout }).catch(() => {});
}

/**
 * readScreen for a screen that is ready to use. A "One moment" status line counts as no screen
 * yet: it carries the data-screen of the screen it waits for and none of its controls. A wax
 * still being drawn is waited for, so its change is not taken for a new screen.
 */
export async function readShownScreen(page) {
  let r = await readScreen(page);
  if (r.screen && !PLAIN_WAX_SCREENS.includes(r.screen) && r.sign.includes("pressed")) {
    await waitForWax(page, r.screen);
    r = await readScreen(page);
  }
  return r.sign.endsWith(`|${ONE_MOMENT_HEADING}`) ? { screen: null, sign: "none" } : r;
}

/** A well-formed letter ID that no letter has: 16 random bytes, as isLetterId wants. */
export function unknownLetterId() {
  return randomBytes(16).toString("base64url");
}

/** From Questions to Numbers, and back. Both controls are the page's own (WRITE_COPY). */
export const NUMBERS_STEPS = {
  open: [{ op: "click", role: "button", name: "Add a number from today" }],
  done: [{ op: "click", role: "button", name: "Done" }],
};

/** On Open a letter: put the link in the field and press the button (LETTERS_COPY). */
export function openLinkSteps(link) {
  return [
    { op: "fill", role: "textbox", name: "Letter link", text: link },
    { op: "click", role: "button", name: "Open the letter" },
  ];
}

// --- Keyboard steps -------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_TABS = 200;
const visible = (loc) => loc.isVisible().catch(() => false);
const firstLine = (error) => withoutKeys(String(error?.message ?? error).split("\n")[0]);

function target(page, step) {
  if (step.role) return page.getByRole(step.role, { name: step.name, exact: typeof step.name === "string" }).first();
  return page.locator(step.sel).first();
}
const stepLabel = (step) => (step.role ? `${step.role} "${step.name}"` : step.sel);

/** Presses Tab until the target, or something inside it, has the focus. */
async function tabTo(page, loc, what) {
  await loc.waitFor({ state: "attached", timeout: SCREEN_ACTION_MS });
  const handle = await loc.elementHandle({ timeout: SCREEN_ACTION_MS });
  try {
    for (let i = 0; i < MAX_TABS; i += 1) {
      const on = await page.evaluate((el) => !!el && (el === document.activeElement || el.contains(document.activeElement)), handle);
      if (on) return;
      await page.keyboard.press("Tab");
    }
  } finally {
    await handle?.dispose();
  }
  throw new Error(`Tab never reached ${what} after ${MAX_TABS} presses`);
}

async function tickByKeyboard(page, loc, what, want) {
  if ((await loc.isChecked()) === want) return;
  await tabTo(page, loc, what);
  await page.keyboard.press("Space");
}

/** Waits for a target to show; "left" when the screen moved on, "busy" when `unless` shows. */
async function waitForTarget(page, loc, step) {
  const end = Date.now() + SCREEN_ACTION_MS;
  for (;;) {
    if (await visible(loc)) return "ready";
    if (step.screen && (await readScreen(page)).screen !== step.screen) return "left";
    if (step.unless && (await visible(page.locator(step.unless).first()))) return "busy";
    if (Date.now() > end) throw new Error(`${stepLabel(step)} is not visible after ${SCREEN_ACTION_MS / 1000} s`);
    await sleep(SCREEN_POLL_MS);
  }
}

/**
 * Runs screen steps (layout-screens-22.mjs screenSteps) with the keyboard only: Tab moves
 * the focus, Enter presses buttons and links, Space ticks boxes, and text is typed. Steps
 * that only read the page go to runScreenSteps, which clicks nothing for them.
 */
export async function runStepsByKeyboard(page, steps) {
  for (const step of steps) {
    if (step.unless && (await visible(page.locator(step.unless).first()))) continue;
    if (step.when && !(await visible(page.locator(step.when).first()))) continue;
    if (["fail", "expectText", "expectAbsent", "expectAbsentText"].includes(step.op)) {
      await runScreenSteps(page, [step]);
      continue;
    }
    if (step.op === "checkAny") {
      const end = Date.now() + SCREEN_ACTION_MS;
      let ticked = 0;
      while (ticked === 0) {
        for (const sel of step.sels) {
          const loc = page.locator(sel).first();
          if (!(await visible(loc))) continue;
          await tickByKeyboard(page, loc, sel, true);
          ticked += 1;
        }
        if (ticked === 0 && Date.now() > end) throw new Error(`no box to tick: neither ${step.sels.join(" nor ")} shows`);
        if (ticked === 0) await sleep(SCREEN_POLL_MS);
      }
      continue;
    }
    if (step.op === "checkAll") {
      const all = page.locator(step.sel);
      for (let i = 0; i < (await all.count()); i += 1) {
        const box = all.nth(i);
        if (await visible(box)) await tickByKeyboard(page, box, step.sel, true);
      }
      continue;
    }
    const loc = target(page, step);
    if (step.ifPresent && !(await visible(loc))) continue;
    switch (step.op) {
      case "fill": {
        if (step.keep && (await loc.inputValue({ timeout: SCREEN_ACTION_MS })).trim() !== "") break;
        await tabTo(page, loc, stepLabel(step));
        // Select what is there, so the typing replaces it. No key but the letters is pressed.
        await loc.evaluate((el) => el.select?.());
        await page.keyboard.type(step.text);
        break;
      }
      case "click":
        await waitForTarget(page, loc, step);
        await tabTo(page, loc, stepLabel(step));
        await page.keyboard.press("Enter");
        break;
      case "check":
      case "uncheck":
        await tickByKeyboard(page, loc, stepLabel(step), step.op === "check");
        break;
      case "existing": {
        const switched = /new passkey/i.test((await loc.textContent({ timeout: SCREEN_ACTION_MS })) ?? "");
        if (switched !== step.want) {
          await tabTo(page, loc, stepLabel(step));
          await page.keyboard.press("Enter");
        }
        break;
      }
      case "hold": {
        // The wax is a button: Enter presses it, as a click would.
        const ready = await waitForTarget(page, loc, step);
        if (ready === "left") return;
        if (ready === "busy") break;
        await tabTo(page, loc, stepLabel(step));
        await page.keyboard.press("Enter");
        break;
      }
      default:
        throw new Error(`unknown step ${step.op}`);
    }
    if (step.endIfRan) break;
  }
}

// --- The browser walks ------------------------------------------------------------------

const SEAL_PATH = "/seal";
const LETTERS_PATH = "/letters";
const OPEN_PATH = "/open";
const HOW_PATH = "/how-it-is-sealed";

const KEY_FIELD = '[name="backup-key"]';

/** The key fields to cover in a screenshot: those that hold a key. An empty one stays in view. */
export async function filledKeyFields(page) {
  const fields = await page.locator(KEY_FIELD).all();
  const values = await Promise.all(fields.map((f) => f.inputValue({ timeout: SCREEN_ACTION_MS })));
  return fields.filter((_, i) => values[i] !== "");
}

/** Waits until the numbers table shows and no Now cell says it is loading. */
export async function waitForFigures(page, timeout = FIGURES_WAIT_MS) {
  await page.locator("[data-figure-row]").first().waitFor({ state: "visible", timeout: SCREEN_ACTION_MS });
  try {
    await page.locator("[data-now-message]", { hasText: FIGURES_LOADING_TEXT }).first().waitFor({ state: "hidden", timeout });
  } catch {
    throw new Error(`the Now column still says it is loading after ${timeout / 1000} s`);
  }
}

/** Picks blue wax on Seal, where red is picked at the start: a click, or Tab and the arrow key. */
export async function pickBlueWax(page, input) {
  const blue = page.getByRole("radio", { name: BLUE_WAX_LABEL, exact: true });
  if (input === "keyboard") {
    // Tab stops only at the picked radio of a group. The arrow key goes to the next one.
    await tabTo(page, page.locator('[role="radiogroup"]').filter({ has: blue }).first(), "the wax colours");
    await page.keyboard.press("ArrowRight");
  } else {
    await blue.check({ timeout: SCREEN_ACTION_MS });
  }
  if (!(await blue.isChecked())) throw new Error("blue wax is not picked");
}

/** One run's helpers: screenshots, failures, steps by mouse or keyboard. */
function runContext(run, opts, results) {
  let count = 0;
  const run_ = (page, steps) => (run.input === "keyboard" ? runStepsByKeyboard(page, steps) : runScreenSteps(page, steps));
  return {
    run,
    base: opts.base,
    run_,
    async shoot(page, part, screen, { figures = false } = {}) {
      count += 1;
      await waitForWax(page, screen);
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity), null, { timeout: 5000 }).catch(() => {});
      const shot = shotPath(opts.out, run.id, part, count, screen);
      mkdirSync(dirname(shot), { recursive: true });
      try {
        await page.screenshot({ path: shot, fullPage: true, mask: await filledKeyFields(page), maskColor: "#808080" });
      } catch (error) {
        results.failures.push({ run: run.id, part, screen, message: `no screenshot: ${firstLine(error)}` });
        results.rows.push({ run: run.id, part, screen, shot: null, mockup: mockupFor(screen, { width: run.width, figures }) });
        return;
      }
      results.rows.push({ run: run.id, part, screen, shot, mockup: mockupFor(screen, { width: run.width, figures }) });
    },
    fail(part, screen, message) {
      results.failures.push({ run: run.id, part, screen, message });
    },
    // The letter and openings routes allow a few calls per client (rate-limit.ts). Each page
    // gets its own client from TEST-NET-3 (203.0.113.0/24, RFC 5737); the limits stay as they are.
    async ownClient(page) {
      const n = (results.clients += 1);
      await page.setExtraHTTPHeaders({ "x-forwarded-for": `203.0.113.${(n % 254) + 1}` });
    },
  };
}

/**
 * A browser context for one run, with a virtual authenticator on its page. Without `verified`
 * the device refuses every prompt, as when the writer closes it.
 */
export async function newContext(browser, run, { prf, verified = true }) {
  const context = await browser.newContext({
    viewport: { width: run.width, height: run.height },
    reducedMotion: run.reducedMotion ? "reduce" : "no-preference",
    acceptDownloads: true,
  });
  // The card's print button calls window.print, which would wait for a dialog. The walk
  // counts the call and shows the print view itself.
  await context.addInitScript(() => {
    window.print = () => {
      window.__productWalkPrinted = (window.__productWalkPrinted ?? 0) + 1;
    };
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: verified, hasPrf: prf, automaticPresenceSimulation: true },
  });
  return { context, page };
}

async function firstScreen(page) {
  await page.locator("[data-screen]").first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  return (await readScreen(page)).screen;
}

async function waitForScreen(page, wanted, timeout = SCREEN_CHANGE_MS) {
  const end = Date.now() + timeout;
  for (;;) {
    const r = await readShownScreen(page);
    if (wanted.includes(r.screen)) return r.screen;
    if (Date.now() > end) throw new Error(`data-screen is ${r.screen ?? "none"} after ${timeout / 1000} s, want ${wanted.join(" or ")}`);
    await sleep(SCREEN_POLL_MS);
  }
}

/** Questions, Numbers and back: shoots Numbers once its official figures have loaded or failed. */
async function visitNumbers(page, rc, part) {
  await rc.run_(page, NUMBERS_STEPS.open);
  await waitForScreen(page, ["numbers"]);
  await page.getByText(NUMBERS_LOADING_TEXT).first().waitFor({ state: "hidden", timeout: FIGURES_WAIT_MS });
  await rc.shoot(page, part, "numbers");
  await rc.run_(page, NUMBERS_STEPS.done);
  await waitForScreen(page, ["questions"]);
}

const SEALED_WAX = '[data-wax="sealed"]';

/**
 * walkScreens with a screenshot on every screen and the run's input. `beforeShot(screen)` runs
 * before each one. A Reveal with figures is shot only when its figures have loaded. With
 * `numbers` the walk visits Numbers from Questions; with `blueWax` it picks blue wax on Seal.
 * The letter just sealed is still on data-screen "seal", and is shot as "seal-stored".
 */
export async function walkAndShoot(page, rc, part, walk, options = {}) {
  const seen = new Map();
  let storedShot = false;
  const shoot = async (name) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    await rc.shoot(page, part, n === 1 ? name : `${name} ${n}`, { figures: options.figures });
    return n;
  };
  return walkScreens(page, walk, {
    ...options,
    read: readShownScreen,
    wait: (p, sign) => waitForScreenChange(p, sign, SCREEN_CHANGE_MS, readShownScreen),
    // The wax can seal between the shot and the steps. "Continue" then waits for the next
    // reading, so the walk never leaves a sealed letter without its shot.
    run: (p, steps) => rc.run_(p, steps.filter((step) => step.when !== SEALED_WAX || storedShot)),
    onScreen: async (screen) => {
      if (screen === "reveal" && options.figures) await waitForFigures(page);
      await options.beforeShot?.(screen);
      if (screen === "seal" && (await visible(page.locator(SEALED_WAX).first()))) {
        await shoot("seal-stored");
        storedShot = true;
        return;
      }
      const n = await shoot(screen);
      if (screen === "questions" && n === 1 && options.numbers) await visitNumbers(page, rc, part);
      if (screen === "seal" && n === 1 && options.blueWax) {
        await pickBlueWax(page, rc.run.input);
        await shoot("seal-blue");
      }
    },
  });
}

async function guarded(rc, part, page, fn) {
  try {
    await fn();
  } catch (error) {
    const screen = page ? (await readScreen(page)).screen : null;
    rc.fail(part, screen, firstLine(error));
  }
}

/** Your letters: unlock the shelf and count the letters on it. */
async function shelf(page, rc, part, want) {
  await waitForScreen(page, ["letters-locked", "letters"]);
  if ((await readScreen(page)).screen === "letters-locked") {
    await rc.shoot(page, part, "letters-locked");
    await rc.run_(page, [{ op: "click", role: "button", name: "Show my letters" }]);
  }
  await waitForScreen(page, ["letters"]);
  await page.waitForLoadState("networkidle").catch(() => {});
  await rc.shoot(page, part, "letters");
  const ids = new Set(await page.locator('a[href^="/l/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href"))));
  if (ids.size !== want) throw new Error(`Your letters shows ${ids.size} letter(s), want ${want}`);
}

async function sealOne(page, rc, part, walk, options) {
  await rc.ownClient(page);
  await page.goto(`${rc.base}${SEAL_PATH}`, { waitUntil: "load" });
  if (!(await firstScreen(page))) throw new Error(`${SEAL_PATH} shows no [data-screen] root`);
  const r = await walkAndShoot(page, rc, part, walk, options);
  if (r.ended !== "sealed") throw new Error(`sealing ended on ${r.ended}, want sealed (${r.trail.join(" > ")})`);
}

async function passkeyWalk(browser, rc) {
  const { context, page } = await newContext(browser, rc.run, { prf: true });
  try {
    await guarded(rc, "home", page, async () => {
      await page.goto(`${rc.base}/`, { waitUntil: "load" });
      await firstScreen(page);
      await rc.shoot(page, "home", "home");
    });
    const choices = { passkey: true, backup: false, existingPasskey: false };
    let ok = false;
    await guarded(rc, "first letter", page, async () => {
      await sealOne(page, rc, "first letter", { ...choices, letterName: "Product walk, first", letter: "The first letter of the product walk." }, { numbers: true });
      await rc.run_(page, [{ op: "click", role: "link", name: "Done" }]);
      await shelf(page, rc, "first letter", 1);
      ok = true;
    });
    if (!ok) return;
    await guarded(rc, "second letter", page, async () => {
      await sealOne(page, rc, "second letter", { ...choices, existingPasskey: true, letterName: "Product walk, second", letter: "The second letter, with the same passkey." }, { blueWax: true });
      await page.goto(`${rc.base}${LETTERS_PATH}`, { waitUntil: "load" });
      await shelf(page, rc, "second letter", 2);
    });
  } finally {
    await context.close();
  }
}

/** A passkey on the page's authenticator for the passkey seeds: { rpId, credentialId, evaluate }. */
export async function seedPasskey(page) {
  const made = await page.evaluate(async () => {
    const random = (n) => crypto.getRandomValues(new Uint8Array(n));
    const cred = await navigator.credentials.create({
      publicKey: {
        rp: { id: location.hostname, name: "Efterhand product walk" },
        user: { id: random(16), name: "product-walk", displayName: "Product walk" },
        challenge: random(32),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        extensions: { prf: {} },
      },
    });
    return { id: Array.from(new Uint8Array(cred.rawId)), rpId: location.hostname };
  });
  return {
    rpId: made.rpId,
    credentialId: Uint8Array.from(made.id),
    evaluate: async (salt) => {
      const out = await page.evaluate(
        async ({ id, salt: s }) => {
          const got = await navigator.credentials.get({
            publicKey: {
              challenge: crypto.getRandomValues(new Uint8Array(32)),
              rpId: location.hostname,
              allowCredentials: [{ type: "public-key", id: new Uint8Array(id) }],
              userVerification: "required",
              extensions: { prf: { eval: { first: new Uint8Array(s) } } },
            },
          });
          const first = got.getClientExtensionResults().prf?.results?.first;
          return first ? Array.from(new Uint8Array(first)) : null;
        },
        { id: made.id, salt: Array.from(salt) },
      );
      if (!out) throw new Error("the virtual authenticator gave no PRF output");
      return Uint8Array.from(out);
    },
  };
}

async function formatsWalk(browser, rc, opts) {
  const { context, page } = await newContext(browser, rc.run, { prf: true });
  try {
    let seeded = null;
    await guarded(rc, "seed", page, async () => {
      await page.goto(`${rc.base}/`, { waitUntil: "load" });
      const passkey = await seedPasskey(page);
      seeded = await writeQaLetters({ databaseUrl: opts.databaseUrl, allFormats: true, passkey });
    });
    if (!seeded) return;
    // A virtual authenticator added over CDP belongs to one page, not to the context, so every
    // letter opens on the page that holds it and the credential seedPasskey made.
    for (const letter of seeded.letters) {
      const fromLink = letter.fixture === QR_SEED;
      const part = `format ${letter.format} ${letter.fixture}${fromLink ? " from the QR link" : ""}`;
      const { answers, figures } = rememberAnswers(letter.fixture);
      await guarded(rc, part, page, async () => {
        await rc.ownClient(page);
        await page.goto(fromLink ? qrLink(rc.base, letter) : `${rc.base}${letter.link}`, { waitUntil: "load" });
        await firstScreen(page);
        if (letter.stillSealed) {
          const r = await walkAndShoot(page, rc, part, {}, { until: ["unlock", "remember", "reveal"] });
          if (r.ended !== "waiting") throw new Error(`a still-sealed letter shows ${r.ended}, want waiting`);
          return;
        }
        let keyChecked = false;
        const beforeShot = async (screen) => {
          if (!fromLink || screen !== "unlock") return;
          const field = await page.locator(KEY_FIELD).first().inputValue({ timeout: SCREEN_ACTION_MS });
          checkLinkKey({ field, hash: new URL(page.url()).hash, key: letter.backupKey });
          keyChecked = true;
        };
        const walk = openingWalk(letter, answers, { fromLink });
        const r = await walkAndShoot(page, rc, part, walk, { figures, beforeShot });
        if (r.ended !== "reveal") throw new Error(`opening ended on ${r.ended}, want reveal (${r.trail.join(" > ")})`);
        if (fromLink && !keyChecked) throw new Error("the QR link never showed the unlock screen");
        // Together, so a failed click cannot leave the download wait rejecting unhandled.
        const [file] = await Promise.all([
          page.waitForEvent("download", { timeout: SCREEN_ACTION_MS }),
          rc.run_(page, [{ op: "click", role: "button", name: "Save a copy" }]),
        ]);
        if (!file.suggestedFilename()) throw new Error("Save a copy gave a file with no name");
        checkSavedCopy(readFileSync(await file.path(), "utf8"), letter.fixture);
        await rc.shoot(page, part, "reveal saved", { figures });
      });
    }
  } finally {
    await context.close();
  }
}

async function backupOnlyWalk(browser, rc) {
  const { context, page } = await newContext(browser, rc.run, { prf: false });
  try {
    let link = null;
    await guarded(rc, "seal", page, async () => {
      await sealOne(page, rc, "seal", { passkey: false, backup: true, backupCard: true, letterName: "Product walk, backup key only", letter: "A letter sealed with the backup key only." });
      await page.locator("[data-live-card-link]").first().waitFor({ state: "visible", timeout: SCREEN_ACTION_MS });
      await rc.shoot(page, "seal", "card");
      await rc.run_(page, [{ op: "click", sel: "[data-live-print]" }]);
      const printed = await page.evaluate(() => window.__productWalkPrinted ?? 0);
      if (printed < 1) throw new Error("the card's print button did not ask to print");
      await page.emulateMedia({ media: "print" });
      await rc.shoot(page, "seal", "print");
      await page.emulateMedia({ media: "screen" });
      link = (await page.locator("[data-live-card-link]").first().textContent())?.trim() ?? null;
      if (!link) throw new Error("the backup key card shows no letter link");
    });
    if (!link) return;
    const p = await context.newPage();
    try {
      await guarded(rc, "from the card", p, async () => {
        await rc.ownClient(p);
        await p.goto(link, { waitUntil: "load" });
        await firstScreen(p);
        const r = await walkAndShoot(p, rc, "from the card", {}, { until: ["unlock", "remember", "reveal"] });
        if (r.ended !== "waiting") throw new Error(`the card's link shows ${r.ended}, want waiting (the letter opens in months)`);
      });
    } finally {
      await p.close();
    }
  } finally {
    await context.close();
  }
}

async function pagesWalk(browser, rc, opts) {
  const { context, page } = await newContext(browser, rc.run, { prf: true });
  try {
    await guarded(rc, "how it is sealed", page, async () => {
      await page.goto(`${rc.base}${HOW_PATH}`, { waitUntil: "load" });
      await firstScreen(page);
      await waitForScreen(page, ["how"]);
      await rc.shoot(page, "how it is sealed", "how");
    });
    await guarded(rc, "letter not found", page, async () => {
      await rc.ownClient(page);
      await page.goto(`${rc.base}/l/${unknownLetterId()}`, { waitUntil: "load" });
      await waitForScreen(page, ["not-found"]);
      // A letter that did not load has the same data-screen, so the heading decides.
      await rc.run_(page, [{ op: "expectText", text: NOT_FOUND_HEADING }]);
      await rc.shoot(page, "letter not found", "not-found");
    });
    await guarded(rc, "open a letter", page, async () => {
      const seeded = await writeQaLetters({ databaseUrl: opts.databaseUrl });
      const letter = seeded.letters.find((l) => l.fixture === "still-sealed");
      await rc.ownClient(page);
      await page.goto(`${rc.base}${OPEN_PATH}`, { waitUntil: "load" });
      await firstScreen(page);
      await waitForScreen(page, ["open"]);
      await rc.shoot(page, "open a letter", "open");
      await rc.run_(page, openLinkSteps(`${rc.base}${letter.link}`));
      await page.waitForURL(`${rc.base}${letter.link}`, { timeout: SCREEN_ACTION_MS });
      await waitForScreen(page, ["waiting"]);
      await rc.run_(page, screenSteps("waiting"));
      await rc.shoot(page, "open a letter", "waiting");
    });
  } finally {
    await context.close();
  }
  // Its own context: this device refuses every prompt.
  const refused = await newContext(browser, rc.run, { prf: true, verified: false });
  try {
    await guarded(rc, "cancelled prompt", refused.page, async () => {
      const p = refused.page;
      await rc.ownClient(p);
      await p.goto(`${rc.base}${SEAL_PATH}`, { waitUntil: "load" });
      if (!(await firstScreen(p))) throw new Error(`${SEAL_PATH} shows no [data-screen] root`);
      const walk = { passkey: true, backup: true, existingPasskey: false, letterName: "Product walk, cancelled", letter: "A letter whose passkey prompt is refused." };
      const r = await walkScreens(p, walk, { until: ["failed", "confirm", "sealed"], run: rc.run_ });
      if (r.ended !== "failed") throw new Error(`a refused prompt ended on ${r.ended}, want failed (${r.trail.join(" > ")})`);
      const cause = await p.locator("[data-live-failure]").first().getAttribute("data-live-failure", { timeout: SCREEN_ACTION_MS });
      if (cause !== "cancelled") throw new Error(`Nothing was sealed names ${cause}, want cancelled`);
      await rc.shoot(p, "cancelled prompt", "cancelled");
    });
  } finally {
    await refused.context.close();
  }
}

// --- Setup: database, build, server -------------------------------------------------------

function freePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolvePort(port));
    });
  });
}

function runCommand(cmd, args, env, { quiet = false } = {}) {
  return new Promise((resolveCode, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, env, stdio: quiet ? "ignore" : "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => resolveCode(code ?? 1));
  });
}

const NEXT_BIN = join(ROOT, "node_modules", "next", "dist", "bin", "next");

/** Docker or Podman, whichever answers first, or null. */
function containerTool() {
  for (const tool of ["docker", "podman"]) {
    const r = spawnSync(tool, ["version"], { stdio: "ignore" });
    if (!r.error && r.status === 0) return tool;
  }
  return null;
}

export const NEEDS_DATABASE =
  "the product walk needs Docker or Podman to start a throwaway Postgres, or DATABASE_URL naming a throwaway test or qa database (for example postgres://postgres:<password>@127.0.0.1:5432/efterhand_qa). Then run: node tools/qa/product-walk.mjs";

async function startDatabase(env) {
  if (env.DATABASE_URL) {
    assertQaDatabaseUrl(env.DATABASE_URL);
    return { url: env.DATABASE_URL, stop: async () => {} };
  }
  const tool = containerTool();
  if (!tool) throw new Error(NEEDS_DATABASE);
  const port = await freePort();
  const password = randomBytes(12).toString("hex");
  const name = `efterhand-product-walk-${process.pid}`;
  if ((await runCommand(tool, postgresRunArgs({ name, port, password }), env, { quiet: true })) !== 0) {
    throw new Error(`${tool} could not start postgres:17-alpine`);
  }
  const stop = async () => {
    await runCommand(tool, ["rm", "-f", name], env, { quiet: true }).catch(() => {});
  };
  for (let i = 0; i < 120; i += 1) {
    // -h 127.0.0.1: the server that initdb starts first listens on its socket only.
    if ((await runCommand(tool, ["exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "efterhand_qa"], env, { quiet: true })) === 0) {
      return { url: `postgres://postgres:${password}@127.0.0.1:${port}/efterhand_qa`, stop };
    }
    await sleep(500);
  }
  await stop();
  throw new Error("the throwaway Postgres did not get ready in 60 s");
}

async function waitForHealth(url, server) {
  for (let i = 0; i < 240; i += 1) {
    if (server.exitCode !== null || server.signalCode !== null) throw new Error("next start exited before it answered");
    try {
      const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2000) });
      await res.text();
      if (res.status === 200) return;
    } catch {
      // Not listening yet.
    }
    await sleep(500);
  }
  throw new Error("/api/health did not answer 200");
}

function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return Promise.resolve();
  return new Promise((done) => {
    const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
    server.once("exit", () => {
      clearTimeout(timer);
      done();
    });
    server.kill("SIGTERM");
  });
}

function printUsage() {
  console.log(`Usage: node tools/qa/product-walk.mjs [--out product-walk-shots] [--skip-build] [--walks ${WALKS.map((w) => w.key).join(",")}] [--chromium <path>]`);
}

async function main(env = process.env) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`product-walk: ${error.message}`);
    printUsage();
    return 2;
  }
  if (opts.help) {
    printUsage();
    return 0;
  }
  let chromium;
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    console.error("product-walk: playwright-core is not installed. Run `npm ci` once, then run the walk again.");
    return 2;
  }
  const executablePath = opts.chromium ?? env.CHROMIUM_PATH ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);
  if (executablePath && !existsSync(executablePath)) {
    console.error(`product-walk: no Chromium at ${executablePath}. Pass --chromium <path>.`);
    return 2;
  }
  if (!existsSync(NEXT_BIN)) {
    console.error("product-walk: next is not installed. Run `npm ci` once, then run the walk again.");
    return 2;
  }
  opts.out = resolve(ROOT, opts.out);
  mkdirSync(opts.out, { recursive: true });

  let db = null;
  let server = null;
  let browser = null;
  const results = { rows: [], failures: [], clients: 0 };
  const notes = [];
  const plan = walkPlan({ walks: WALKS.filter((w) => opts.walks.includes(w.key)) });
  try {
    try {
      db = await startDatabase(env);
    } catch (error) {
      console.error(`product-walk: ${firstLine(error)}`);
      return 2;
    }
    const port = await freePort();
    const childEnv = appEnv(port, { ...env, DATABASE_URL: db.url });
    if ((await runCommand(process.execPath, ["scripts/migrate.mjs"], childEnv)) !== 0) {
      console.error("product-walk: the migrations failed");
      return 2;
    }
    if (!opts.skipBuild && (await runCommand(process.execPath, [NEXT_BIN, "build"], childEnv)) !== 0) {
      console.error("product-walk: next build failed");
      return 2;
    }
    server = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"], { cwd: ROOT, env: childEnv, stdio: "inherit" });
    await waitForHealth(`http://127.0.0.1:${port}`, server);
    // Passkeys need the localhost origin (RP_ID), not the IP address.
    opts.base = `http://localhost:${port}`;
    opts.databaseUrl = db.url;
    browser = await chromium.launch({ executablePath, headless: true });
    for (const run of plan) {
      console.log(`product-walk: ${run.id}`);
      const rc = runContext(run, opts, results);
      try {
        if (run.walk === "passkey") await passkeyWalk(browser, rc);
        else if (run.walk === "formats") await formatsWalk(browser, rc, opts);
        else if (run.walk === "backup-only") await backupOnlyWalk(browser, rc);
        else await pagesWalk(browser, rc, opts);
      } catch (error) {
        rc.fail(run.walk, null, `the run stopped: ${firstLine(error)}`);
      }
    }
  } catch (error) {
    notes.push(`The walk stopped early: ${firstLine(error)}`);
    results.failures.push({ run: "setup", part: "setup", screen: null, message: firstLine(error) });
  } finally {
    await browser?.close().catch(() => {});
    await stopServer(server);
    await db?.stop();
  }
  const reportFile = join(opts.out, "report.md");
  writeFileSync(reportFile, buildReport({ rows: results.rows, failures: results.failures, reportDir: opts.out, notes, runs: plan.length }));
  console.log(`product-walk: ${results.rows.length} screens, ${results.failures.length} failures. Report: ${reportFile}`);
  for (const f of results.failures) console.log(`  FAIL ${f.run} ${f.part} (${f.screen ?? "no screen"}): ${f.message}`);
  return results.failures.length ? 1 : 0;
}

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
      console.error(`product-walk: ${error.stack ?? error}`);
      process.exitCode = 2;
    },
  );
}
