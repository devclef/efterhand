// The layout check's sections on fixture pages, in a browser. Every page gets S22-N1 to S22-N8
// and the neutrality rows, whatever its markup: there is one look and no switch.
//
// The pages in src/test/fixtures/layout-look-switch/ are served on a localhost origin through
// context.route (WebAuthn needs a secure context). home.html is a Home with data-screen="home";
// how.html has no data-screen root; seal.html is a stand-in /seal with the design.md hooks.
// Without a Chromium binary ($CHROMIUM_PATH, else /usr/bin/chromium) the browser tests are
// skipped; that is decided once, here, before any test runs.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { makeReport, pageSection, runFontCheck, runPhoneChecks, SEAL_PATHS, sealWalk } from "../../tools/qa/layout-check.mjs";
import { S22_RULE_IDS } from "../../tools/qa/layout-rules-22.mjs";

type Line = { kind: string; text: string };
type Seen = { kind: string; id: string; stage: string | null; text: string };

const REPO = resolve(__dirname, "../..");
const FIXTURES = join(REPO, "src/test/fixtures/layout-look-switch");
const ORIGIN = "http://localhost:4798";
const CHROMIUM = process.env.CHROMIUM_PATH ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : null);
const HAS_CHROMIUM = CHROMIUM !== null && existsSync(CHROMIUM);
const BROWSER_HOOK_TIMEOUT_MS = 120_000;
const SECTION_TIMEOUT_MS = 180_000;
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2" };

function fileFor(pathname: string, routes: Record<string, string>): string | null {
  if (pathname === "/base.css") return join(REPO, "src/test/fixtures/layout-22/base.css");
  if (pathname.startsWith("/fonts/") && !pathname.includes("..")) return join(REPO, "src/app/fonts", pathname.slice("/fonts/".length));
  return routes[pathname] ? join(FIXTURES, routes[pathname]) : null;
}

async function serve(context: BrowserContext, routes: Record<string, string>) {
  await context.route(`${ORIGIN}/**`, async (route) => {
    const file = fileFor(new URL(route.request().url()).pathname, routes);
    if (!file || !existsSync(file)) return route.fulfill({ status: 404, contentType: "text/html", body: "<!doctype html><title>Not found</title><h1>Not found</h1>" });
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
}

/** The printed lines as rows, each with the stage header printed above it. */
function seen(lines: Line[]): Seen[] {
  let stage: string | null = null;
  const out: Seen[] = [];
  for (const l of lines) {
    if (l.kind === "stage") {
      stage = l.text.replace(/^\s*\[[^\]]*\]\s*/, "");
      continue;
    }
    if (l.kind === "log") continue;
    out.push({ kind: l.kind, id: l.text.trim().split(/\s+/)[1], stage, text: l.text });
  }
  return out;
}

const s22At = (rows: Seen[], stage: string) => S22_RULE_IDS.filter((id) => rows.some((r) => r.id === id && r.stage === stage));

describe.skipIf(!HAS_CHROMIUM)("the layout check's sections on fixture pages", { timeout: SECTION_TIMEOUT_MS }, () => {
  let browser: Browser;
  let shotsDir: string;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: CHROMIUM ?? undefined, headless: true });
    shotsDir = mkdtempSync(join(tmpdir(), "one-look-shots-"));
  }, BROWSER_HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await browser?.close();
    if (shotsDir) rmSync(shotsDir, { recursive: true, force: true });
  }, BROWSER_HOOK_TIMEOUT_MS);

  /** A browser whose every new context serves `routes`, as the seal walk creates its own. */
  const serving = (routes: Record<string, string>) => ({
    newContext: async (options?: Parameters<Browser["newContext"]>[0]) => {
      const context = await browser.newContext(options);
      await serve(context, routes);
      return context;
    },
  });

  function sectionCtx() {
    const lines: Line[] = [];
    const rep = makeReport((line: Line) => lines.push(line));
    const ctx: Record<string, unknown> = { size: "390x844", w: 390, h: 844, base: ORIGIN, rep, stage: null, shotsDir };
    rep.setContext(ctx);
    return { lines, ctx };
  }

  async function withContext<T>(routes: Record<string, string>, fn: (context: BrowserContext) => Promise<T>) {
    const context = await serving(routes).newContext({ viewport: { width: 390, height: 844 } });
    try {
      return await fn(context);
    } finally {
      await context.close();
    }
  }

  it("landing: Home gets its shot, every S22 row and NT1", async () => {
    const { lines, ctx } = sectionCtx();
    await withContext({ "/": "home.html" }, (context) => pageSection(context, ctx, "landing"));
    const rows = seen(lines);
    expect(s22At(rows, "home")).toEqual(S22_RULE_IDS);
    expect(rows.some((r) => r.id === "shot" && r.stage === "home")).toBe(true);
    expect(rows.some((r) => r.id === "NT1" && r.stage === "home")).toBe(true);
    expect(rows.filter((r) => r.id === "walk")).toEqual([]);
  });

  it("a page with no data-screen root still gets every S22 row, and a walk BLOCKER that names the hook", async () => {
    const { lines, ctx } = sectionCtx();
    await withContext({ "/how-it-is-sealed": "how.html" }, (context) => pageSection(context, ctx, "how"));
    const rows = seen(lines);
    expect(s22At(rows, "how")).toEqual(S22_RULE_IDS);
    const walk = rows.filter((r) => r.id === "walk");
    expect(walk).toHaveLength(1);
    expect(walk[0].kind).toBe("blocker");
    expect(walk[0].text).toContain("/how-it-is-sealed has data-screen none on its root, want how");
    // The old Top_Bar and its hooks are not measured by any old rule; only S22 rows and NT1 print.
    expect(rows.every((r) => [...S22_RULE_IDS, "NT1", "NT2", "shot", "walk"].includes(r.id))).toBe(true);
  });

  it("sealWalk: the passkey path measures Letter, Questions, Seal, Confirm and Sealed", async () => {
    const { lines, ctx } = sectionCtx();
    const passkey = SEAL_PATHS.find((p: { key: string }) => p.key === "passkey");
    await sealWalk(serving({ "/seal": "seal.html" }), ctx, passkey);
    const rows = seen(lines);
    for (const stage of ["passkey/letter", "passkey/questions", "passkey/seal", "passkey/confirm", "passkey/sealed"]) {
      expect(s22At(rows, stage), stage).toEqual(S22_RULE_IDS);
    }
    expect(rows.filter((r) => r.id === "walk" && r.kind === "blocker")).toEqual([]);
    expect(rows.some((r) => r.id === "walk" && r.kind === "ok")).toBe(true);
  });

  it("sealWalk: a /seal with no data-screen is a walk BLOCKER, not a pass", async () => {
    const { lines, ctx } = sectionCtx();
    await sealWalk(serving({ "/seal": "how.html" }), ctx, SEAL_PATHS[0]);
    const walk = seen(lines).filter((r) => r.id === "walk");
    expect(walk.map((r) => r.kind)).toEqual(["blocker"]);
    expect(walk[0].text).toContain("cannot start");
  }, SECTION_TIMEOUT_MS);

  it("runPhoneChecks and runFontCheck give S22 results in the journey check's shape", async () => {
    await withContext({ "/": "home.html" }, async (context) => {
      const page = await context.newPage();
      await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
      const phone = await runPhoneChecks(page, "390x844", "/");
      expect(phone.map((r: { id: string }) => r.id)).toEqual(S22_RULE_IDS.filter((id) => id !== "S22-N8"));
      for (const r of phone) expect(r.detail).toMatch(/ threshold=design\.md S22-N\d$/);
      const font = await runFontCheck(page);
      expect(font).toMatchObject({ id: "S22-N8", name: "look-22" });
      expect(["pass", "fail"]).toContain(font.status);
    });
  });
});
