// The deploy check (issue 196). A scheduled GitHub Actions job runs this
// script. It reads the commit the live site runs from GET /api/health,
// compares it with main, and keeps one `deploy:behind` issue in step with the
// result.
//
// Plain ESM on Node 22 built-ins only, so the workflow needs no npm ci. The
// pure decision functions are exported for Vitest. main() runs only when this
// file is the entry point. It takes its dependencies as arguments so the tests
// can run it with no network.
//
// Security: the health request sends no credential. GITHUB_TOKEN is used only
// for api.github.com. Error output names an HTTP status, never a token or a
// response body. Every GitHub read happens before the first write, so a failed
// read changes no issue.

import { pathToFileURL } from "node:url";

export const FETCH_TIMEOUT_MS = 30_000;
export const MAX_UNDEPLOYED_AGE_HOURS = 6;
export const MAX_UNDEPLOYED_AGE_MS = MAX_UNDEPLOYED_AGE_HOURS * 60 * 60 * 1000;
export const LABEL = "deploy:behind";
export const TITLE_BEHIND = "Deploy check: the live site is behind main";
export const TITLE_UNREADABLE = "Deploy check: the live build could not be read";

/** Failure kinds and the title each one is filed under. */
export const TITLE_BY_KIND = {
  behind: TITLE_BEHIND,
  unreachable: TITLE_UNREADABLE,
  http: TITLE_UNREADABLE,
  no_version: TITLE_UNREADABLE,
  bad_version: TITLE_UNREADABLE,
  not_on_main: TITLE_UNREADABLE,
};

const SHA = /^[0-9a-f]{40}$/;
const MARKER = /<!-- deploy-check kind=([a-z_]+) live=([0-9a-f]{40}|none) -->/g;

/**
 * Reads the live commit from a health result. Pure.
 *
 * @param {{ ok: true, body: unknown } | { kind: "unreachable" } | { kind: "http", status: number }} result
 * @returns {{ ok: true, live: string } | { ok: false, kind: string, httpStatus?: number }}
 */
export function readLive(result) {
  if (!result || result.ok !== true) {
    if (result && result.kind === "http") return { ok: false, kind: "http", httpStatus: result.status };
    return { ok: false, kind: "unreachable" };
  }
  const body = result.body;
  const version = body && typeof body === "object" ? body.version : undefined;
  if (typeof version !== "string" || version.trim() === "") return { ok: false, kind: "no_version" };
  const live = version.trim().toLowerCase();
  if (!SHA.test(live)) return { ok: false, kind: "bad_version" };
  return { ok: true, live };
}

/**
 * Judges a compare of `{live}...main`. Pure.
 *
 * @param {string} live the live commit
 * @param {{ found: false } | { found: true, body: { status?: string, ahead_by?: number, commits?: Array<{ commit?: { committer?: { date?: string } } }> } }} compare
 * @param {number} nowMs run time, epoch milliseconds
 * @returns {{ status: "pass", live: string, missing: number, oldestAgeMs: number | null } | { status: "fail", kind: "behind" | "not_on_main", live: string, missing?: number, oldestAgeMs?: number }}
 */
export function judgeCompare(live, compare, nowMs) {
  if (!compare || compare.found !== true) return { status: "fail", kind: "not_on_main", live };
  const body = compare.body || {};
  if (body.status === "identical") return { status: "pass", live, missing: 0, oldestAgeMs: null };
  if (body.status !== "ahead") return { status: "fail", kind: "not_on_main", live };

  const commits = Array.isArray(body.commits) ? body.commits : [];
  const missing = typeof body.ahead_by === "number" ? body.ahead_by : commits.length;
  let oldestMs = null;
  for (const c of commits) {
    const ms = Date.parse(c && c.commit && c.commit.committer ? c.commit.committer.date : "");
    // An unreadable date cannot prove a commit is young, so it counts as old.
    const at = Number.isNaN(ms) ? -Infinity : ms;
    if (oldestMs === null || at < oldestMs) oldestMs = at;
  }
  if (oldestMs === null) oldestMs = -Infinity;
  const oldestAgeMs = nowMs - oldestMs;
  if (oldestAgeMs >= MAX_UNDEPLOYED_AGE_MS) {
    return { status: "fail", kind: "behind", live, missing, oldestAgeMs };
  }
  return { status: "pass", live, missing, oldestAgeMs };
}

/** An age as plain text, for example "7 hours 5 minutes". */
export function formatAge(ms) {
  if (!Number.isFinite(ms)) return "an unknown time";
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = `${h} ${h === 1 ? "hour" : "hours"}`;
  const mins = `${m} ${m === 1 ? "minute" : "minutes"}`;
  return h === 0 ? mins : `${hours} ${mins}`;
}

/** The plain message for one result. */
export function message(result) {
  switch (result.kind) {
    case "behind":
      return `A commit on main has not been live for ${MAX_UNDEPLOYED_AGE_HOURS} hours or more.`;
    case "unreachable":
      return "The site could not be reached.";
    case "http":
      return `The health check answered with HTTP ${result.httpStatus}.`;
    case "no_version":
      return "The health check gave no version.";
    case "bad_version":
      return "The health check version is not a 40-character commit SHA.";
    case "not_on_main":
      return "The live commit is not on main.";
    default:
      return result.status === "pass" ? "The live site is up to date with main." : "The deploy check failed.";
  }
}

/** The hidden marker that records the failure kind and live commit. */
export function marker(result) {
  return `<!-- deploy-check kind=${result.kind} live=${result.live || "none"} -->`;
}

/**
 * The last marker in a text, or null.
 * @param {string | null | undefined} text
 * @returns {{ kind: string, live: string } | null}
 */
export function lastMarker(text) {
  if (typeof text !== "string") return null;
  let found = null;
  for (const m of text.matchAll(MARKER)) found = { kind: m[1], live: m[2] };
  return found;
}

/** Issue body or comment text for a result. */
export function issueText(result, headSha, runAtIso) {
  const missing = typeof result.missing === "number" ? String(result.missing) : "unknown";
  const oldest = typeof result.oldestAgeMs === "number" && result.oldestAgeMs !== null
    ? formatAge(result.oldestAgeMs)
    : result.status === "pass" && result.missing === 0 ? "none missing" : "unknown";
  return [
    `${message(result)} Run at ${runAtIso}.`,
    "",
    `- Live commit: ${result.live || "unknown"}`,
    `- Head of main: ${headSha || "unknown"}`,
    `- Commits on main not live: ${missing}`,
    `- Age of the oldest: ${oldest}`,
    "",
    result.status === "pass" ? "" : marker(result),
  ].join("\n").trimEnd();
}

/**
 * Decides what to do with the open issues. Pure.
 *
 * @param {object} result from readLive or judgeCompare; a failure has `kind`
 * @param {Array<{ number: number, last: { kind: string, live: string } | null }>} openIssues sorted by number
 * @param {string | null} headSha
 * @param {string} runAtIso
 */
export function planIssue(result, openIssues, headSha, runAtIso) {
  const open = openIssues || [];
  if (result.status === "pass") {
    if (open.length === 0) return { action: "none", close: [] };
    return { action: "close", close: open.map((i) => i.number), body: issueText(result, headSha, runAtIso) };
  }
  const title = TITLE_BY_KIND[result.kind];
  const body = issueText(result, headSha, runAtIso);
  const [keep, ...extra] = open;
  const duplicates = extra.map((i) => i.number);
  if (!keep) return { action: "open", title, body, duplicates };
  const live = result.live || "none";
  const unchanged = keep.last && keep.last.kind === result.kind && keep.last.live === live;
  if (unchanged) return { action: "keep", issue: keep.number, duplicates };
  return { action: "comment", issue: keep.number, title, body, duplicates };
}

/**
 * Requests the health route once. No credential is sent.
 * @param {typeof fetch} fetchImpl
 * @param {string} healthUrl
 */
export async function requestHealth(fetchImpl, healthUrl) {
  let res;
  try {
    res = await fetchImpl(healthUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: "error",
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (!res.ok) return { kind: "http", status: res.status };
  try {
    return { ok: true, body: await res.json() };
  } catch {
    return { ok: true, body: null };
  }
}

function httpError(status) {
  const err = new Error("github");
  err.status = status;
  return err;
}

async function ensureOk(res) {
  if (!res.ok) throw httpError(res.status);
  return res;
}

/**
 * Runs the whole check. Returns the exit code: 1 on a failed check, missing
 * configuration or a GitHub API error, otherwise 0.
 *
 * @param {{ fetch?: typeof fetch, env?: Record<string, string | undefined>, now?: () => number, log?: (s: string) => void, errorLog?: (s: string) => void }} [deps]
 * @returns {Promise<0 | 1>}
 */
export async function main(deps = {}) {
  const fetchImpl = deps.fetch ?? globalThis.fetch;
  const env = deps.env ?? process.env;
  const now = deps.now ?? (() => Date.now());
  const log = deps.log ?? ((s) => console.log(s));
  const errorLog = deps.errorLog ?? ((s) => console.error(s));

  const site = env.PRODUCTION_URL;
  const token = env.GITHUB_TOKEN;
  const repo = env.GITHUB_REPOSITORY;
  if (!site) {
    errorLog("deploy check: PRODUCTION_URL must be set to the site's origin");
    return 1;
  }
  if (!token || !repo) {
    errorLog("deploy check: GITHUB_TOKEN and GITHUB_REPOSITORY must be set");
    return 1;
  }

  const runAtMs = now();
  const runAtIso = new Date(runAtMs).toISOString();
  const healthUrl = `${site.replace(/\/+$/, "")}/api/health`;

  const gh = (method, path, payload) =>
    fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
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
    // Reads first. A failure here throws before any write.
    const headRes = await ensureOk(await gh("GET", "/commits/main"));
    const headBody = await headRes.json();
    const headSha = headBody && typeof headBody.sha === "string" ? headBody.sha : null;

    const live = readLive(await requestHealth(fetchImpl, healthUrl));
    let result;
    if (!live.ok) {
      result = { status: "fail", ...live };
    } else {
      const res = await gh("GET", `/compare/${live.live}...main`);
      if (res.status === 404) {
        result = judgeCompare(live.live, { found: false }, runAtMs);
      } else {
        await ensureOk(res);
        result = judgeCompare(live.live, { found: true, body: await res.json() }, runAtMs);
      }
    }

    log(`deploy-check ${result.status} at ${runAtIso}`);
    log(message(result));

    const openIssues = await findOpenIssues(gh);
    const plan = planIssue(result, openIssues, headSha, runAtIso);
    log(`deploy-check action: ${plan.action}`);

    await applyPlan(gh, plan, env.FRESHNESS_ASSIGNEE);
    return result.status === "fail" ? 1 : 0;
  } catch (err) {
    // Only the HTTP status is printed, never a response body or the token.
    const detail = err && err.status ? `HTTP ${err.status}` : "network error";
    errorLog(`deploy check: GitHub API error (${detail})`);
    return 1;
  }
}

/** Open `deploy:behind` issues, lowest number first, with their last marker. */
async function findOpenIssues(gh) {
  const res = await ensureOk(await gh("GET", `/issues?state=open&labels=${encodeURIComponent(LABEL)}&per_page=100`));
  const items = await res.json();
  const found = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (item.pull_request) continue;
    found.push({ number: item.number, body: item.body });
  }
  found.sort((a, b) => a.number - b.number);
  if (found.length > 0) {
    const top = found[0];
    const cres = await ensureOk(await gh("GET", `/issues/${top.number}/comments?per_page=100`));
    const comments = await cres.json();
    let last = lastMarker(top.body);
    for (const c of Array.isArray(comments) ? comments : []) {
      const m = lastMarker(c && c.body);
      if (m) last = m;
    }
    top.last = last;
  }
  return found.map((i) => ({ number: i.number, last: i.last ?? null }));
}

/** Creates the label when it is missing. Adds no other label. */
async function ensureLabel(gh) {
  const res = await gh("GET", `/labels/${encodeURIComponent(LABEL)}`);
  if (res.ok) return;
  if (res.status !== 404) throw httpError(res.status);
  await ensureOk(await gh("POST", "/labels", {
    name: LABEL,
    color: "b60205",
    description: "The live site is behind main, or its build could not be read",
  }));
}

async function applyPlan(gh, plan, assignee) {
  if (plan.action === "open" || plan.action === "comment") await ensureLabel(gh);

  if (plan.action === "open") {
    const payload = { title: plan.title, body: plan.body, labels: [LABEL] };
    if (assignee) payload.assignees = [assignee];
    const res = await ensureOk(await gh("POST", "/issues", payload));
    const made = await res.json();
    await closeDuplicates(gh, plan.duplicates, made && made.number);
  } else if (plan.action === "comment") {
    await ensureOk(await gh("POST", `/issues/${plan.issue}/comments`, { body: plan.body }));
    await ensureOk(await gh("PATCH", `/issues/${plan.issue}`, { title: plan.title }));
    await closeDuplicates(gh, plan.duplicates, plan.issue);
  } else if (plan.action === "keep") {
    await closeDuplicates(gh, plan.duplicates, plan.issue);
  } else if (plan.action === "close") {
    for (const number of plan.close) {
      await ensureOk(await gh("POST", `/issues/${number}/comments`, { body: plan.body }));
      await ensureOk(await gh("PATCH", `/issues/${number}`, { state: "closed" }));
    }
  }
}

async function closeDuplicates(gh, numbers, keep) {
  for (const number of numbers || []) {
    const body = keep ? `Closed as a duplicate of #${keep}.` : "Closed as a duplicate.";
    await ensureOk(await gh("POST", `/issues/${number}/comments`, { body }));
    await ensureOk(await gh("PATCH", `/issues/${number}`, { state: "closed" }));
  }
}

// Run only when this file is the entry point, so importing it in tests does
// not trigger a request.
const isEntry = (() => {
  try {
    return process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
  } catch {
    return false;
  }
})();

if (isEntry) {
  main().then((code) => {
    process.exitCode = code;
  });
}
