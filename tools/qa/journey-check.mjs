#!/usr/bin/env node
// Efterhand Journey_Check (spec 09 design.md "A6. The Journey_Check"; narrowed to
// the real pages in issue #39; moved to the new look in issue #142).
//
// A scheduled GitHub Actions job runs this script against production. It opens
// the new-look pages in headless Chromium and only reads them: it never seals a
// letter, never records an opening and sends no request but GET or HEAD to the
// app. It types, clicks and presses nothing. It walks these pages, and only these:
//   /                  Home (data-screen="home").
//   /seal              the Letter screen as it loads (data-screen="letter").
//   /letters           Your letters, before the passkey prompt
//                      (data-screen="letters-locked").
//   /open              Open a letter (data-screen="open").
//   /how-it-is-sealed  How it is sealed (data-screen="how").
//   /l/not-a-letter    No letter here: HTTP 404 and data-screen="not-found".
//   /l/<id>            a letter that is still sealed: data-screen="waiting" with its
//                      wax. The id is an existing still-sealed letter's, given with
//                      --sealed-letter or JOURNEY_SEALED_LETTER_ID. Without one that
//                      page is skipped with a note.
// It fails the run when any of these is false:
//   J1 figures-api      every series in /api/figures has a non-null figure. Fetch only.
//   J4 assets           /icon.svg and /opengraph-image answer HTTP 200. Fetch only.
//   J5 scroll-width     every page: no sideways scroll at the Evidence_Sizes.
//   J6 look-22          S22-N1 to S22-N7 (design.md "Check hooks and new layout
//                       rules") on every page at 1440x900 and 390x844 (runPhoneChecks).
//   J7 retired-phrases  no Retired_Phrase in the rendered HTML of any page opened.
//   J8 fonts            S22-N8 on every page opened (runFontCheck).
//   J9 screens          every page at 1440x900 and 390x844 answers its HTTP status,
//                       shows data-look="22" with its data-screen, and logs no
//                       console error.
//   J15 still-sealed    GET /api/letters/<id> answers 200 with status "sealed", and
//                       /l/<id> at 1440x900 and 390x844 shows the waiting screen.
//   J16 home-html       GET / answers 200 and its raw server-rendered HTML carries
//                       data-look="22" and data-screen="home". Fetch only.
//   NOPOST              the browser aborted no request but GET or HEAD to the app.
//                       Always on: a walk that tries to seal or record fails here.
// Checks J2, J3, J10 to J13 and Q1.2 walked removed pages or old-look hooks
// (issues #39 and #142). Naming one in --require prints a note.
//
// Then it keeps one Journey_Issue (label journey:failure, assigned to devclef)
// in step: a failing run opens it or comments on it; a passing run with it open
// comments and closes it. Those are the only writes, and they go to api.github.com.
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
//   --sealed-letter <id>    An existing still-sealed letter for J15 and the page sweep.
//                           Default $JOURNEY_SEALED_LETTER_ID. Without either, J15 is skipped.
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

export const ALL_CHECKS = ["J1", "J4", "J5", "J6", "J7", "J8", "J9", "J15", "J16"];
// Checks that walked removed pages or old-look hooks (issues #39 and #142).
export const RETIRED_CHECKS = ["J2", "J3", "J10", "J11", "J12", "J13", "Q1.2"];
export const NOT_A_LETTER_PATH = "/l/not-a-letter";
/**
 * The pages every run opens. `screens` are the data-screen values the page may
 * show as it loads; `status` is the HTTP status it answers (default 200).
 */
export const PAGES = [
  { route: "/", screens: ["home"] },
  { route: "/seal", screens: ["letter"] },
  { route: "/letters", screens: ["letters-locked"] },
  { route: "/open", screens: ["open"] },
  { route: "/how-it-is-sealed", screens: ["how"] },
  { route: NOT_A_LETTER_PATH, label: "/l/<not-a-letter>", screens: ["not-found"], status: 404 },
];
// The still-sealed letter shows its wax on the waiting screen. The loading state
// uses data-screen="waiting" too, but has no wax.
export const SEALED_READY = '[data-look="22"][data-screen="waiting"] [data-wax]';
export const SEALED_LETTER_ENV = "JOURNEY_SEALED_LETTER_ID";
export const LETTER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
export const HOME_HTML_THRESHOLD = 'HTTP 200 and data-look="22" data-screen="home" in the server-rendered HTML of /';
export const STILL_SEALED_THRESHOLD = 'HTTP 200 and status "sealed"';
export const LOOK_SIZES = ["1440x900", "390x844"];
export const EVIDENCE_SIZES = ["2560x1440", "1440x900", "1366x800", "1280x800", "390x844", "360x640"];
export const SHOT_SIZE = "1440x900";
export const LABEL = "journey:failure";
export const TITLE = "Journey check: failure";
export const ASSIGNEE = "devclef";
export const USAGE = "Usage: node tools/qa/journey-check.mjs --url <origin> [--chromium <path>] [--require <ids>] [--sealed-letter <id>] [--no-issue] [--reduced-motion] [--no-js-shot]";
const PAGE_TIMEOUT_MS = 30_000;
const SCREEN_TIMEOUT_MS = 20_000;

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

/** Whether a request to the app could change anything: any method but GET or HEAD. Pure. The browser aborts these. */
export function isWriteRequest(method) {
  return method !== "GET" && method !== "HEAD";
}

/** The pages a run opens: PAGES, and the still-sealed letter when one is given. */
export function journeyPages(sealedLetter) {
  if (!sealedLetter) return [...PAGES];
  return [...PAGES, { route: `/l/${encodeURIComponent(sealedLetter)}`, label: "/l/<id>", screens: ["waiting"], ready: SEALED_READY }];
}

/** The selector a page is ready at: its own `ready`, else the new-look root with one of its screens. Pure. */
export function readySelector(page) {
  return page.ready ?? page.screens.map((s) => `[data-look="22"][data-screen="${s}"]`).join(", ");
}

/** Console errors that count. A page that is meant to answer 404 logs that 404, which does not. Pure. */
export function countedErrors(errors, expectedStatus = 200) {
  if (expectedStatus !== 404) return [...errors];
  return errors.filter((e) => !/\b404\b/.test(String(e)));
}

/**
 * J9 verdict for one page as it loads. Pure. Fails when the HTTP status is not the
 * expected one, when the page root is not the new look, when the screen is not one
 * of the expected ones, or when the console logged an error.
 * @returns {{status:"pass"|"fail", measured:string, threshold:string}}
 */
export function evaluateScreen({ expected, expectedStatus = 200, httpStatus, look, screen, consoleErrors }) {
  const fails = [];
  if (httpStatus !== expectedStatus) fails.push(`HTTP ${httpStatus ?? "none"}, need ${expectedStatus}`);
  if (look !== "22") fails.push(`data-look="${look ?? "none"}", need "22"`);
  if (!expected.includes(screen)) fails.push(`data-screen="${screen ?? "none"}", need ${expected.map((s) => `"${s}"`).join(" or ")}`);
  if (consoleErrors.length) {
    const first = String(consoleErrors[0]).split("\n")[0].slice(0, 160);
    fails.push(`${consoleErrors.length} console error(s), first: ${first}`);
  }
  const threshold = `HTTP ${expectedStatus}, data-look="22", data-screen ${expected.join(" or ")}, no console error`;
  if (fails.length) return { status: "fail", measured: fails.join("; "), threshold };
  return { status: "pass", measured: `HTTP ${httpStatus} data-look="22" data-screen="${screen}" consoleErrors=0`, threshold };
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
 * J16 verdict for the raw HTML of /. Pure. Fails unless the request answered 200
 * and the first render carries the new-look Home root.
 * @returns {{status:"pass"|"fail", measured:string, threshold:string}}
 */
export function compareHomeHtml({ httpStatus, html }) {
  const threshold = HOME_HTML_THRESHOLD;
  const fail = (measured) => ({ status: "fail", measured, threshold });
  if (httpStatus === null) return fail("request failed");
  if (httpStatus !== 200) return fail(`HTTP ${httpStatus}`);
  if (typeof html !== "string") return fail("no HTML body");
  const missing = ['data-look="22"', 'data-screen="home"'].filter((hook) => !html.includes(hook));
  if (missing.length) return fail(`${missing.join(" and ")} missing from the server-rendered HTML`);
  return { status: "pass", measured: 'data-look="22" data-screen="home" in server-rendered HTML', threshold };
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
 * A page whose requests to any origin but ctx.origin are aborted, and whose requests
 * to the app by any method but GET or HEAD (isWriteRequest) are aborted and recorded
 * in ctx.blocked. `javaScript` false disables JavaScript.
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
    if (isWriteRequest(request.method())) {
      ctx.blocked.push(`${request.method()} ${new URL(url).pathname}`);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(PAGE_TIMEOUT_MS);
  return { context, page };
}

/** Waits until the page shows `selector`. True when it did. */
async function waitForReady(page, selector, timeout = SCREEN_TIMEOUT_MS) {
  try {
    await page.locator(selector).first().waitFor({ state: "attached", timeout });
    return true;
  } catch {
    return false;
  }
}

/** The new-look hooks on the page root, or nulls. */
async function rootHooks(page) {
  return page
    .evaluate(() => {
      const root = document.querySelector("[data-screen]");
      return { look: root?.getAttribute("data-look") ?? null, screen: root?.getAttribute("data-screen") ?? null };
    })
    .catch(() => ({ look: null, screen: null }));
}

/** Per-page checks every opened page gets: J7, J8, and J6 at the LOOK_SIZES. */
async function pageChecks(page, ctx, where, size) {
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
    ctx.add(res("J8", where, r.status, r.detail.replace(/ threshold=.*$/, ""), "design.md S22-N8"));
  }
  if (ctx.wants("J6") && LOOK_SIZES.includes(size)) {
    for (const r of await runPhoneChecks(page)) {
      const threshold = (/threshold=(.*)$/.exec(r.detail) ?? [])[1] ?? "-";
      ctx.add(res("J6", `${where} ${r.id}`, r.status, r.detail.replace(/ threshold=.*$/, ""), threshold));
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

/** J16: the new-look Home root is in the raw HTML of /. Fetch only. */
async function checkHomeHtml(ctx) {
  let httpStatus = null;
  let html = null;
  try {
    const r = await fetch(`${ctx.origin}/`, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), redirect: "error" });
    httpStatus = r.status;
    if (r.ok) html = await r.text();
  } catch {
    httpStatus = null;
  }
  const verdict = compareHomeHtml({ httpStatus, html });
  ctx.add(res("J16", "/ server-rendered HTML", verdict.status, verdict.measured, verdict.threshold));
}

/**
 * J15: the still-sealed letter. GET /api/letters/<id> must say "sealed", and /l/<id>
 * must show the waiting screen with its wax at each LOOK_SIZES. Reads only.
 */
async function checkStillSealed(browser, ctx) {
  const id = ctx.sealedLetter;
  let got = { status: null, body: null };
  try {
    got = await getJson(ctx, `/api/letters/${encodeURIComponent(id)}`);
  } catch {
    got = { status: null, body: null };
  }
  const verdict = compareStillSealed({ httpStatus: got.status, body: got.body });
  ctx.add(res("J15", "/api/letters/<id>", verdict.status, verdict.measured, verdict.threshold));
  for (const size of LOOK_SIZES) {
    const where = `/l/<id> ${size}`;
    const threshold = `HTTP 200 and ${SEALED_READY}`;
    const { context, page } = await newPage(browser, ctx, size);
    try {
      const r = await page.goto(`${ctx.origin}/l/${encodeURIComponent(id)}`, { waitUntil: "load" });
      const reached = r?.status() === 200 && (await waitForReady(page, SEALED_READY));
      const hooks = await rootHooks(page);
      ctx.add(res("J15", where, reached ? "pass" : "fail", `HTTP ${r?.status() ?? "none"} data-screen="${hooks.screen ?? "none"}"`, threshold));
    } catch (error) {
      ctx.add(res("J15", where, "fail", `page error: ${firstLine(error)}`, threshold));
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

/**
 * Opens every page of journeyPages at every EVIDENCE_SIZES, waits for its screen,
 * and runs J5 to J9 on it. It types, clicks and presses nothing.
 */
async function sweep(browser, ctx) {
  for (const size of EVIDENCE_SIZES) {
    for (const p of journeyPages(ctx.sealedLetter)) {
      const where = `${p.label ?? p.route} ${size}`;
      const expectedStatus = p.status ?? 200;
      const { context, page } = await newPage(browser, ctx, size);
      const errors = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
      page.on("pageerror", (error) => errors.push(firstLine(error)));
      try {
        const r = await page.goto(`${ctx.origin}${p.route}`, { waitUntil: "load" });
        const httpStatus = r?.status() ?? null;
        const ready = httpStatus === expectedStatus && (await waitForReady(page, readySelector(p)));
        await sleep(500);
        // J9 reads PAGES; J15 reads the still-sealed letter.
        if (ctx.wants("J9") && LOOK_SIZES.includes(size) && PAGES.includes(p)) {
          const hooks = await rootHooks(page);
          const verdict = evaluateScreen({ expected: p.screens, expectedStatus, httpStatus, ...hooks, consoleErrors: countedErrors(errors, expectedStatus) });
          ctx.add(res("J9", where, verdict.status, verdict.measured, verdict.threshold));
        }
        if (!ready) {
          ctx.add(res("J5", where, "fail", `HTTP ${httpStatus ?? "none"}, screen not shown`, `HTTP ${expectedStatus} and ${readySelector(p)}`));
          continue;
        }
        if (ctx.wants("J5")) {
          const w = await scrollWidth(page);
          ctx.add(res("J5", where, w.sw <= w.cw ? "pass" : "fail", `scrollWidth=${w.sw} clientWidth=${w.cw}`, "scrollWidth<=clientWidth"));
        }
        await pageChecks(page, ctx, where, size);
      } catch (error) {
        ctx.add(res("J5", where, "fail", `page error: ${firstLine(error)}`, "page opens"));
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
    if (wanted.has(id)) ctx.add(res(id, "-", "note", "removed with the old pages and the old look (issues #39 and #142); not run", "-"));
  }
  if (wanted.has("J1")) await checkJ1(ctx);
  if (wanted.has("J4")) await checkJ4(ctx);
  if (wanted.has("J16")) await checkHomeHtml(ctx);
  if (wanted.has("J15") && !sealedLetter) {
    ctx.add(res("J15", "/l/<id>", "note", `skipped: no still-sealed letter id given (pass --sealed-letter <id> or set ${SEALED_LETTER_ENV})`, STILL_SEALED_THRESHOLD));
  }

  const sweepWanted = ["J5", "J6", "J7", "J8", "J9"].some((id) => wanted.has(id));
  const browserChecks = sweepWanted || (wanted.has("J15") && sealedLetter);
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
      if (wanted.has("J15") && sealedLetter) await checkStillSealed(browser, ctx);
    } finally {
      await browser.close();
    }
    const blocked = ctx.blocked.length ? `aborted ${ctx.blocked.length}: ${[...new Set(ctx.blocked)].join(", ")}` : "aborted 0";
    ctx.add(res("NOPOST", "every page opened", ctx.blocked.length ? "fail" : "pass", blocked, "no request but GET or HEAD to the app"));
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
