#!/usr/bin/env node
// Revenant Journey_Check (spec 09-demo-polish, design.md "A6. The Journey_Check"
// and "Owner patches", n; requirements A6). Owner-only: tools/** is not an
// agent path.
//
// A scheduled GitHub Actions job runs this script against production every six
// hours. It opens the judge's pages in headless Chromium and fails the run when
// any of these is false:
//   J1 figures-api      every series in /api/figures has a non-null figure.
//   J2 persona-reveal   us-maya and eu-tomas reach close, and every
//                       [data-figure-entry] has a now value and a retrieved
//                       date. Runs on the 00:47 UTC run and on manual runs only
//                       (OD8), because each walk stores one encrypted
//                       Recall_Record of "no answer" in the openings table.
//   J3 live-picker      /demo/live offers at least one enabled figure row.
//   J4 assets           /icon.svg and /opengraph-image answer HTTP 200.
//   J5 scroll-width     /, /demo, /demo/live, /how-it-is-sealed and the first
//                       Stage of both persona pages: no sideways scroll at the
//                       five Evidence_Sizes.
//   J6 phone            PH1 to PH7 at 390x844 and 360x640 on /, both persona
//                       pages and /demo/live (runPhoneChecks from
//                       layout-check.mjs). In a J2 run the persona Stages are
//                       reached with buttons only, in the same walk as J2.
//   J7 retired-phrases  no Retired_Phrase in the rendered HTML of any page opened.
//   J8 fonts            FONT1 on every page opened (runFontCheck): the sans face
//                       everywhere, the serif face where the Letter_Text shows.
//   J9 live-walk        /demo/live at 1440x900 and 390x844: the Write step, then
//                       the Press the seal step (data-live-step="seal") without
//                       pressing the seal. Fails on sideways scroll, a
//                       Motion_Control count other than 1, or a console error
//                       (spec 12 Q1.8; the same walk as spec 11 J9). Writes to no
//                       database: the draft stays in the browser.
//   J10 persona-hash    For each persona in content/personas/personas.json,
//                       GET /api/letters/<letter_id> answers 200 with status
//                       "openable" and an envelopeHash equal to the envelope_hash
//                       recorded in personas.json (U9, issue #425). Fetch only;
//                       no browser.
//   J11 last-walk       /demo/live at 1440x900 in Simulated_Mode: seal, wait out the 30-second lock, open the
//                       letter link in a fresh context with the backup key, answer the Remember questions and
//                       reach the receipts. Writes demo letters to production. Never prints the key.
//   J12 last-walk       The same walk with "Seal with a backup key instead". Runs only with --require J12.
//   J13 seal-real       /seal at 1440x900: the Write step, then "Seal with a backup key instead",
//                       then the Keep step (data-live-step="sealed") with the Letter_Card link.
//                       Seals one real letter on production. Runs only with --require J13.
//   J14 readme-walk     The README "Quick walk-through for judges" as written, for us-maya, eu-tomas
//                       and us-priya at 1440x900 and 390x844, with a screenshot after each step.
//                       Stores one Opening_Record per walk. Runs only with --require J14.
//   Q1.2 landing-seal   GET / on production answers 200 and its raw server-rendered
//                       HTML contains [data-landing-seal] (spec 13 Q1.2, issue #438).
//                       Fetch only; no browser and no JavaScript.
// A phone or font check whose element isn't on production yet prints a note,
// not a FAIL (A6.2 item 6).
//
// Then it keeps one Journey_Issue (label journey:failure, assigned to devclef)
// in step: a failing run opens it or comments on it; a passing run with it open
// comments and closes it.
//
// Network: requests go only to --url and api.github.com (A6.5). The browser
// aborts any request to another origin. GITHUB_TOKEN is used only for
// api.github.com; no app secret is read (A6.4). Output never prints the token.
//
// Line format: <PASS|FAIL|note> <id> <page-or-size> <measured> threshold=<...>
//
// Usage:
//   node tools/qa/journey-check.mjs --url https://revenant.devclef.se \
//     --chromium /usr/bin/google-chrome --require J1,J2,J3,J4,J5,J6,J7,J8
// Options:
//   --url <origin>      Required. Production origin.
//   --chromium <path>   Browser binary. Default $CHROMIUM_PATH, then /usr/bin/chromium.
//   --require <ids>     Checks to run. Default all: J1 to J11 and Q1.2. On-demand checks
//                       (J12, J13, J14) run only when named here.
//   JOURNEY_SHOT_DIR    Where J13 and J14 save screenshots. Default: a folder under the OS temp
//                       directory, outside the repository.
//   --reveal            Run J2 whatever the hour (the workflow sets it on manual runs
//                       through GITHUB_EVENT_NAME=workflow_dispatch).
//   --no-issue          Print results only; do not touch GitHub.
//   --reduced-motion    Emulate prefers-reduced-motion: reduce in every browser context.
//   --no-js-shot        Skip the JavaScript-disabled screenshot of / (saved under JOURNEY_SHOT_DIR).
// After the checks the runner prints one TALLY line per section that sent demo requests
// (J2, J11, J12, J13, J14), counting its letter and opening requests against the Client_Limits.
// Exit: 0 every check passed, 1 a check failed or the GitHub step failed,
// 2 the check could not start.

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { runFontCheck, runPhoneChecks } from "./layout-check.mjs";

export const ALL_CHECKS = ["J1", "J2", "J3", "J4", "J5", "J6", "J7", "J8", "J9", "J10", "J11", "Q1.2"];
// Checks that never run by default. They run only when named in --require.
// J13 and J14 write to production (a real letter, and one Opening_Record per persona walk).
export const ON_DEMAND_CHECKS = ["J12", "J13", "J14"];
export const LANDING_SEAL_THRESHOLD = "HTTP 200 and [data-landing-seal] in the server-rendered HTML of /";
export const PERSONAS_PATH = new URL("../../content/personas/personas.json", import.meta.url);
export const ENVELOPE_HASH_THRESHOLD = "HTTP 200, status openable, envelopeHash equal to envelope_hash in personas.json";
export const LIVE_WALK_SIZES = ["1440x900", "390x844"];
export const LIVE_WALK_STEPS = ["write", "seal"];
export const LIVE_LETTER = "Journey check: one sentence, typed in the browser and never sent.";
export const MOTION_CONTROL_SELECTOR = 'button[aria-label*="motion" i]';

// J11 and J12 (spec 21 task 13; design "J11 and J12"; requirements 12.1 to 12.5).
// This script is plain Node and cannot import the TypeScript Live_Walk helpers,
// so the selectors and button texts below are copied from these sources:
//   src/test/integration/simulated-walk.test.ts    J11: Simulate_Control, Seal_Button, Wait step, Letter_Card link
//   src/test/integration/backup-only-walk.test.ts  J11 and J12: [data-live-key], countdown "ready", the Backup_Fallback
//                                                  checkbox, the #unlock-backup-key field and the Remember controls
//   src/components/live/copy.ts                    button texts: fallbackButton, sealWithKey, backupSubmit
export const LAST_WALK_SIZE = "1440x900";
export const LAST_WALK_LETTER = "Journey check: one short letter for the last walk, sealed and opened in one run.";
export const LAST_WALK_QUESTION = "What do you expect to be doing next autumn?";
export const LAST_WALK_ANSWER = "Journey check answer: a fixed line.";
export const LAST_WALK_LIMITS_MS = { open: 30_000, seal: 10_000, created: 60_000, countdown: 45_000, receipts: 60_000 };
export const WALK_LETTER_POSTS = 2; // one prepare and one seal
export const WALK_OPENING_POSTS = 1; // one opening: the Remember answers recorded once
export const LAST_WALK_VARIANTS = [
  {
    id: "J11",
    backupOnly: false,
    threshold: "Simulated_Mode: receipts within 60 s of unlock, one prepare, one seal and one opening request, no key printed",
  },
  {
    id: "J12",
    backupOnly: true,
    threshold: "Seal with a backup key instead: receipts within 60 s of unlock, one prepare, one seal and one opening request, no key printed",
  },
];
const FALLBACK_BUTTON = "Seal with a backup key instead";
const SEAL_WITH_KEY = "Seal with this key";
const UNLOCK_WITH_KEY = "Unlock with this key";

/** The backup key as the form reads it: letters and digits, upper case (backup-only-walk normaliseKey). */
export function normaliseKey(text) {
  return String(text).replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** Replaces every copy of the key in `text`, case-insensitively. An empty key changes nothing. */
export function redactKey(text, key) {
  if (!key) return String(text);
  const pattern = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  return String(text).replace(pattern, "[redacted]");
}

/** Whether `text` contains the key, case-insensitively. The scan for requirement 12.5. */
export function keyLeaks(text, key) {
  if (!key) return false;
  return String(text).toUpperCase().includes(String(key).toUpperCase());
}

/** Counts one request the walk made: POST /api/letters/... (prepare, seal) and POST /api/openings. */
export function countWalkRequest(counts, method, url) {
  if (method !== "POST") return counts;
  let path;
  try {
    path = new URL(url).pathname;
  } catch {
    return counts;
  }
  if (path.startsWith("/api/letters/")) counts.letters += 1;
  else if (path.startsWith("/api/openings")) counts.openings += 1;
  return counts;
}

/** Whether one walk made exactly one prepare, one seal and one opening request. */
export function walkCountsOk(counts) {
  return counts.letters === WALK_LETTER_POSTS && counts.openings === WALK_OPENING_POSTS;
}

// Client_Limits (tech.md, spec 21): the per-client limits on the letter and openings routes.
export const CLIENT_LIMITS = {
  seals: "10 seals per 10 minutes and 50 per 24 hours",
  openings: "30 openings per 10 minutes",
};

/**
 * One TALLY line: how many demo requests a section sent. Letter requests count the
 * prepare and the seal together, so they are an upper bound on seals. Pure.
 */
export function tallyLine(section, counts) {
  return `TALLY ${section} letter requests (prepare and seal)=${counts.letters} against ${CLIENT_LIMITS.seals}; openings=${counts.openings} against ${CLIENT_LIMITS.openings}`;
}

/** Stores one section's demo request counts on the run context, for the summary. */
export function recordTally(ctx, section, counts) {
  ctx.tally.push({ section, letters: counts.letters, openings: counts.openings });
}
export const EVIDENCE_SIZES = ["2560x1440", "1366x800", "1280x800", "390x844", "360x640"];
export const PHONE_SIZES = ["390x844", "360x640"];
export const REVEAL_SIZE = "390x844";
export const REVEAL_UTC_HOUR = 0;
export const LABEL = "journey:failure";
export const TITLE = "Journey check: failure";
export const ASSIGNEE = "devclef";
export const PERSONAS = ["us-maya", "eu-tomas"];
const PAGE_TIMEOUT_MS = 30_000;
const STAGE_TIMEOUT_MS = 20_000;

// The same patterns as src/test/retired-phrases.test.ts (spec 09 task 9, F8). Spec 10
// Retired_Phrases join this list in the task that removes them (spec 10 design
// "Owner patches", ac-4, ac-5, ac-10), as they join RETIRED_PHRASES in
// tools/hooks/tone-check.mjs; that list is empty until spec 10 task 4.
export const RETIRED_PHRASES = [
  { name: "the retired tagline", pattern: /your past self returns with the receipts/i },
  { name: "\"rose-tinted\"", pattern: /rose[- ]tinted/i },
  {
    name: "a time capsule named as what Revenant resurrects or revives",
    pattern: /\b(resurrect\w*|revive\w*|brings?\s+back|bring\w*\s+back)\b[^.!?]{0,60}\btime[- ]capsules?\b/i,
  },
  {
    name: "a time capsule that is resurrected, revived or brought back",
    pattern: /time[- ]capsule[^.!?]{0,40}\b(is|was)\s+(resurrected|revived|brought back)/i,
  },
];

const NEXT_QUESTION = "Next question";
const RECORD = "Record my answers";
const NO_ANSWER = "No answer";
const BREAK_SEAL = "Break the seal";
const FIGURES_HOOK = '[data-advance="figures"]';
const FIGURES_LABEL = /^(See the numbers|See the receipts)$/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const parseSize = (size) => size.split("x").map(Number);

/** One check result. status: "pass" | "fail" | "note". */
function res(id, where, status, measured, threshold) {
  return { id, where, status, measured, threshold };
}

export function formatLine(r) {
  const head = r.status === "pass" ? "PASS" : r.status === "fail" ? "FAIL" : "note";
  return `${head} ${r.id} ${r.where} ${r.measured} threshold=${r.threshold}`;
}

/**
 * J9 verdict for one step of /demo/live. Pure. Fails when the page is not on the
 * expected step, when the document scrolls sideways, when the Motion_Control
 * count is not 1, or when the console logged an error since the last step.
 * @returns {{status:"pass"|"fail", measured:string, threshold:string}}
 */
export function evaluateLiveStep({ expected, step, scrollWidth, clientWidth, motionCount, consoleErrors }) {
  const fails = [];
  if (step !== expected) fails.push(`reached step "${step ?? "none"}", need "${expected}"`);
  if (scrollWidth > clientWidth) fails.push(`scrollWidth ${scrollWidth}px > clientWidth ${clientWidth}px`);
  if (motionCount !== 1) fails.push(`Motion_Control count ${motionCount}, need 1`);
  if (consoleErrors.length) {
    const first = String(consoleErrors[0]).split("\n")[0].slice(0, 160);
    fails.push(`${consoleErrors.length} console error(s), first: ${first}`);
  }
  const threshold = `step "${expected}", no sideways scroll, Motion_Control count 1, no console error`;
  if (fails.length) return { status: "fail", measured: fails.join("; "), threshold };
  return {
    status: "pass",
    measured: `step="${step}" scrollWidth=${scrollWidth} clientWidth=${clientWidth} motion=${motionCount} consoleErrors=0`,
    threshold,
  };
}

/**
 * J10 verdict for one persona letter. Pure. Production must answer 200 with
 * status "openable" and an envelopeHash equal to the envelope_hash recorded in
 * personas.json. `httpStatus` is null when the request itself failed.
 * @returns {{status:"pass"|"fail", measured:string, threshold:string}}
 */
export function compareEnvelopeHash({ expectedHash, httpStatus, body }) {
  const threshold = ENVELOPE_HASH_THRESHOLD;
  const fail = (measured) => ({ status: "fail", measured, threshold });
  if (httpStatus === null) return fail("request failed");
  if (httpStatus !== 200) return fail(`HTTP ${httpStatus}`);
  const status = body && typeof body === "object" ? body.status : undefined;
  if (status !== "openable") return fail(`status="${status ?? "none"}", need "openable"`);
  if (typeof expectedHash !== "string" || expectedHash.length === 0) return fail("personas.json has no envelope_hash");
  const got = body.envelopeHash;
  if (got !== expectedHash) return fail(`envelopeHash ${String(got ?? "none")} != envelope_hash ${expectedHash}`);
  return { status: "pass", measured: `envelopeHash=${got}`, threshold };
}

/** Whether this run includes J2 (OD8): manual runs, --reveal, or the 00:xx UTC run. */
export function revealRun(eventName, startedAtMs, forced = false) {
  if (forced) return true;
  if (eventName === "workflow_dispatch") return true;
  return new Date(startedAtMs).getUTCHours() === REVEAL_UTC_HOUR;
}

/** Retired phrases in a page's rendered HTML, as text with the tags removed. */
export function retiredHits(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, "\"")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
  return RETIRED_PHRASES.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}

/**
 * Decides what to do with the one Journey_Issue. Pure.
 * @returns {{action:"none"}|{action:"open",title,labels,assignees,body}|{action:"comment",issue,body}|{action:"close",issue,body}}
 */
export function planJourneyIssue(results, openIssue, runAtIso) {
  const failed = results.filter((r) => r.status === "fail");
  if (failed.length === 0) {
    if (!openIssue) return { action: "none" };
    return { action: "close", issue: openIssue.number, body: `All checks passed. Run at ${runAtIso}.` };
  }
  const body = [
    `Journey check failed. Run at ${runAtIso}.`,
    "",
    ...failed.map((r) => `- ${r.id}: ${r.where} ${r.measured} threshold=${r.threshold}`),
  ].join("\n");
  if (!openIssue) return { action: "open", title: TITLE, labels: [LABEL], assignees: [ASSIGNEE], body };
  return { action: "comment", issue: openIssue.number, body };
}

export function parseArgs(argv) {
  const opts = {
    url: null,
    chromium: null,
    require: [...ALL_CHECKS],
    reveal: false,
    issue: true,
    reducedMotion: false,
    noJsShot: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const take = () => {
      const v = argv[i + 1];
      if (v === undefined) throw new Error(`${arg} needs a value`);
      i += 1;
      return v;
    };
    if (arg === "--url") opts.url = take().replace(/\/+$/, "");
    else if (arg === "--chromium") opts.chromium = take();
    else if (arg === "--require") opts.require = take().split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    else if (arg === "--reveal") opts.reveal = true;
    else if (arg === "--no-issue") opts.issue = false;
    else if (arg === "--reduced-motion") opts.reducedMotion = true;
    else if (arg === "--no-js-shot") opts.noJsShot = true;
    else throw new Error(`unknown option ${arg}`);
  }
  if (!opts.url) throw new Error("--url is required");
  return opts;
}

/**
 * A page whose requests to any origin but `origin` are aborted (A6.5). `motion` is
 * the prefers-reduced-motion emulation ("reduce" or "no-preference"); `javaScript`
 * false disables JavaScript for the context.
 */
async function newPage(browser, origin, size, motion = "no-preference", javaScript = true) {
  const [width, height] = parseSize(size);
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: motion,
    javaScriptEnabled: javaScript,
  });
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith("data:") || url.startsWith("blob:") || new URL(url).origin === origin) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(PAGE_TIMEOUT_MS);
  return { context, page };
}

const stageOf = (page) =>
  page.evaluate(() => document.querySelector("[data-ceremony]")?.getAttribute("data-ceremony") ?? null);

async function waitForStage(page, names, timeout = STAGE_TIMEOUT_MS) {
  const list = Array.isArray(names) ? names : [names];
  try {
    await page.waitForFunction(
      (n) => n.includes(document.querySelector("[data-ceremony]")?.getAttribute("data-ceremony")),
      list,
      { timeout },
    );
    return true;
  } catch {
    return false;
  }
}

/** Per-page checks every opened page gets: J7, J8, and J6 at the Phone_Sizes. */
async function pageChecks(page, ctx, where, route, size) {
  if (ctx.wants("J7")) {
    // Text a reader typed (spec 10 S2.2, design "Owner patches" ac) is never checked.
    const html = await page.evaluate(() => {
      const root = document.documentElement.cloneNode(true);
      for (const el of root.querySelectorAll("[data-user-content]")) el.remove();
      return root.outerHTML;
    });
    const hits = retiredHits(html);
    ctx.add(res("J7", where, hits.length ? "fail" : "pass", `hits=${hits.length ? hits.join("; ") : "none"}`, "0"));
  }
  if (ctx.wants("J8")) {
    await page.evaluate(() => document.fonts.ready);
    const r = await runFontCheck(page);
    ctx.add(res("J8", where, r.status === "missing" ? "note" : r.status, r.detail.replace(/ threshold=.*$/, ""), "loaded and first"));
  }
  if (ctx.wants("J6") && size && PHONE_SIZES.includes(size)) {
    for (const r of await runPhoneChecks(page, size, route)) {
      const threshold = (/threshold=(.*)$/.exec(r.detail) ?? [])[1] ?? "-";
      ctx.add(res("J6", `${where} ${r.id}`, r.status === "missing" ? "note" : r.status, r.detail.replace(/ threshold=.*$/, ""), threshold));
    }
  }
}

async function scrollWidth(page) {
  return page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
}

/**
 * The persona page's First_Step (spec 10 C1): the page opens straight on
 * Remember, so the first Stage is `recall`, with the Testify_Context above the
 * first question. There is no pick-up Stage and no "Pick up the letter" button.
 */
async function waitForFirstStage(page) {
  return waitForStage(page, "recall");
}

async function checkJ1(ctx) {
  let body;
  try {
    const r = await fetch(`${ctx.origin}/api/figures`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), redirect: "error" });
    if (!r.ok) return ctx.add(res("J1", "/api/figures", "fail", `HTTP ${r.status}`, "200 and every figure non-null"));
    body = await r.json();
  } catch (error) {
    return ctx.add(res("J1", "/api/figures", "fail", `request failed (${error?.name ?? "error"})`, "200 and every figure non-null"));
  }
  const series = Array.isArray(body?.series) ? body.series : [];
  const empty = series.filter((s) => s?.figure === null || s?.figure === undefined).map((s) => s?.metric?.id ?? "?");
  ctx.add(res("J1", "/api/figures", series.length && !empty.length ? "pass" : "fail", `series=${series.length} null=${empty.length ? empty.join(",") : "none"}`, "every figure non-null"));
}

async function checkJ4(ctx) {
  for (const path of ["/icon.svg", "/opengraph-image"]) {
    try {
      const r = await fetch(`${ctx.origin}${path}`, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), redirect: "error" });
      ctx.add(res("J4", path, r.status === 200 ? "pass" : "fail", `HTTP ${r.status} ${r.headers.get("content-type") ?? ""}`.trim(), "200"));
    } catch (error) {
      ctx.add(res("J4", path, "fail", `request failed (${error?.name ?? "error"})`, "200"));
    }
  }
}

/** J10 (issue #425): each persona letter's envelopeHash on production matches personas.json. Fetch only. */
async function checkJ10(ctx) {
  let personas;
  try {
    personas = JSON.parse(readFileSync(fileURLToPath(PERSONAS_PATH), "utf8")).personas;
    if (!Array.isArray(personas) || personas.length === 0) throw new Error("no personas");
  } catch {
    return ctx.add(res("J10", "content/personas/personas.json", "fail", "file unreadable or has no personas", ENVELOPE_HASH_THRESHOLD));
  }
  for (const persona of personas) {
    const letterId = String(persona?.letter_id);
    const where = `${persona?.key ?? "?"} /api/letters/${letterId}`;
    let httpStatus = null;
    let body = null;
    try {
      const r = await fetch(`${ctx.origin}/api/letters/${encodeURIComponent(letterId)}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
        redirect: "error",
      });
      httpStatus = r.status;
      if (r.ok) body = await r.json().catch(() => null);
    } catch {
      httpStatus = null;
    }
    const verdict = compareEnvelopeHash({ expectedHash: persona?.envelope_hash, httpStatus, body });
    ctx.add(res("J10", where, verdict.status, verdict.measured, verdict.threshold));
  }
}

// Since spec 14 (the Write desk) the figures are `aria-pressed` Figure_Rows in
// the receipt card, not checkboxes. A row past the limit is `aria-disabled`.
// The rows render once the figures list has loaded.
const J3_ROW = '[data-receipt-view="public"] [data-figure-row]:not([aria-disabled="true"])';

async function checkJ3(page, ctx) {
  await page.locator(J3_ROW).first().waitFor({ state: "attached", timeout: STAGE_TIMEOUT_MS }).catch(() => {});
  const enabled = await page.locator(J3_ROW).count();
  ctx.add(res("J3", "/demo/live", enabled > 0 ? "pass" : "fail", `enabled=${enabled}`, ">=1"));
}

async function waitForLiveStep(page, step, timeout) {
  return page
    .waitForFunction(
      (s) => document.querySelector("[data-live-step]")?.getAttribute("data-live-step") === s,
      step,
      { timeout },
    )
    .then(() => true, () => false);
}

/** What the J9 verdict reads from the page at one step. Drains the console errors seen so far. */
async function liveStepSnapshot(page, errors) {
  const snap = await page.evaluate((motion) => ({
    step: document.querySelector("[data-live-step]")?.getAttribute("data-live-step") ?? null,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    motionCount: document.querySelectorAll(motion).length,
  }), MOTION_CONTROL_SELECTOR);
  return { ...snap, consoleErrors: errors.splice(0) };
}

/**
 * J9 (spec 12 Q1.8; spec 11 J9): opens /demo/live at each LIVE_WALK_SIZES, checks
 * the Write step, types one sentence (the default question is already there),
 * presses Next until the Press the seal step shows, and checks that step too.
 * It never presses the seal control and writes nothing to the database.
 */
async function checkLiveWalk(browser, ctx) {
  for (const size of LIVE_WALK_SIZES) {
    const { context, page } = await newPage(browser, ctx.origin, size, ctx.motion);
    const errors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (error) => errors.push(String(error?.message ?? error)));
    try {
      const r = await page.goto(`${ctx.origin}/demo/live`, { waitUntil: "load" });
      if (!r || r.status() !== 200) {
        ctx.add(res("J9", `/demo/live ${size}`, "fail", `HTTP ${r?.status() ?? "none"}`, "200"));
        continue;
      }
      await page.locator("[data-live-step]").first().waitFor({ timeout: STAGE_TIMEOUT_MS }).catch(() => {});
      const write = await liveStepSnapshot(page, errors);
      const writeVerdict = evaluateLiveStep({ expected: "write", ...write });
      ctx.add(res("J9", `/demo/live ${size} write`, writeVerdict.status, writeVerdict.measured, writeVerdict.threshold));

      await page.locator("textarea").first().fill(LIVE_LETTER).catch(() => {});
      const next = page.getByRole("button", { name: "Next", exact: true }).first();
      for (let press = 0; press < 2; press += 1) {
        await next.click({ timeout: STAGE_TIMEOUT_MS }).catch(() => {});
        if (await waitForLiveStep(page, "seal", 5000)) break;
      }
      const seal = await liveStepSnapshot(page, errors);
      const sealVerdict = evaluateLiveStep({ expected: "seal", ...seal });
      ctx.add(res("J9", `/demo/live ${size} seal`, sealVerdict.status, sealVerdict.measured, sealVerdict.threshold));
    } catch (error) {
      ctx.add(res("J9", `/demo/live ${size}`, "fail", `walk error: ${String(error?.message ?? error).split("\n")[0]}`, LIVE_WALK_STEPS.join(" then ")));
    } finally {
      await context.close();
    }
  }
}

async function fillEmptyAnswers(locator, text) {
  for (let i = 0; i < (await locator.count()); i += 1) {
    if ((await locator.nth(i).inputValue()) === "") await locator.nth(i).fill(text);
  }
}

async function pressSealWhenReady(page) {
  await page.locator('[data-seal-button]:not([aria-disabled="true"])').first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.created });
  await page.locator("[data-seal-button]").first().click();
}

/** Remember controls in the order the walk presses them: "Next question", then "Record my answers", then "Break the seal". */
const REMEMBER_CONTROLS = [NEXT_QUESTION, RECORD, BREAK_SEAL];

/**
 * J11 and J12 (spec 21 task 13): seal a short letter on /demo/live, read the
 * backup key from the open Backup_Key_Card (J11) or the Backup_Fallback screen
 * (J12), wait for the 30-second lock, open the Letter_Card link in a fresh
 * browser context, unlock with the key, answer each Remember question, break
 * the seal and wait for [data-receipts]. Fails with the step reached. The key
 * is never printed: every line passes through redactKey.
 */
async function checkLastWalk(browser, ctx, variant) {
  const { id, backupOnly, threshold } = variant;
  const where = `/demo/live ${LAST_WALK_SIZE} then /l/<id>`;
  const requests = { total: 0, letters: 0, openings: 0 };
  const contexts = [];
  let key = "";
  let reached = "open /demo/live";
  const finish = (status, measured) => {
    ctx.add(res(id, where, status, redactKey(measured, key), redactKey(threshold, key)));
    recordTally(ctx, id, requests);
  };
  const counts = () => `requests=${requests.total} letters=${requests.letters} openings=${requests.openings}`;
  const watch = (page) =>
    page.on("request", (req) => {
      requests.total += 1;
      countWalkRequest(requests, req.method(), req.url());
    });

  try {
    const main = await newPage(browser, ctx.origin, LAST_WALK_SIZE, ctx.motion);
    contexts.push(main.context);
    const { page } = main;
    watch(page);
    const r = await page.goto(`${ctx.origin}/demo/live`, { waitUntil: "load" });
    if (!r || r.status() !== 200) throw new Error(`HTTP ${r?.status() ?? "none"}`);

    reached = "write";
    await page.locator('[data-live-step="write"]').first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.open });
    await page.locator("#live-letter").fill(LAST_WALK_LETTER);
    const question = page.locator("[data-question-row]").last().locator("textarea:not([data-answer-input])");
    if ((await question.count()) > 0 && (await question.inputValue()) === "") await question.fill(LAST_WALK_QUESTION);
    await fillEmptyAnswers(page.locator("[data-answer-input]"), LAST_WALK_ANSWER);

    // Fold with a hold on the Fold_Button, as the Press_Test does.
    reached = "fold";
    const fold = page.locator("[data-fold-button]").first();
    await fold.scrollIntoViewIfNeeded();
    const box = await fold.boundingBox();
    if (!box) throw new Error("the Fold_Button has no size on screen");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await sleep(1200);
    await page.mouse.up();

    reached = "press the seal";
    await page.locator("[data-seal-step]").first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.seal });
    if (backupOnly) {
      reached = "backup fallback";
      await page.getByRole("button", { name: FALLBACK_BUTTON, exact: true }).first().click({ timeout: LAST_WALK_LIMITS_MS.seal });
      await page.locator('[data-live-fallback="backup"]').first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.seal });
      key = normaliseKey((await page.locator("[data-live-key]").first().textContent()) ?? "");
      reached = "save the key and seal with it";
      await page.locator('[data-live-fallback="backup"] input[type="checkbox"]').first().check();
      await page.getByRole("button", { name: SEAL_WITH_KEY, exact: true }).first().click();
    } else {
      reached = "simulate control";
      await page.locator("[data-simulate-control] input").first().check();
      reached = "first seal press";
      await pressSealWhenReady(page);
      reached = "second seal press";
      await page.locator('[data-live-step="created"]').first().waitFor({ state: "attached", timeout: LAST_WALK_LIMITS_MS.created });
      await pressSealWhenReady(page);
    }

    reached = "wait step";
    await page.locator("[data-live-countdown]").first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.created });
    if (!backupOnly) {
      reached = "backup key card";
      await page.locator("[data-live-backup-card]").first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.seal });
      key = normaliseKey((await page.locator("[data-live-key]").first().textContent()) ?? "");
    }
    reached = "letter link";
    const linkText = ((await page.locator("[data-live-card-link]").first().textContent()) ?? "").trim();
    const letterUrl = new URL(linkText, ctx.origin);
    if (letterUrl.origin !== ctx.origin) throw new Error("the letter link is not on the checked origin");

    reached = "countdown";
    await page.locator('[data-live-countdown="ready"]').first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.countdown });

    reached = "open the letter link";
    const opened = await newPage(browser, ctx.origin, LAST_WALK_SIZE, ctx.motion);
    contexts.push(opened.context);
    const letter = opened.page;
    watch(letter);
    const lr = await letter.goto(letterUrl.href, { waitUntil: "load" });
    if (!lr || lr.status() !== 200) throw new Error(`letter page HTTP ${lr?.status() ?? "none"}`);

    reached = "unlock with the backup key";
    await letter.locator("#unlock-backup-key").first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.seal });
    await letter.locator("#unlock-backup-key").fill(key);
    await letter.getByRole("button", { name: UNLOCK_WITH_KEY, exact: true }).first().click();

    reached = "remember questions";
    const deadline = Date.now() + LAST_WALK_LIMITS_MS.receipts;
    while (Date.now() < deadline) {
      if (await letter.locator("[data-receipts]").first().isVisible().catch(() => false)) break;
      // The recall answer is a plain textarea (TextAnswerField), not a [data-answer-input].
      await fillEmptyAnswers(letter.locator("textarea"), LAST_WALK_ANSWER);
      let pressed = false;
      for (const name of REMEMBER_CONTROLS) {
        const control = letter.getByRole("button", { name, exact: true }).first();
        if (await control.isVisible().catch(() => false)) {
          await control.click({ timeout: LAST_WALK_LIMITS_MS.seal });
          pressed = true;
          break;
        }
      }
      await sleep(pressed ? 400 : 500);
    }
    reached = "receipts";
    await letter.locator("[data-receipts]").first().waitFor({ state: "visible", timeout: 5_000 });
    const ok = walkCountsOk(requests);
    finish(ok ? "pass" : "fail", ok ? `receipts shown; ${counts()}` : `receipts shown, request count off; ${counts()}`);
  } catch (error) {
    const first = String(error?.message ?? error).split("\n")[0].slice(0, 160);
    finish("fail", `stopped at "${reached}": ${first}; ${counts()}`);
  } finally {
    for (const c of contexts) await c.close().catch(() => {});
  }
}

/**
 * J2 walk: open straight on the recall Stage (spec 10 C1, the persona First_Step),
 * "No answer" on every question, submit, break the seal, the figures button,
 * then close. Calls `atStage` at each Stage start so J5, J6, J7 and J8 run there.
 */
async function personaReveal(page, ctx, key, size, atStage) {
  const route = `/demo/personas/${key}`;
  const where = `${route} ${size}`;
  const fail = (m) => ctx.add(res("J2", where, "fail", m, "close reached, now value and retrieved date per entry"));
  const r = await page.goto(`${ctx.origin}${route}`, { waitUntil: "load" });
  if (!r || r.status() !== 200) return fail(`HTTP ${r?.status() ?? "none"}`);
  if (!(await waitForFirstStage(page))) return fail(`first Stage not reached (data-ceremony=${await stageOf(page)})`);
  await atStage("recall");
  for (let i = 0; i < 25; i += 1) {
    if ((await stageOf(page)) !== "recall") break;
    await page.getByLabel(NO_ANSWER, { exact: true }).first().check();
    const next = page.getByRole("button", { name: NEXT_QUESTION, exact: true });
    if ((await next.count()) > 0 && (await next.first().isVisible())) {
      await next.first().click();
      await sleep(300);
      continue;
    }
    await page.getByRole("button", { name: RECORD, exact: true }).first().click();
    break;
  }
  if (!(await waitForStage(page, ["marks", "seal"]))) return fail(`submit does not reach marks (data-ceremony=${await stageOf(page)})`);
  await atStage("marks");
  await page.getByRole("button", { name: BREAK_SEAL, exact: true }).first().click();
  if (!(await waitForStage(page, ["letter", "figures", "close"]))) return fail(`"${BREAK_SEAL}" does not reach letter`);
  await sleep(2500);
  await atStage("letter");
  if ((await stageOf(page)) === "letter") {
    const hooked = page.locator(FIGURES_HOOK);
    const button = (await hooked.count()) > 0 ? hooked.first() : page.getByRole("button", { name: FIGURES_LABEL }).first();
    await button.click();
  }
  if (!(await waitForStage(page, "close", 30_000))) return fail(`close not reached (data-ceremony=${await stageOf(page)})`);
  await sleep(1000);
  await atStage("close");
  const entries = await page.evaluate(() =>
    [...document.querySelectorAll("[data-figure-entry]")].map((entry) => {
      const now = entry.querySelector('[data-role="now"]');
      const row = now?.closest('[data-receipt-row="now"]') ?? now?.parentElement ?? null;
      return { now: !!now, retrieved: !!row && /retrieved\s+\S/.test(row.textContent ?? "") };
    }),
  );
  const bad = entries.filter((e) => !e.now || !e.retrieved).length;
  ctx.add(res("J2", where, entries.length && !bad ? "pass" : "fail", `entries=${entries.length} withoutNowOrRetrieved=${bad}`, "every entry has a now value and a retrieved date"));
}

/**
 * Q1.2 verdict for production's raw HTML of /. Pure. Fails unless the request
 * answered 200 and the HTML carries data-landing-seal in the first render.
 * `httpStatus` is null when the request itself failed.
 * @returns {{status:"pass"|"fail", measured:string, threshold:string}}
 */
export function compareLandingSeal({ httpStatus, html }) {
  const threshold = LANDING_SEAL_THRESHOLD;
  const fail = (measured) => ({ status: "fail", measured, threshold });
  if (httpStatus === null) return fail("request failed");
  if (httpStatus !== 200) return fail(`HTTP ${httpStatus}`);
  if (typeof html !== "string") return fail("no HTML body");
  if (!html.includes("data-landing-seal")) return fail("data-landing-seal missing from the server-rendered HTML");
  return { status: "pass", measured: "data-landing-seal in server-rendered HTML", threshold };
}

/** Q1.2 (spec 13, issue #438): the Landing_Seal is in the raw HTML of / on production. Fetch only. */
async function checkQ12(ctx) {
  let httpStatus = null;
  let html = null;
  try {
    const r = await fetch(`${ctx.origin}/`, {
      headers: { Accept: "text/html" },
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
      redirect: "error",
    });
    httpStatus = r.status;
    if (r.ok) html = await r.text();
  } catch {
    httpStatus = null;
  }
  const verdict = compareLandingSeal({ httpStatus, html });
  ctx.add(res("Q1.2", "/ server-rendered HTML", verdict.status, verdict.measured, verdict.threshold));
}

// J13 and J14 (spec 21 task 18). Both write to production, so both are on demand.
export const REAL_LETTER = "Journey check: one short line, sealed on /seal for the last walk.";
// A real letter must open at least three months after sealing. 100 days is safely past that.
export const REAL_OPENS_DAYS = 100;
export const README_WALK_SIZES = ["1440x900", "390x844"];
// The README "Quick walk-through for judges" names these three personas. Only the two fuel
// personas have figures, so only they reach the receipts' tamper controls (README step 3).
export const README_WALK_PERSONAS = [
  { key: "us-maya", figures: true },
  { key: "eu-tomas", figures: true },
  { key: "us-priya", figures: false },
];
export const README_WALK_ANSWER = "Journey check answer: a fixed line, typed in the browser.";
const TAMPER_BUTTON = "Try to tamper with it";
const SECOND_LAYER_BUTTON = "Also fix the fingerprint";
const LETTER_LINK_PATH = /^\/l\/([A-Za-z0-9_-]+)$/;

/** The opening date for the real letter: REAL_OPENS_DAYS after `nowMs`, as YYYY-MM-DD (UTC). */
export function realOpensOn(nowMs = Date.now()) {
  return new Date(nowMs + REAL_OPENS_DAYS * 86_400_000).toISOString().slice(0, 10);
}

/** The letter id from a Letter_Card link, or null when the link is not /l/<id>. */
export function letterIdFromLink(href, origin) {
  try {
    const match = LETTER_LINK_PATH.exec(new URL(href, origin).pathname);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/**
 * Saves one step's screenshot under ctx.shotDir and returns its file name. A failed
 * save still returns the name, marked, so the record shows which step had no picture.
 */
async function stepShot(page, ctx, name) {
  const file = `${name}.png`;
  try {
    mkdirSync(ctx.shotDir, { recursive: true });
    await page.screenshot({ path: join(ctx.shotDir, file) });
    return file;
  } catch {
    return `${file} (not saved)`;
  }
}

/**
 * J13 (spec 21 task 18): /seal at LAST_WALK_SIZE. Writes one line and one question,
 * folds the sheet, then seals with "Seal with a backup key instead" and reaches the
 * Keep step. The backup key is never read or printed, and the backup key card is not
 * screenshotted, so no key reaches the screenshot folder.
 */
async function checkRealSeal(browser, ctx) {
  const where = `/seal ${LAST_WALK_SIZE} then Keep`;
  const threshold = "Seal with a backup key instead, then the Keep step (data-live-step=sealed) with a Letter_Card link: one prepare, one seal, no opening request";
  const requests = { total: 0, letters: 0, openings: 0 };
  const counts = () => `requests=${requests.total} letters=${requests.letters} openings=${requests.openings}`;
  const shots = [];
  const contexts = [];
  let reached = "open /seal";
  const finish = (status, measured) => {
    ctx.add(res("J13", where, status, measured, threshold));
    recordTally(ctx, "J13", requests);
  };

  try {
    const { context, page } = await newPage(browser, ctx.origin, LAST_WALK_SIZE, ctx.motion);
    contexts.push(context);
    page.on("request", (req) => {
      requests.total += 1;
      countWalkRequest(requests, req.method(), req.url());
    });
    const r = await page.goto(`${ctx.origin}/seal`, { waitUntil: "load" });
    if (!r || r.status() !== 200) throw new Error(`HTTP ${r?.status() ?? "none"}`);

    reached = "write";
    await page.locator('[data-live-step="write"]').first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.open });
    await page.locator("#live-letter").fill(REAL_LETTER);
    const question = page.locator("[data-question-row]").last().locator("textarea:not([data-answer-input])");
    if ((await question.count()) > 0 && (await question.inputValue()) === "") await question.fill(LAST_WALK_QUESTION);
    await fillEmptyAnswers(page.locator("[data-answer-input]"), LAST_WALK_ANSWER);
    shots.push(await stepShot(page, ctx, `J13-write-${LAST_WALK_SIZE}`));

    reached = "fold";
    const fold = page.locator("[data-fold-button]").first();
    await fold.scrollIntoViewIfNeeded();
    const box = await fold.boundingBox();
    if (!box) throw new Error("the Fold_Button has no size on screen");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await sleep(1200);
    await page.mouse.up();

    reached = "press the seal";
    await page.locator("[data-seal-step]").first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.seal });
    const opensOn = page.locator("#real-opens-on");
    if ((await opensOn.count()) > 0) await opensOn.fill(realOpensOn());
    shots.push(await stepShot(page, ctx, `J13-press-the-seal-${LAST_WALK_SIZE}`));

    reached = "backup fallback";
    await page.getByRole("button", { name: FALLBACK_BUTTON, exact: true }).first().click({ timeout: LAST_WALK_LIMITS_MS.seal });
    await page.locator('[data-live-fallback="backup"]').first().waitFor({ state: "visible", timeout: LAST_WALK_LIMITS_MS.seal });
    reached = "save the key and seal with it";
    await page.locator('[data-live-fallback="backup"] input[type="checkbox"]').first().check();
    await page.getByRole("button", { name: SEAL_WITH_KEY, exact: true }).first().click();

    reached = "keep step";
    await page.locator('[data-live-step="sealed"]').first().waitFor({ state: "attached", timeout: LAST_WALK_LIMITS_MS.created });
    await page.locator("[data-live-link]").first().waitFor({ state: "attached", timeout: LAST_WALK_LIMITS_MS.seal });
    const linkText = ((await page.locator("[data-live-link]").first().textContent()) ?? "").trim();
    const letterId = letterIdFromLink(linkText, ctx.origin);
    if (!letterId) throw new Error("the Keep step shows no /l/<id> link");

    // The Keep step can show the backup key, so it is not screenshotted.
    const ok = requests.letters === WALK_LETTER_POSTS && requests.openings === 0;
    finish(ok ? "pass" : "fail", `keep reached; letter=${letterId}; shots=${shots.join(", ")}; ${counts()}`);
  } catch (error) {
    const first = String(error?.message ?? error).split("\n")[0].slice(0, 160);
    finish("fail", `stopped at "${reached}": ${first}; shots=${shots.join(", ") || "none"}; ${counts()}`);
  } finally {
    for (const c of contexts) await c.close().catch(() => {});
  }
}

/**
 * The persona walk's controls, in the order the README gives them: the recall
 * controls, the seal break, the receipts, then the tamper controls for the figure
 * personas. Each entry is [label, locator].
 */
function readmeControls(page, figures) {
  const byName = (name) => page.getByRole("button", { name, exact: true }).first();
  const controls = [
    [NEXT_QUESTION, byName(NEXT_QUESTION)],
    [RECORD, byName(RECORD)],
    [BREAK_SEAL, byName(BREAK_SEAL)],
    ["See the receipts", page.locator(FIGURES_HOOK).first()],
    ["See the receipts", page.getByRole("button", { name: FIGURES_LABEL }).first()],
  ];
  if (figures) controls.push([TAMPER_BUTTON, byName(TAMPER_BUTTON)], [SECOND_LAYER_BUTTON, byName(SECOND_LAYER_BUTTON)]);
  return controls;
}

/**
 * Walks one persona as the README describes it. Each time the Ceremony reaches a new
 * Stage it saves one screenshot, and it presses the first visible control in README
 * order. Returns the Stages seen, the labels pressed and the screenshot names.
 */
async function walkReadmePersona(page, ctx, { key, figures }, size) {
  const stages = [];
  const pressed = [];
  const shots = [];
  let lastStage = null;
  let idleAtClose = 0;
  for (let i = 0; i < 40; i += 1) {
    await sleep(400);
    const stage = await stageOf(page);
    if (stage && stage !== lastStage) {
      // The reader reads the letter before the receipts button is pressed.
      if (stage === "letter") await sleep(1500);
      stages.push(stage);
      shots.push(await stepShot(page, ctx, `J14-${key}-${size}-${String(stages.length).padStart(2, "0")}-${stage}`));
      lastStage = stage;
    }
    if (stage === "recall") await fillEmptyAnswers(page.locator("textarea"), README_WALK_ANSWER);
    let clicked = false;
    for (const [label, locator] of readmeControls(page, figures)) {
      if (await locator.isVisible().catch(() => false)) {
        await locator.click({ timeout: LAST_WALK_LIMITS_MS.seal });
        pressed.push(label);
        clicked = true;
        break;
      }
    }
    // The tamper controls appear a moment after the close Stage, so the walk
    // stops only after several idle polls there (about 2 s).
    idleAtClose = !clicked && stage === "close" ? idleAtClose + 1 : 0;
    if (idleAtClose >= 5) break;
  }
  return { stages, pressed, shots };
}

/**
 * J14 (spec 21 task 18): the README "Quick walk-through for judges" for each persona in
 * README_WALK_PERSONAS at each README_WALK_SIZES. A walk passes when it reaches the
 * close Stage, presses both tamper controls for a figure persona, and stores exactly
 * one opening request.
 */
async function checkReadmeWalk(browser, ctx) {
  for (const persona of README_WALK_PERSONAS) {
    for (const size of README_WALK_SIZES) {
      const where = `/demo/personas/${persona.key} ${size}`;
      const threshold = persona.figures
        ? "README walk: recall, record, break the seal, see the receipts, both tamper controls, close reached, one opening request"
        : "README walk: recall, record, break the seal, letter, close reached, one opening request";
      const requests = { total: 0, letters: 0, openings: 0 };
      const { context, page } = await newPage(browser, ctx.origin, size, ctx.motion);
      page.on("request", (req) => {
        requests.total += 1;
        countWalkRequest(requests, req.method(), req.url());
      });
      try {
        const r = await page.goto(`${ctx.origin}/demo/personas/${persona.key}`, { waitUntil: "load" });
        if (!r || r.status() !== 200) throw new Error(`HTTP ${r?.status() ?? "none"}`);
        if (!(await waitForFirstStage(page))) throw new Error(`first Stage not reached (data-ceremony=${await stageOf(page)})`);
        const walk = await walkReadmePersona(page, ctx, persona, size);
        const reachedClose = walk.stages.includes("close");
        const tampered = !persona.figures || (walk.pressed.includes(TAMPER_BUTTON) && walk.pressed.includes(SECOND_LAYER_BUTTON));
        const ok = reachedClose && tampered && requests.openings === WALK_OPENING_POSTS;
        const measured = `stages=${walk.stages.join(">") || "none"}; pressed=${walk.pressed.join(" | ") || "none"}; shots=${walk.shots.join(", ") || "none"}; requests=${requests.total} openings=${requests.openings}`;
        ctx.add(res("J14", where, ok ? "pass" : "fail", measured, threshold));
      } catch (error) {
        const first = String(error?.message ?? error).split("\n")[0].slice(0, 160);
        ctx.add(res("J14", where, "fail", `walk error: ${first}; requests=${requests.total} openings=${requests.openings}`, threshold));
      } finally {
        recordTally(ctx, "J14", requests);
        await context.close();
      }
    }
  }
}

/**
 * Screenshot of / at 1440x900 with JavaScript disabled, saved under ctx.shotDir. It is
 * evidence, not a gate: a failure prints a note and never fails the run. Runs only
 * with the page sweep, and only unless --no-js-shot is given.
 */
async function jsOffShot(browser, ctx) {
  const where = `/ ${LAST_WALK_SIZE} javaScriptEnabled=false`;
  const threshold = "screenshot saved from the server-rendered page";
  let context;
  try {
    const made = await newPage(browser, ctx.origin, LAST_WALK_SIZE, ctx.motion, false);
    context = made.context;
    const r = await made.page.goto(`${ctx.origin}/`, { waitUntil: "load" });
    if (!r || r.status() !== 200) throw new Error(`HTTP ${r?.status() ?? "none"}`);
    mkdirSync(ctx.shotDir, { recursive: true });
    const file = `js-off-${LAST_WALK_SIZE}.png`;
    await made.page.screenshot({ path: join(ctx.shotDir, file) });
    ctx.add(res("JS-off", where, "note", `shot=${file}`, threshold));
  } catch (error) {
    ctx.add(res("JS-off", where, "note", `screenshot not taken: ${String(error?.message ?? error).split("\n")[0]}`, threshold));
  } finally {
    await context?.close().catch(() => {});
  }
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    console.error(`journey-check: ${error.message}`);
    return 2;
  }
  const startedAt = Date.now();
  const runAtIso = new Date(startedAt).toISOString();
  const wanted = new Set(opts.require);
  const doReveal = wanted.has("J2") && revealRun(env.GITHUB_EVENT_NAME, startedAt, opts.reveal);
  const results = [];
  const ctx = {
    origin: new URL(opts.url).origin,
    shotDir: env.JOURNEY_SHOT_DIR || join(tmpdir(), "revenant-journey-check"),
    motion: opts.reducedMotion ? "reduce" : "no-preference",
    tally: [],
    wants: (id) => wanted.has(id),
    add: (r) => {
      results.push(r);
      console.log(formatLine(r));
    },
  };
  console.log(`Revenant journey check: ${ctx.origin} at ${runAtIso}. Checks: ${[...wanted].join(",")}. J2 this run: ${doReveal ? "yes" : "no (OD8)"}`);

  if (wanted.has("J1")) await checkJ1(ctx);
  if (wanted.has("J4")) await checkJ4(ctx);
  if (wanted.has("J10")) await checkJ10(ctx);
  if (wanted.has("Q1.2")) await checkQ12(ctx);

  const browserChecks = ["J2", "J3", "J5", "J6", "J7", "J8", "J9", "J11", "J12", "J13", "J14"].some((id) => wanted.has(id));
  if (browserChecks) {
    const executablePath = opts.chromium ?? env.CHROMIUM_PATH ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);
    let chromium;
    let browser;
    try {
      ({ chromium } = await import("playwright-core"));
      browser = await chromium.launch({ executablePath, headless: true });
    } catch (error) {
      console.error(`journey-check: could not start the browser: ${String(error?.message ?? error).split("\n")[0]}`);
      return 2;
    }
    try {
      const plain = ["/", "/demo", "/demo/live", "/how-it-is-sealed"];
      // The page sweep (J5, J6, J7, J8 on every page and persona Stage) runs only when a
      // check that needs it is named, so a run of J9, J11 or J12 alone opens no other pages.
      const sweep = ["J2", "J3", "J5", "J6", "J7", "J8"].some((id) => wanted.has(id));
      for (const size of sweep ? EVIDENCE_SIZES : []) {
        for (const route of plain) {
          const { context, page } = await newPage(browser, ctx.origin, size, ctx.motion);
          try {
            const r = await page.goto(`${ctx.origin}${route}`, { waitUntil: "load" });
            if (!r || r.status() !== 200) {
              ctx.add(res("J5", `${route} ${size}`, "fail", `HTTP ${r?.status() ?? "none"}`, "200"));
              continue;
            }
            await sleep(500);
            if (wanted.has("J5")) {
              const w = await scrollWidth(page);
              ctx.add(res("J5", `${route} ${size}`, w.sw <= w.cw ? "pass" : "fail", `scrollWidth=${w.sw} clientWidth=${w.cw}`, "scrollWidth<=clientWidth"));
            }
            const phoneRoute = route === "/" || route === "/demo/live";
            await pageChecks(page, ctx, `${route} ${size}`, route, phoneRoute ? size : null);
            if (route === "/demo/live" && size === "1366x800" && wanted.has("J3")) await checkJ3(page, ctx);
          } catch (error) {
            ctx.add(res("J5", `${route} ${size}`, "fail", `page error: ${String(error?.message ?? error).split("\n")[0]}`, "page opens"));
          } finally {
            await context.close();
          }
        }
        // The persona pages' first Stage, at every size (J5), and J6 at the
        // Phone_Sizes unless this run walks the persona (J2 runs J6 per Stage).
        for (const key of PERSONAS) {
          const route = `/demo/personas/${key}`;
          if (doReveal && size === REVEAL_SIZE) continue;
          const { context, page } = await newPage(browser, ctx.origin, size, ctx.motion);
          try {
            const r = await page.goto(`${ctx.origin}${route}`, { waitUntil: "load" });
            if (!r || r.status() !== 200 || !(await waitForFirstStage(page))) {
              ctx.add(res("J5", `${route} ${size}`, "fail", `HTTP ${r?.status() ?? "none"} stage=${await stageOf(page)}`, "first Stage reached"));
              continue;
            }
            await sleep(2600);
            const stage = await stageOf(page);
            if (wanted.has("J5")) {
              const w = await scrollWidth(page);
              ctx.add(res("J5", `${route} ${stage} ${size}`, w.sw <= w.cw ? "pass" : "fail", `scrollWidth=${w.sw} clientWidth=${w.cw}`, "scrollWidth<=clientWidth"));
            }
            await pageChecks(page, ctx, `${route} ${stage} ${size}`, route, size);
          } catch (error) {
            ctx.add(res("J5", `${route} ${size}`, "fail", `page error: ${String(error?.message ?? error).split("\n")[0]}`, "page opens"));
          } finally {
            await context.close();
          }
        }
      }
      if (sweep && !opts.noJsShot) await jsOffShot(browser, ctx);
      if (doReveal) {
        for (const key of PERSONAS) {
          const route = `/demo/personas/${key}`;
          const { context, page } = await newPage(browser, ctx.origin, REVEAL_SIZE, ctx.motion);
          const requests = { total: 0, letters: 0, openings: 0 };
          page.on("request", (req) => {
            requests.total += 1;
            countWalkRequest(requests, req.method(), req.url());
          });
          try {
            await personaReveal(page, ctx, key, REVEAL_SIZE, async (stage) => {
              await sleep(stage === "recall" ? 2600 : 800);
              if (stage === "recall") {
                const w = await scrollWidth(page);
                if (wanted.has("J5")) ctx.add(res("J5", `${route} ${stage} ${REVEAL_SIZE}`, w.sw <= w.cw ? "pass" : "fail", `scrollWidth=${w.sw} clientWidth=${w.cw}`, "scrollWidth<=clientWidth"));
              }
              await pageChecks(page, ctx, `${route} ${stage} ${REVEAL_SIZE}`, route, REVEAL_SIZE);
            });
          } catch (error) {
            ctx.add(res("J2", `${route} ${REVEAL_SIZE}`, "fail", `walk error: ${String(error?.message ?? error).split("\n")[0]}`, "close reached"));
          } finally {
            recordTally(ctx, "J2", requests);
            await context.close();
          }
        }
      }
      if (wanted.has("J9")) await checkLiveWalk(browser, ctx);
      for (const variant of LAST_WALK_VARIANTS) {
        if (wanted.has(variant.id)) await checkLastWalk(browser, ctx, variant);
      }
      if (wanted.has("J13")) await checkRealSeal(browser, ctx);
      if (wanted.has("J14")) await checkReadmeWalk(browser, ctx);
    } finally {
      await browser.close();
    }
  }

  const failed = results.filter((r) => r.status === "fail").length;
  console.log(`\nChecks: ${results.length}. Failed: ${failed}. Notes: ${results.filter((r) => r.status === "note").length}.`);
  for (const entry of ctx.tally) console.log(tallyLine(entry.section, entry));
  let issueCode = 0;
  if (opts.issue) issueCode = await manageIssue(results, runAtIso, env);
  return failed || issueCode ? 1 : 0;
}

/** Applies planJourneyIssue through the GitHub REST API. Returns 1 on an API error. */
async function manageIssue(results, runAtIso, env) {
  const token = env.GITHUB_TOKEN;
  const repo = env.GITHUB_REPOSITORY;
  if (!token || !repo) {
    console.error("journey-check: GITHUB_TOKEN and GITHUB_REPOSITORY must be set (or pass --no-issue)");
    return 1;
  }
  const gh = async (method, path, payload) => {
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(payload === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    return r;
  };
  try {
    const label = await gh("POST", "/labels", { name: LABEL, color: "b60205", description: "Journey check: a production judge-journey check failed" });
    if (!label.ok && label.status !== 422) throw Object.assign(new Error("github"), { status: label.status });
    const list = await gh("GET", `/issues?state=open&labels=${encodeURIComponent(LABEL)}&per_page=100`);
    if (!list.ok) throw Object.assign(new Error("github"), { status: list.status });
    const open = (await list.json()).filter((i) => !i.pull_request).sort((a, b) => a.number - b.number)[0] ?? null;
    const plan = planJourneyIssue(results, open, runAtIso);
    console.log(`journey-check action: ${plan.action}`);
    const ensure = async (p) => {
      const r = await p;
      if (!r.ok) throw Object.assign(new Error("github"), { status: r.status });
    };
    if (plan.action === "open") {
      await ensure(gh("POST", "/issues", { title: plan.title, body: plan.body, labels: plan.labels, assignees: plan.assignees }));
    } else if (plan.action === "comment") {
      await ensure(gh("POST", `/issues/${plan.issue}/comments`, { body: plan.body }));
    } else if (plan.action === "close") {
      await ensure(gh("POST", `/issues/${plan.issue}/comments`, { body: plan.body }));
      await ensure(gh("PATCH", `/issues/${plan.issue}`, { state: "closed", state_reason: "completed" }));
    }
    return 0;
  } catch (error) {
    console.error(`journey-check: GitHub API error (${error?.status ? `HTTP ${error.status}` : "network error"})`);
    return 1;
  }
}

const isEntry = (() => {
  try {
    return process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
  } catch {
    return false;
  }
})();

if (isEntry) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(`journey-check: ${error?.stack ?? error}`);
      process.exitCode = 2;
    },
  );
}
