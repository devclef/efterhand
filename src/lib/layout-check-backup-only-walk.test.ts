// The backup key only walk on the new Seal screen (GitHub issue #118). The walk holds the wax,
// the passkey prompt fails fast on a Chrome DevTools virtual authenticator without PRF, and
// Nothing was sealed ("This device cannot lock a letter with a passkey") goes on through
// "Seal with a backup key" to Backup key only and Sealed. The fixture page carries only the
// design.md hooks and calls navigator.credentials.create; it has no [data-backup-only-start].
//
// The page is served on a localhost origin through context.route, because WebAuthn needs a
// secure context. Without a Chromium binary ($CHROMIUM_PATH, else /usr/bin/chromium) the
// browser tests are skipped; that is decided once, here, before any test runs.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { makeReport, SEAL_PATHS, sealWalk, sealWalkChoices } from "../../tools/qa/layout-check.mjs";
import { SCREEN_ACTION_MS, SCREEN_CHANGE_MS, runScreenSteps, screenSteps, waitForScreenChange, walkScreens } from "../../tools/qa/layout-screens-22.mjs";

type Line = { kind: string; text: string };
type Step = { op: string; sel?: string; name?: unknown };

const REPO = resolve(__dirname, "../..");
const FIXTURES = join(REPO, "src/test/fixtures/layout-look-switch");
const ORIGIN = "http://localhost:4799";
const CHROMIUM = process.env.CHROMIUM_PATH ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : null);
const HAS_CHROMIUM = CHROMIUM !== null && existsSync(CHROMIUM);
const BROWSER_HOOK_TIMEOUT_MS = 120_000;
const WALK_TIMEOUT_MS = 180_000;
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2" };
const BACKUP_ONLY = SEAL_PATHS.find((p: { passkey: boolean }) => p.passkey === false);

describe("the backup key only walk's steps on the new screens", () => {
  it("is the backup key only path in SEAL_PATHS", () => {
    expect(BACKUP_ONLY).toMatchObject({ key: "backup-only", label: "with the backup key only" });
  });

  it("holds the wax on Seal and never looks for [data-backup-only-start]", () => {
    const steps = screenSteps("seal", sealWalkChoices(BACKUP_ONLY)) as Step[];
    expect(steps.some((s) => s.sel === "[data-backup-only-start]")).toBe(false);
    expect(steps.find((s) => s.op === "hold")?.sel).toBe("[data-press]");
    expect(steps.find((s) => s.sel === '[name="backup"]')?.op).toBe("check");
  });

  it("takes Seal with a backup key on Nothing was sealed, not Try again", () => {
    const [step] = screenSteps("failed", sealWalkChoices(BACKUP_ONLY)) as Step[];
    expect(step.op).toBe("click");
    const name = step.name as RegExp;
    expect(name.test("Seal with a backup key")).toBe(true);
    expect(name.test("Seal with a backup key instead")).toBe(true);
    expect(name.test("Try again")).toBe(false);
  });
});

// A stand-in page for the hold step: `screen` is data-screen, `press` whether [data-press] shows.
function fakePage(state: { screen: string; press: boolean }) {
  const held: string[] = [];
  const locator = (sel: string) => {
    const loc = {
      first: () => loc,
      isVisible: async () => (sel === "[data-press]" ? state.press : false),
      hover: async () => {
        if (sel !== "[data-press]" || !state.press) throw new Error(`hover on hidden ${sel}`);
      },
      boundingBox: async () => (state.press ? { x: 0, y: 0, width: 160, height: 160 } : null),
    };
    return loc;
  };
  const page = {
    locator,
    evaluate: async () => ({ screen: state.screen, sign: `${state.screen}||` }),
    mouse: { move: async () => {}, down: async () => held.push("down"), up: async () => held.push("up") },
  };
  return { page, held };
}

describe("the hold step on Seal when the screen moves on by itself", () => {
  const steps = () => screenSteps("seal", sealWalkChoices(BACKUP_ONLY)).filter((s: Step) => s.op === "hold");

  it("stops the steps without waiting when data-screen has left seal", async () => {
    const { page, held } = fakePage({ screen: "failed", press: false });
    const t = Date.now();
    await runScreenSteps(page, steps());
    expect(held).toEqual([]);
    expect(Date.now() - t).toBeLessThan(SCREEN_ACTION_MS);
  });

  it("holds [data-press] when it shows", async () => {
    const { page, held } = fakePage({ screen: "seal", press: true });
    await runScreenSteps(page, steps().map((s: Step) => ({ ...s, ms: 1 })));
    expect(held).toEqual(["down", "up"]);
  });

  it("names the selector when Seal stays and nothing can be held", async () => {
    const { page } = fakePage({ screen: "seal", press: false });
    await expect(runScreenSteps(page, steps())).rejects.toThrow(/nothing to hold: \[data-press\]/);
  }, SCREEN_ACTION_MS * 2);
});

async function serve(context: BrowserContext) {
  await context.route(`${ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    let file: string | null = null;
    if (pathname === "/seal") file = join(FIXTURES, "seal-backup-only.html");
    else if (pathname === "/base.css") file = join(REPO, "src/test/fixtures/layout-22/base.css");
    else if (pathname.startsWith("/fonts/") && !pathname.includes("..")) file = join(REPO, "src/app/fonts", pathname.slice("/fonts/".length));
    if (!file || !existsSync(file)) return route.fulfill({ status: 404, contentType: "text/html", body: "<!doctype html><title>Not found</title><h1>Not found</h1>" });
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
}

async function addNoPrfAuthenticator(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: false, automaticPresenceSimulation: true },
  });
}

describe.skipIf(!HAS_CHROMIUM)("the backup key only walk in a browser", { timeout: WALK_TIMEOUT_MS }, () => {
  let browser: Browser;
  let shotsDir: string;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: CHROMIUM ?? undefined, headless: true });
    shotsDir = mkdtempSync(join(tmpdir(), "backup-only-walk-shots-"));
  }, BROWSER_HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await browser?.close();
    if (shotsDir) rmSync(shotsDir, { recursive: true, force: true });
  }, BROWSER_HOOK_TIMEOUT_MS);

  it("walkScreens: Seal, Nothing was sealed, Backup key only, Sealed, each change within SCREEN_CHANGE_MS", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    try {
      await serve(context);
      const page = await context.newPage();
      await addNoPrfAuthenticator(context, page);
      await page.goto(`${ORIGIN}/seal`, { waitUntil: "load" });
      const before = await walkScreens(page, { letter: "A letter for the walk." }, { until: ["seal"] });
      expect(before.ended).toBe("seal");

      const waits: number[] = [];
      const failedText: string[] = [];
      const start = Date.now();
      const r = await walkScreens(page, sealWalkChoices(BACKUP_ONLY), {
        until: ["sealed"],
        onScreen: async (screen: string) => {
          if (screen === "failed") failedText.push(await page.locator("main").innerText());
        },
        wait: async (p: Page, sign: string) => {
          const t = Date.now();
          const next = await waitForScreenChange(p, sign, SCREEN_CHANGE_MS);
          waits.push(Date.now() - t);
          return next;
        },
      });
      expect(r.ended).toBe("sealed");
      const seen = r.trail.filter((s: string, i: number) => s !== r.trail[i - 1]);
      expect(seen).toEqual(["seal", "failed", "backup-only", "sealed"]);
      expect(failedText.join(" ")).toContain("This device cannot lock a letter with a passkey");
      for (const ms of waits) expect(ms).toBeLessThan(SCREEN_CHANGE_MS);
      expect(Date.now() - start).toBeLessThan(SCREEN_CHANGE_MS);
    } finally {
      await context.close();
    }
  });

  it("sealWalk: the backup key only path measures Seal, Nothing was sealed, Backup key only and Sealed", async () => {
    const lines: Line[] = [];
    const rep = makeReport((line: Line) => lines.push(line));
    const ctx: Record<string, unknown> = { size: "390x844", w: 390, h: 844, base: ORIGIN, rep, stage: null, shotsDir };
    rep.setContext(ctx);
    const serving = {
      newContext: async (options?: Parameters<Browser["newContext"]>[0]) => {
        const context = await browser.newContext(options);
        await serve(context);
        return context;
      },
    };
    const start = Date.now();
    await sealWalk(serving, ctx, BACKUP_ONLY);
    const stages = lines.filter((l) => l.kind === "stage").map((l) => l.text.replace(/^\s*\[[^\]]*\]\s*/, ""));
    for (const screen of ["seal", "failed", "backup-only", "sealed"]) expect(stages, screen).toContain(`backup-only/${screen}`);
    expect(lines.filter((l) => l.kind === "blocker" && /^\s*BLOCKER walk/.test(l.text))).toEqual([]);
    expect(lines.some((l) => l.kind === "ok" && /sealed with the backup key only/.test(l.text))).toBe(true);
    expect(Date.now() - start).toBeLessThan(SCREEN_CHANGE_MS * 3);
  });
});
