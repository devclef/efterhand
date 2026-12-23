#!/usr/bin/env node
// Efterhand Journey_Check (spec 09 design.md "A6. The Journey_Check"; narrowed to
// the real pages in issue #39). Owner-only: tools/** is not an agent path.
//
// A scheduled GitHub Actions job runs this script against production. It opens
// the real pages in headless Chromium and only reads them: it never seals a
// letter, never records an opening and never posts to a sealing route. It walks
// three pages, and only these: /, /seal and a still-sealed /l/<id>.
//   /          the landing page.
//   /seal      the Write step, loaded and shown. The seal is never pressed and
//              nothing is posted to /api/letters.
//   /l/<id>    a letter that is still sealed: the countdown, nothing else. The id
//              is an existing still-sealed letter's, given with --sealed-letter or
//              JOURNEY_SEALED_LETTER_ID. Without one the walk is skipped with a note.
// It fails the run when any of these is false:
//   J1 figures-api      every series in /api/figures has a non-null figure. Fetch only.
//   J3 seal-picker      /seal offers at least one enabled figure row at 1366x800.
//   J4 assets           /icon.svg and /opengraph-image answer HTTP 200. Fetch only.
//   J5 scroll-width     /, /seal and the still-sealed /l/<id>: no sideways scroll at
//                       the five Evidence_Sizes.
//   J6 phone            PH1 to PH7 at 390x844 and 360x640 on / and /seal
//                       (runPhoneChecks from layout-check.mjs).
//   J7 retired-phrases  no Retired_Phrase in the rendered HTML of any page opened.
//   J8 fonts            FONT1 on every page opened (runFontCheck).
//   J9 seal-write       /seal at 1440x900 and 390x844 shows the Write step
//                       (data-live-step="write"): no sideways scroll, one
//                       Motion_Control and no console error. Nothing is typed or pressed.
//   J15 still-sealed    GET /api/letters/<id> answers 200 with status "sealed", and
//                       /l/<id> at 1440x900 and 390x844 reaches the sealed Stage
//                       (data-ceremony="sealed").
//   Q1.2 landing-seal   GET / answers 200 and its raw server-rendered HTML contains
//                       [data-landing-seal]. Fetch only.
//   NOPOST              the browser aborted no non-GET request to /api/letters or
//                       /api/openings. Always on: a walk that tries to seal fails here.
// Checks J2, J10, J11, J12 and J13 walked the demos or sealed letters on
// production. They are gone (issue #39); naming one in --require prints a note.
// A phone or font check whose element isn't on production yet prints a note, not a FAIL.
// When /seal shows no sealing flow (realSealing is off on that build), the /seal rows print a
// note, not a FAIL: there is nothing on the page to measure.
//
// Then it keeps one Journey_Issue (label journey:failure, assigned to devclef)
// in step: a failing run opens it or comments on it; a passing run with it open
// comments and closes it.
//
// Network: requests go only to --url and api.github.com. The browser aborts any
// request to another origin. GITHUB_TOKEN is used only for api.github.com; no app
// secret is read. Output never prints the token.
//
// Line format: <PASS|FAIL|note> <id> <page-or-size> <measured> threshold=<...>
//
// Usage:
//   node tools/qa/journey-check.mjs --url "$PRODUCTION_URL" \
//     --chromium /usr/bin/google-chrome --sealed-letter <id>
// Options:
//   --url <origin>          Required. The origin to check. There is no default
//                           and no environment fallback.
//   --chromium <path>       Browser binary. Default $CHROMIUM_PATH, then /usr/bin/chromium.
//   --require <ids>         Checks to run. Default all of ALL_CHECKS.
//   --sealed-letter <id>    An existing still-sealed letter for J15 and J5. Default
//                           $JOURNEY_SEALED_LETTER_ID. Without either, J15 is skipped.
//   JOURNEY_SHOT_DIR        Where the JavaScript-disabled screenshot is saved. Default:
//                           a folder under the OS temp directory, outside the repository.
//   --no-issue              Print results only; do not touch GitHub.
//   --reduced-motion        Emulate prefers-reduced-motion: reduce in every browser context.
//   --no-js-shot            Skip the JavaScript-disabled screenshot of /.
// Exit: 0 every check passed, 1 a check failed or the GitHub step failed,
// 2 the check could not start.

import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { runFontCheck, runPhoneChecks } from "./layout-check.mjs";

export const ALL_CHECKS = ["J1", "J3", "J4", "J5", "J6", "J7", "J8", "J9", "J15", "Q1.2"];
// Checks that walked the demos or sealed letters on production (issue #39).
export const RETIRED_CHECKS = ["J2", "J10", "J11", "J12", "J13"];
export const SEAL_PATH = "/seal";
export const PLAIN_ROUTES = ["/", SEAL_PATH];
export const PHONE_ROUTES = ["/", SEAL_PATH];
export const SEALED_LETTER_ENV = "JOURNEY_SEALED_LETTER_ID";
export const LETTER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
export const LANDING_SEAL_THRESHOLD = "HTTP 200 and [data-landing-seal] in the server-rendered HTML of /";
export const STILL_SEALED_THRESHOLD = 'HTTP 200 and status "sealed"';
export const SEAL_WALK_SIZES = ["1440x900", "390x844"];
export const MOTION_CONTROL_SELECTOR = 'button[aria-label*="motion" i]';
export const EVIDENCE_SIZES = ["2560x1440", "1366x800", "1280x800", "390x844", "360x640"];
export const PHONE_SIZES = ["390x844", "360x640"];
export const SHOT_SIZE = "1440x900";
export const LABEL = "journey:failure";
export const TITLE = "Journey check: failure";
export const ASSIGNEE = "devclef";
// The routes a walk may never post to: preparing or sealing a letter, or recording an opening.
export const SEALING_ROUTES = ["/api/letters", "/api/openings"];
export const USAGE = "Usage: node tools/qa/journey-check.mjs --url <origin> [--chromium <path>] [--require <ids>] [--sealed-letter <id>] [--no-issue] [--reduced-motion] [--no-js-shot]";
const PAGE_TIMEOUT_MS = 30_000;
const STAGE_TIMEOUT_MS = 20_000;

// The same patterns as src/test/retired-phrases.test.ts (spec 09 task 9, F8).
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
 * Whether a request would prepare or seal a letter or record an opening: any method
 * but GET or HEAD to a path under SEALING_ROUTES. Pure. The browser aborts these.
 */
export function isSealingRequest(method, url) {
  if (method === "GET" || method === "HEAD") return false;
  let path;
  try {
    path = new URL(url).pathname;
  } catch {
    return false;
  }
  return SEALING_ROUTES.some((route) => path === route || path.startsWith(`${route}/`));
}

/**
 * The note for /seal when it shows no sealing flow (realSealing is off on that build), or null when
 * the flow is there. Pure. A 404, or a 200 page with no [data-seal-mode] root, is no sealing flow.
 * `sealMode` is that root's attribute value, or null when the page has none.
 */
export function noSealingFlowNote({ httpStatus, sealMode }) {
  if (httpStatus === 404) return `${SEAL_PATH} answered HTTP 404: this build shows no sealing flow (realSealing is off); not measured`;
  if (httpStatus === 200 && !sealMode) return `${SEAL_PATH} shows no sealing flow (no [data-seal-mode]; realSealing is off); not measured`;
  return null;
}

/** The [data-seal-mode] value on a loaded page, or null. */
async function sealModeOf(page) {
  return page.evaluate(() => document.querySelector("[data-seal-mode]")?.getAttribute("data-seal-mode") ?? null).catch(() => null);
}

/**
 * J9 verdict for the Write step of /seal. Pure. Fails when the page is not on the
 * expected step, when the document scrolls sideways, when the Motion_Control
 * count is not 1, or when the console logged an error.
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
 * J15 verdict for GET /api/letters/<id>. Pure. The letter must answer 200 with
 * status "sealed". `httpStatus` is null when the request itself failed.
 * @returns {{status:"pass"|"fail", measured:string, threshold:string}}
 */
export function compareStillSealed({ httpStatus, body }) {
  const threshold = STILL_SEALED_THRESHOLD;
  const fail = (measured) => ({ status: "fail", measured, threshold });
  if (httpStatus === null) return fail("request failed");
  if (httpStatus !== 200) return fail(`HTTP ${httpStatus}`);
  const status = body && typeof body === "object" ? body.status : undefined;
  if (status !== "sealed") return fail(`status="${status ?? "none"}", need "sealed"`);
  return { status: "pass", measured: 'status="sealed"', threshold };
}

/**
 * Q1.2 verdict for the raw HTML of /. Pure. Fails unless the request answered 200
 * and the HTML carries data-landing-seal in the first render.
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

/** The still-sealed letter id to walk: the flag, else the environment value, else null. Throws on a malformed id. */
export function sealedLetterId(flag, env = {}) {
  const raw = flag ?? env[SEALED_LETTER_ENV] ?? "";
  const id = String(raw).trim();
  if (id === "") return null;
  if (!LETTER_ID_PATTERN.test(id)) throw new Error("the still-sealed letter id may hold only letters, digits, _ and -");
  return id;
}

export function parseArgs(argv) {
  const opts = {
    url: null,
    chromium: null,
    require: [...ALL_CHECKS],
    sealedLetter: null,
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
    else if (arg === "--sealed-letter") opts.sealedLetter = sealedLetterId(take());
    else if (arg === "--no-issue") opts.issue = false;
    else if (arg === "--reduced-motion") opts.reducedMotion = true;
    else if (arg === "--no-js-shot") opts.noJsShot = true;
    else throw new Error(`unknown option ${arg}`);
  }
  if (!opts.url) throw new Error(`--url is required. ${USAGE}`);
  let parsed;
  try {
    parsed = new URL(opts.url);
  } catch {
    throw new Error(`--url must be an http or https origin. ${USAGE}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error(`--url must be an http or https origin. ${USAGE}`);
  return opts;
}

/**
 * A page whose requests to any origin but ctx.origin are aborted, and whose sealing
 * requests (isSealingRequest) are aborted and recorded in ctx.blocked. `motion` is the
 * prefers-reduced-motion emulation; `javaScript` false disables JavaScript.
 */
async function newPage(browser, ctx, size, javaScript = true) {
  const [width, height] = parseSize(size);
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: ctx.motion,
    javaScriptEnabled: javaScript,
  });
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith("data:") || url.startsWith("blob:")) return route.continue();
    if (new URL(url).origin !== ctx.origin) return route.abort();
    if (isSealingRequest(request.method(), url)) {
      ctx.blocked.push(`${request.method()} ${new URL(url).pathname}`);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(PAGE_TIMEOUT_MS);
  return { context, page };
}

const stageOf = (page) =>
  page.evaluate(() => document.querySelector("[data-ceremony]")?.getAttribute("data-ceremony") ?? null);

async function waitForStage(page, name, timeout = STAGE_TIMEOUT_MS) {
  try {
    await page.waitForFunction(
      (n) => document.querySelector("[data-ceremony]")?.getAttribute("data-ceremony") === n,
      name,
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
    // Text a reader typed (spec 10 S2.2) is never checked.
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

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];

async function getJson(ctx, path) {
  const r = await fetch(`${ctx.origin}${path}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), redirect: "error" });
  return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null };
}

async function checkJ1(ctx) {
  let got;
  try {
    got = await getJson(ctx, "/api/figures");
  } catch (error) {
    return ctx.add(res("J1", "/api/figures", "fail", `request failed (${error?.name ?? "error"})`, "200 and every figure non-null"));
  }
  if (got.status !== 200) return ctx.add(res("J1", "/api/figures", "fail", `HTTP ${got.status}`, "200 and every figure non-null"));
  const series = Array.isArray(got.body?.series) ? got.body.series : [];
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

/** Q1.2 (spec 13): the Landing_Seal is in the raw HTML of /. Fetch only. */
async function checkQ12(ctx) {
  let httpStatus = null;
  let html = null;
  try {
    const r = await fetch(`${ctx.origin}/`, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), redirect: "error" });
    httpStatus = r.status;
    if (r.ok) html = await r.text();
  } catch {
    httpStatus = null;
  }
  const verdict = compareLandingSeal({ httpStatus, html });
  ctx.add(res("Q1.2", "/ server-rendered HTML", verdict.status, verdict.measured, verdict.threshold));
}

// The Figure_Rows of the Write step's receipt card. A row past the limit is `aria-disabled`.
const J3_ROW = '[data-receipt-view="public"] [data-figure-row]:not([aria-disabled="true"])';

async function checkJ3(page, ctx) {
  await page.locator(J3_ROW).first().waitFor({ state: "attached", timeout: STAGE_TIMEOUT_MS }).catch(() => {});
  const enabled = await page.locator(J3_ROW).count();
  ctx.add(res("J3", SEAL_PATH, enabled > 0 ? "pass" : "fail", `enabled=${enabled}`, ">=1"));
}

/**
 * J9: opens /seal at each SEAL_WALK_SIZES and checks the Write step as it loads.
 * It types nothing and presses nothing, so no draft leaves the browser and the seal
 * is never pressed.
 */
async function checkSealWrite(browser, ctx) {
  for (const size of SEAL_WALK_SIZES) {
    const { context, page } = await newPage(browser, ctx, size);
    const errors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (error) => errors.push(firstLine(error)));
    try {
      const r = await page.goto(`${ctx.origin}${SEAL_PATH}`, { waitUntil: "load" });
      const off = noSealingFlowNote({ httpStatus: r?.status() ?? null, sealMode: r?.status() === 200 ? await sealModeOf(page) : null });
      if (off) {
        ctx.add(res("J9", `${SEAL_PATH} ${size}`, "note", off, "the Write step shows"));
        continue;
      }
      if (!r || r.status() !== 200) {
        ctx.add(res("J9", `${SEAL_PATH} ${size}`, "fail", `HTTP ${r?.status() ?? "none"}`, "200"));
        continue;
      }
      await page.locator('[data-live-step="write"]').first().waitFor({ timeout: STAGE_TIMEOUT_MS }).catch(() => {});
      const snap = await page.evaluate((motion) => ({
        step: document.querySelector("[data-live-step]")?.getAttribute("data-live-step") ?? null,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        motionCount: document.querySelectorAll(motion).length,
      }), MOTION_CONTROL_SELECTOR);
      const verdict = evaluateLiveStep({ expected: "write", ...snap, consoleErrors: errors.splice(0) });
      ctx.add(res("J9", `${SEAL_PATH} ${size} write`, verdict.status, verdict.measured, verdict.threshold));
    } catch (error) {
      ctx.add(res("J9", `${SEAL_PATH} ${size}`, "fail", `walk error: ${firstLine(error)}`, "the Write step shows"));
    } finally {
      await context.close();
    }
  }
}

/**
 * J15: the still-sealed letter. GET /api/letters/<id> must say "sealed", and /l/<id>
 * must reach the sealed Stage at each SEAL_WALK_SIZES. Reads only.
 */
async function checkStillSealed(browser, ctx) {
  const id = ctx.sealedLetter;
  const apiWhere = `/api/letters/<id>`;
  let got = { status: null, body: null };
  try {
    got = await getJson(ctx, `/api/letters/${encodeURIComponent(id)}`);
  } catch {
    got = { status: null, body: null };
  }
  const verdict = compareStillSealed({ httpStatus: got.status, body: got.body });
  ctx.add(res("J15", apiWhere, verdict.status, verdict.measured, verdict.threshold));
  for (const size of SEAL_WALK_SIZES) {
    const where = `/l/<id> ${size}`;
    const { context, page } = await newPage(browser, ctx, size);
    try {
      const r = await page.goto(`${ctx.origin}/l/${encodeURIComponent(id)}`, { waitUntil: "load" });
      const reached = r?.status() === 200 && (await waitForStage(page, "sealed"));
      ctx.add(res("J15", where, reached ? "pass" : "fail", `HTTP ${r?.status() ?? "none"} stage=${await stageOf(page)}`, 'HTTP 200 and data-ceremony="sealed"'));
    } catch (error) {
      ctx.add(res("J15", where, "fail", `page error: ${firstLine(error)}`, 'data-ceremony="sealed"'));
    } finally {
      await context.close();
    }
  }
}

/**
 * Screenshot of / at SHOT_SIZE with JavaScript disabled, saved under ctx.shotDir. It is
 * evidence, not a gate: a failure prints a note and never fails the run.
 */
async function jsOffShot(browser, ctx) {
  const where = `/ ${SHOT_SIZE} javaScriptEnabled=false`;
  const threshold = "screenshot saved from the server-rendered page";
  let context;
  try {
    const made = await newPage(browser, ctx, SHOT_SIZE, false);
    context = made.context;
    const r = await made.page.goto(`${ctx.origin}/`, { waitUntil: "load" });
    if (!r || r.status() !== 200) throw new Error(`HTTP ${r?.status() ?? "none"}`);
    mkdirSync(ctx.shotDir, { recursive: true });
    const file = `js-off-${SHOT_SIZE}.png`;
    await made.page.screenshot({ path: join(ctx.shotDir, file) });
    ctx.add(res("JS-off", where, "note", `shot=${file}`, threshold));
  } catch (error) {
    ctx.add(res("JS-off", where, "note", `screenshot not taken: ${firstLine(error)}`, threshold));
  } finally {
    await context?.close().catch(() => {});
  }
}

/** The routes the page sweep opens: the plain routes, and the still-sealed letter when one is given. */
export function sweepRoutes(sealedLetter) {
  return sealedLetter ? [...PLAIN_ROUTES, `/l/${encodeURIComponent(sealedLetter)}`] : [...PLAIN_ROUTES];
}

async function sweep(browser, ctx) {
  for (const size of EVIDENCE_SIZES) {
    for (const route of sweepRoutes(ctx.sealedLetter)) {
      const letter = route.startsWith("/l/");
      const label = letter ? "/l/<id>" : route;
      const { context, page } = await newPage(browser, ctx, size);
      try {
        const r = await page.goto(`${ctx.origin}${route}`, { waitUntil: "load" });
        if (route === SEAL_PATH && r?.status() === 404) {
          ctx.add(res("J5", `${label} ${size}`, "note", noSealingFlowNote({ httpStatus: 404, sealMode: null }), "200"));
          continue;
        }
        if (!r || r.status() !== 200 || (letter && !(await waitForStage(page, "sealed")))) {
          ctx.add(res("J5", `${label} ${size}`, "fail", `HTTP ${r?.status() ?? "none"}`, letter ? 'HTTP 200 and data-ceremony="sealed"' : "200"));
          continue;
        }
        await sleep(500);
        if (ctx.wants("J5")) {
          const w = await scrollWidth(page);
          ctx.add(res("J5", `${label} ${size}`, w.sw <= w.cw ? "pass" : "fail", `scrollWidth=${w.sw} clientWidth=${w.cw}`, "scrollWidth<=clientWidth"));
        }
        await pageChecks(page, ctx, `${label} ${size}`, route, PHONE_ROUTES.includes(route) ? size : null);
        if (route === SEAL_PATH && size === "1366x800" && ctx.wants("J3")) {
          const off = noSealingFlowNote({ httpStatus: 200, sealMode: await sealModeOf(page) });
          if (off) ctx.add(res("J3", SEAL_PATH, "note", off, ">=1"));
          else await checkJ3(page, ctx);
        }
      } catch (error) {
        ctx.add(res("J5", `${label} ${size}`, "fail", `page error: ${firstLine(error)}`, "page opens"));
      } finally {
        await context.close();
      }
    }
  }
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  let opts;
  let sealedLetter;
  try {
    opts = parseArgs(argv);
    sealedLetter = opts.sealedLetter ?? sealedLetterId(undefined, env);
  } catch (error) {
    console.error(`journey-check: ${error.message}`);
    return 2;
  }
  const startedAt = Date.now();
  const runAtIso = new Date(startedAt).toISOString();
  const wanted = new Set(opts.require);
  const results = [];
  const ctx = {
    origin: new URL(opts.url).origin,
    shotDir: env.JOURNEY_SHOT_DIR || join(tmpdir(), "efterhand-journey-check"),
    motion: opts.reducedMotion ? "reduce" : "no-preference",
    sealedLetter,
    blocked: [],
    wants: (id) => wanted.has(id),
    add: (r) => {
      results.push(r);
      console.log(formatLine(r));
    },
  };
  console.log(`Efterhand journey check: ${ctx.origin} at ${runAtIso}. Checks: ${[...wanted].join(",")}. Still-sealed letter: ${sealedLetter ? "given" : "none"}`);

  for (const id of RETIRED_CHECKS) {
    if (wanted.has(id)) ctx.add(res(id, "-", "note", "removed with the demos (issue #39); not run", "-"));
  }
  if (wanted.has("J1")) await checkJ1(ctx);
  if (wanted.has("J4")) await checkJ4(ctx);
  if (wanted.has("Q1.2")) await checkQ12(ctx);
  if (wanted.has("J15") && !sealedLetter) {
    ctx.add(res("J15", "/l/<id>", "note", `skipped: no still-sealed letter id given (pass --sealed-letter <id> or set ${SEALED_LETTER_ENV})`, STILL_SEALED_THRESHOLD));
  }

  const sweepWanted = ["J3", "J5", "J6", "J7", "J8"].some((id) => wanted.has(id));
  const browserChecks = sweepWanted || wanted.has("J9") || (wanted.has("J15") && sealedLetter);
  if (browserChecks) {
    const executablePath = opts.chromium ?? env.CHROMIUM_PATH ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);
    let browser;
    try {
      const { chromium } = await import("playwright-core");
      browser = await chromium.launch({ executablePath, headless: true });
    } catch (error) {
      console.error(`journey-check: could not start the browser: ${firstLine(error)}`);
      return 2;
    }
    try {
      if (sweepWanted) await sweep(browser, ctx);
      if (sweepWanted && !opts.noJsShot) await jsOffShot(browser, ctx);
      if (wanted.has("J9")) await checkSealWrite(browser, ctx);
      if (wanted.has("J15") && sealedLetter) await checkStillSealed(browser, ctx);
    } finally {
      await browser.close();
    }
    const blocked = ctx.blocked.length ? `aborted ${ctx.blocked.length}: ${[...new Set(ctx.blocked)].join(", ")}` : "aborted 0";
    ctx.add(res("NOPOST", "every page opened", ctx.blocked.length ? "fail" : "pass", blocked, `no non-GET request to ${SEALING_ROUTES.join(" or ")}`));
  }

  const failed = results.filter((r) => r.status === "fail").length;
  console.log(`\nChecks: ${results.length}. Failed: ${failed}. Notes: ${results.filter((r) => r.status === "note").length}.`);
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
  const gh = async (method, path, payload) =>
    fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(payload === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
  try {
    const label = await gh("POST", "/labels", { name: LABEL, color: "b60205", description: "Journey check: a production journey check failed" });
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
