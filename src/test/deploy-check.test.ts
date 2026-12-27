// Tests for tools/qa/deploy-check.mjs (issue 196). Every network call goes to
// a fake fetch, and the clock is fixed. The SHAs and the site are test values.

import { describe, expect, it } from "vitest";

import {
  LABEL,
  MAX_UNDEPLOYED_AGE_HOURS,
  TITLE_BEHIND,
  TITLE_UNREADABLE,
  judgeCompare,
  lastMarker,
  main,
  readLive,
} from "../../tools/qa/deploy-check.mjs";

const SITE = "https://site.example.test";
const HEALTH = `${SITE}/api/health`;
const REPO = "owner/repo";
const API = `https://api.github.com/repos/${REPO}`;
const TOKEN = "test-token-not-real-0123456789";
const SECRET_BODY = "SECRET-RESPONSE-BODY";
const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0);

const LIVE = "a".repeat(40);
const HEAD = "b".repeat(40);
const OTHER = "c".repeat(40);
const SHORT = "a".repeat(7);

type Call = { url: string; method: string; headers: Record<string, string>; body?: unknown };
type Reply = { status: number; body?: unknown } | "throw";
type Route = (call: Call) => Reply | undefined;

function commitAt(ageMs: number) {
  return { sha: "d".repeat(40), commit: { committer: { date: new Date(NOW - ageMs).toISOString() } } };
}

type WorldOptions = {
  health?: Reply;
  compare?: Reply;
  openIssues?: Array<{ number: number; body: string }>;
  comments?: Array<{ body: string }>;
  labelExists?: boolean;
  override?: Route;
};

function world(opts: WorldOptions = {}) {
  const calls: Call[] = [];
  const routes: Route = (call) => {
    if (opts.override) {
      const r = opts.override(call);
      if (r) return r;
    }
    const { url, method } = call;
    if (url === HEALTH) return opts.health ?? { status: 200, body: { status: "ok", version: LIVE } };
    if (url === `${API}/commits/main`) return { status: 200, body: { sha: HEAD } };
    if (url.startsWith(`${API}/compare/`)) return opts.compare ?? { status: 200, body: { status: "identical", ahead_by: 0, commits: [] } };
    if (url.startsWith(`${API}/issues?`)) return { status: 200, body: opts.openIssues ?? [] };
    if (/\/issues\/\d+\/comments\?/.test(url) && method === "GET") return { status: 200, body: opts.comments ?? [] };
    if (url === `${API}/labels/${encodeURIComponent(LABEL)}`) return { status: opts.labelExists === false ? 404 : 200, body: {} };
    if (url === `${API}/labels` && method === "POST") return { status: 201, body: {} };
    if (url === `${API}/issues` && method === "POST") return { status: 201, body: { number: 99 } };
    if (/\/issues\/\d+\/comments$/.test(url) && method === "POST") return { status: 201, body: {} };
    if (/\/issues\/\d+$/.test(url) && method === "PATCH") return { status: 200, body: {} };
    return { status: 500, body: SECRET_BODY };
  };
  const fetchImpl = async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const call: Call = {
      url,
      method: init.method ?? "GET",
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const reply = routes(call)!;
    if (reply === "throw") throw new TypeError("fetch failed");
    return new Response(JSON.stringify(reply.body ?? null), { status: reply.status });
  };
  const out: string[] = [];
  const env = { PRODUCTION_URL: SITE, GITHUB_TOKEN: TOKEN, GITHUB_REPOSITORY: REPO, FRESHNESS_ASSIGNEE: "owner-person" };
  const run = (extraEnv: Record<string, string | undefined> = {}) =>
    main({
      fetch: fetchImpl as unknown as typeof fetch,
      env: { ...env, ...extraEnv },
      now: () => NOW,
      log: (s: string) => out.push(s),
      errorLog: (s: string) => out.push(s),
    });
  const writes = () => calls.filter((c) => c.method !== "GET");
  const issueWrites = () => writes().filter((c) => c.url.includes("/issues"));
  return { calls, out, run, writes, issueWrites };
}

function aheadBody(...ages: number[]) {
  return { status: "ahead", ahead_by: ages.length, commits: ages.map(commitAt) };
}

const ahead = (...ages: number[]): Reply => ({ status: 200, body: aheadBody(...ages) });

const markerFor = (kind: string, live: string) => `<!-- deploy-check kind=${kind} live=${live} -->`;

describe("deploy check decisions", () => {
  it("uses a 6 hour limit", () => {
    expect(MAX_UNDEPLOYED_AGE_HOURS).toBe(6);
  });

  it("passes when live is the head of main", () => {
    expect(judgeCompare(LIVE, { found: true, body: { status: "identical" } }, NOW).status).toBe("pass");
  });

  it("passes when every missing commit is under 6 hours old", () => {
    expect(judgeCompare(LIVE, { found: true, body: aheadBody(HOUR, 5 * HOUR) }, NOW).status).toBe("pass");
  });

  it("fails when one missing commit is 6 hours old", () => {
    const r = judgeCompare(LIVE, { found: true, body: aheadBody(HOUR, 6 * HOUR) }, NOW);
    expect(r).toMatchObject({ status: "fail", kind: "behind", missing: 2, oldestAgeMs: 6 * HOUR });
  });

  it("treats a diverged or missing compare as not on main", () => {
    expect(judgeCompare(LIVE, { found: true, body: { status: "diverged" } }, NOW)).toMatchObject({ kind: "not_on_main" });
    expect(judgeCompare(LIVE, { found: false }, NOW)).toMatchObject({ kind: "not_on_main" });
  });

  it("reads the version as a 40-character hex SHA", () => {
    expect(readLive({ ok: true, body: { version: LIVE } })).toEqual({ ok: true, live: LIVE });
    expect(readLive({ ok: true, body: {} })).toMatchObject({ kind: "no_version" });
    expect(readLive({ ok: true, body: { version: SHORT } })).toMatchObject({ kind: "bad_version" });
    expect(readLive({ ok: true, body: { version: "z".repeat(40) } })).toMatchObject({ kind: "bad_version" });
  });

  it("reads the last marker in a text", () => {
    const text = `${markerFor("behind", LIVE)}\n${markerFor("http", "none")}`;
    expect(lastMarker(text)).toEqual({ kind: "http", live: "none" });
    expect(lastMarker("no marker")).toBeNull();
  });
});

describe("deploy check run", () => {
  it("passes with no issue when live equals head", async () => {
    const w = world();
    expect(await w.run()).toBe(0);
    expect(w.calls.some((c) => c.url === `${API}/compare/${LIVE}...main`)).toBe(true);
    expect(w.writes()).toEqual([]);
  });

  it("passes when all missing commits are under 6 hours old", async () => {
    const w = world({ compare: ahead(HOUR, 5.9 * HOUR) });
    expect(await w.run()).toBe(0);
    expect(w.writes()).toEqual([]);
  });

  it("opens one issue with the label and assignee when a commit is 6 hours old", async () => {
    const w = world({ compare: ahead(HOUR, 7 * HOUR) });
    expect(await w.run()).toBe(1);
    const created = w.calls.find((c) => c.url === `${API}/issues` && c.method === "POST")!;
    const body = created.body as { title: string; body: string; labels: string[]; assignees: string[] };
    expect(body.title).toBe(TITLE_BEHIND);
    expect(body.labels).toEqual([LABEL]);
    expect(body.assignees).toEqual(["owner-person"]);
    expect(body.body).toContain(`Live commit: ${LIVE}`);
    expect(body.body).toContain(`Head of main: ${HEAD}`);
    expect(body.body).toContain("Commits on main not live: 2");
    expect(body.body).toContain("Age of the oldest: 7 hours 0 minutes");
    expect(body.body).toContain(markerFor("behind", LIVE));
    expect(w.out.join("\n")).toContain("has not been live for 6 hours or more");
  });

  it("adds no status: or agent: label, and no assignee when it is unset", async () => {
    const w = world({ compare: ahead(7 * HOUR) });
    await w.run({ FRESHNESS_ASSIGNEE: undefined });
    const created = w.calls.find((c) => c.url === `${API}/issues` && c.method === "POST")!;
    const body = created.body as { labels: string[]; assignees?: string[] };
    expect(body.labels.some((l) => /^(status|agent):/.test(l))).toBe(false);
    expect(body.assignees).toBeUndefined();
  });

  it("creates the label when it is missing", async () => {
    const w = world({ compare: ahead(7 * HOUR), labelExists: false });
    await w.run();
    const label = w.calls.find((c) => c.url === `${API}/labels` && c.method === "POST")!;
    expect((label.body as { name: string }).name).toBe(LABEL);
  });

  it("does not create the label when it exists", async () => {
    const w = world({ compare: ahead(7 * HOUR) });
    await w.run();
    expect(w.calls.some((c) => c.url === `${API}/labels` && c.method === "POST")).toBe(false);
  });

  const unreadable: Array<[string, WorldOptions, string]> = [
    ["the site is unreachable", { health: "throw" }, "could not be reached"],
    ["the health check gives an HTTP error", { health: { status: 503, body: SECRET_BODY } }, "HTTP 503"],
    ["the version is missing", { health: { status: 200, body: { status: "ok" } } }, "gave no version"],
    ["the version is short", { health: { status: 200, body: { version: SHORT } } }, "not a 40-character"],
    ["the version is not hex", { health: { status: 200, body: { version: "g".repeat(40) } } }, "not a 40-character"],
    ["the version is not on main (404)", { compare: { status: 404, body: SECRET_BODY } }, "not on main"],
    ["the version is not on main (diverged)", { compare: { status: 200, body: { status: "diverged" } } }, "not on main"],
  ];

  for (const [name, opts, text] of unreadable) {
    it(`fails with its own message when ${name}`, async () => {
      const w = world(opts);
      expect(await w.run()).toBe(1);
      const created = w.calls.find((c) => c.url === `${API}/issues` && c.method === "POST")!;
      const body = created.body as { title: string; body: string };
      expect(body.title).toBe(TITLE_UNREADABLE);
      expect(body.body).toContain(text);
      expect(body.body).toContain(`Head of main: ${HEAD}`);
      expect(w.out.join("\n")).toContain(text);
      expect(w.out.join("\n")).not.toContain(SECRET_BODY);
    });
  }

  it("reuses the open issue with no comment when nothing changed", async () => {
    const w = world({
      compare: ahead(7 * HOUR),
      openIssues: [{ number: 5, body: `x\n${markerFor("behind", LIVE)}` }],
    });
    expect(await w.run()).toBe(1);
    expect(w.issueWrites()).toEqual([]);
  });

  it("reads the marker from the newest comment", async () => {
    const w = world({
      compare: ahead(7 * HOUR),
      openIssues: [{ number: 5, body: markerFor("http", "none") }],
      comments: [{ body: "a person's note" }, { body: markerFor("behind", LIVE) }],
    });
    await w.run();
    expect(w.issueWrites()).toEqual([]);
  });

  it("comments when the live SHA changes", async () => {
    const w = world({
      compare: ahead(7 * HOUR),
      openIssues: [{ number: 5, body: markerFor("behind", OTHER) }],
    });
    await w.run();
    const comment = w.calls.find((c) => c.url === `${API}/issues/5/comments` && c.method === "POST")!;
    expect((comment.body as { body: string }).body).toContain(markerFor("behind", LIVE));
    expect(w.calls.some((c) => c.url === `${API}/issues` && c.method === "POST")).toBe(false);
  });

  it("comments and retitles when the failure kind changes", async () => {
    const w = world({
      health: { status: 502 },
      openIssues: [{ number: 5, body: markerFor("behind", LIVE) }],
    });
    await w.run();
    const comment = w.calls.find((c) => c.url === `${API}/issues/5/comments` && c.method === "POST")!;
    expect((comment.body as { body: string }).body).toContain(markerFor("http", "none"));
    const patch = w.calls.find((c) => c.url === `${API}/issues/5` && c.method === "PATCH")!;
    expect(patch.body).toEqual({ title: TITLE_UNREADABLE });
  });

  it("comments and closes the open issue on pass", async () => {
    const w = world({ openIssues: [{ number: 5, body: markerFor("behind", OTHER) }] });
    expect(await w.run()).toBe(0);
    const writes = w.issueWrites();
    expect(writes.map((c) => [c.method, c.url])).toEqual([
      ["POST", `${API}/issues/5/comments`],
      ["PATCH", `${API}/issues/5`],
    ]);
    expect(writes[1].body).toEqual({ state: "closed" });
  });

  it("keeps one issue by closing duplicates", async () => {
    const w = world({
      compare: ahead(7 * HOUR),
      openIssues: [
        { number: 8, body: markerFor("behind", LIVE) },
        { number: 5, body: markerFor("behind", LIVE) },
      ],
    });
    await w.run();
    const patches = w.calls.filter((c) => c.method === "PATCH");
    expect(patches.map((c) => c.url)).toEqual([`${API}/issues/8`]);
  });

  const apiFailures: Array<[string, Route]> = [
    ["reading main", (c) => (c.url === `${API}/commits/main` ? { status: 500, body: SECRET_BODY } : undefined)],
    ["comparing", (c) => (c.url.startsWith(`${API}/compare/`) ? { status: 500, body: SECRET_BODY } : undefined)],
    ["listing issues", (c) => (c.url.startsWith(`${API}/issues?`) ? { status: 403, body: SECRET_BODY } : undefined)],
    ["listing comments", (c) => (/comments\?/.test(c.url) ? { status: 500, body: SECRET_BODY } : undefined)],
    ["the network", (c) => (c.url.startsWith(API) ? "throw" : undefined)],
  ];

  for (const [name, override] of apiFailures) {
    it(`exits non-zero with no issue writes on a GitHub API failure when ${name}`, async () => {
      const w = world({ compare: ahead(7 * HOUR), openIssues: [{ number: 5, body: "" }], override });
      expect(await w.run()).toBe(1);
      expect(w.issueWrites()).toEqual([]);
      const out = w.out.join("\n");
      expect(out).toContain("GitHub API error");
      expect(out).not.toContain(TOKEN);
      expect(out).not.toContain(SECRET_BODY);
    });
  }

  it("never prints the token", async () => {
    const w = world({ compare: ahead(7 * HOUR) });
    await w.run();
    expect(w.out.join("\n")).not.toContain(TOKEN);
  });

  it("sends no credential to the site", async () => {
    const w = world();
    await w.run();
    const health = w.calls.filter((c) => c.url === HEALTH);
    expect(health).toHaveLength(1);
    const names = Object.keys(health[0].headers).map((h) => h.toLowerCase());
    expect(names).not.toContain("authorization");
    expect(names).not.toContain("cookie");
    expect(JSON.stringify(health[0].headers)).not.toContain(TOKEN);
  });

  it("sends the token only to api.github.com", async () => {
    const w = world({ compare: ahead(7 * HOUR) });
    await w.run();
    for (const c of w.calls) {
      if (JSON.stringify(c.headers).includes(TOKEN)) expect(c.url.startsWith("https://api.github.com/")).toBe(true);
    }
  });

  it("fails when configuration is missing", async () => {
    const w = world();
    expect(await w.run({ PRODUCTION_URL: undefined })).toBe(1);
    expect(await w.run({ GITHUB_TOKEN: undefined })).toBe(1);
    expect(w.calls).toEqual([]);
  });
});
