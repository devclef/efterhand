// The pure parts of tools/qa/product-walk.mjs (issue #144): the walk plan, the
// screen-to-mockup map and the report. The walks themselves need Chromium, a
// production build and Postgres, so the browser check below is skipped without them.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import * as walk from "../../tools/qa/product-walk.mjs";
import { backupKeyFragmentUrl } from "@/components/live/BackupKeyCard";
import { FIGURES_TIMEOUT_MS } from "@/components/live/figures-state";
import { buildCopyText, type SaveCopyInput } from "@/components/open/save-copy";
import { REVEAL_COPY } from "@/components/reveal/copy";
import { NEW_SCREENS, screenSteps } from "../../tools/qa/layout-screens-22.mjs";
import { QA_SEEDS, formatBackupKey, qaFixtures, qaFormatFixtures } from "../../tools/qa/qa-letters.mjs";

const ROOT = join(__dirname, "..", "..");

type Run = { id: string; walk: string; viewport: string; reducedMotion: boolean; input: string; width: number; height: number };

describe("walkPlan", () => {
  const plan: Run[] = walk.walkPlan();

  it("runs every walk at every viewport, once with reduced motion and once by keyboard", () => {
    for (const w of walk.WALKS) {
      const mine = plan.filter((r) => r.walk === w.key);
      for (const v of ["1440x900", "390x844", "320x640"]) {
        expect(mine.some((r) => r.viewport === v && !r.reducedMotion && r.input === "mouse")).toBe(true);
      }
      expect(mine.filter((r) => r.reducedMotion)).toHaveLength(1);
      expect(mine.filter((r) => r.input === "keyboard")).toHaveLength(1);
      expect(mine).toHaveLength(5);
    }
    expect(walk.WALKS.map((w: { key: string }) => w.key)).toEqual(["passkey", "formats", "backup-only"]);
  });

  it("gives every run its own id and size", () => {
    expect(new Set(plan.map((r) => r.id)).size).toBe(plan.length);
    for (const r of plan) expect(`${r.width}x${r.height}`).toBe(r.viewport);
  });

  it("follows the walks it is given", () => {
    const only = walk.walkPlan({ walks: [walk.WALKS[2]] });
    expect(only.every((r: Run) => r.walk === "backup-only")).toBe(true);
    expect(only).toHaveLength(5);
  });
});

describe("screen-to-mockup map", () => {
  it("has a row for every NEW_SCREENS screen", () => {
    for (const screen of NEW_SCREENS) expect(Object.keys(walk.SCREEN_MOCKUPS)).toContain(screen);
  });

  it("points only at mockups that exist", () => {
    for (const row of Object.values(walk.SCREEN_MOCKUPS)) {
      if (row === null) continue;
      for (const file of Object.values(row as Record<string, string>)) expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
  });

  it("uses spec 23 for Home and spec 22 elsewhere", () => {
    expect(walk.mockupFor("home")).toBe(".kiro/specs/23-in-hindsight/mockups/home.png");
    expect(walk.mockupFor("home", { width: 390 })).toBe(".kiro/specs/23-in-hindsight/mockups/home-phone.png");
    for (const screen of NEW_SCREENS) {
      const m = walk.mockupFor(screen);
      if (m !== null) expect(m.startsWith(".kiro/specs/22-one-of-a-kind/mockups/")).toBe(true);
    }
  });

  it("picks the phone, figures and repeated-screen mockups", () => {
    expect(walk.mockupFor("letter", { width: 320 })).toMatch(/write-phone\.png$/);
    expect(walk.mockupFor("seal", { width: 320 })).toMatch(/seal\.png$/);
    expect(walk.mockupFor("reveal", { figures: true })).toMatch(/reveal-numbers\.png$/);
    expect(walk.mockupFor("reveal saved", { width: 390, figures: true })).toMatch(/reveal-numbers-phone\.png$/);
    expect(walk.mockupFor("remember 2")).toMatch(/remember\.png$/);
    expect(walk.mockupFor("backup-only")).toBeNull();
    expect(walk.mockupFor("something else")).toBeNull();
  });
});

describe("buildReport", () => {
  const out = join(ROOT, "product-walk-shots");
  const rows = [
    { run: "passkey-1440x900-default", part: "home", screen: "home", shot: join(out, "passkey", "home", "01-home.png"), mockup: walk.mockupFor("home") },
    { run: "formats-390x844-default", part: "format 2 questions", screen: "backup-only", shot: join(out, "x.png"), mockup: null },
  ];

  it("has the table with each screenshot next to its mockup", () => {
    const md: string = walk.buildReport({ rows, failures: [], reportDir: out, root: ROOT });
    expect(md).toContain("| Run | Walk | Screen | Screenshot | Mockup |");
    expect(md).toContain('<img src="passkey/home/01-home.png"');
    expect(md).toContain('<img src="../.kiro/specs/23-in-hindsight/mockups/home.png"');
    expect(md).toMatch(/\| backup-only \| <img [^|]+> \| no mockup \|/);
    expect(md).toContain("## Failures");
    expect(md).toContain("None.");
  });

  it("lists every failure", () => {
    const failures = [
      { run: "backup-only-320x640-default", part: "seal", screen: "seal", message: "sealing ended on failed" },
      { run: "setup", part: "setup", screen: null, message: "no | pipe breaks the list" },
    ];
    const md: string = walk.buildReport({ rows, failures, reportDir: out, root: ROOT });
    const list = md.slice(md.indexOf("## Failures"));
    expect(list).toContain("- **backup-only-320x640-default** seal, on seal: sealing ended on failed");
    expect(list).toContain("on no screen: no \\| pipe breaks the list");
    expect(list).not.toContain("None.");
    expect(md).toContain("Failures: 2.");
  });
});

describe("the rest of the pure parts", () => {
  it("has Remember answers for every QA seed, a number for each number question", () => {
    for (const seed of QA_SEEDS) {
      const r = walk.rememberAnswers(seed.fixture);
      expect(r.answers.length).toBeGreaterThan(0);
    }
    expect(walk.rememberAnswers("v3-backup")).toEqual({ answers: ["Remembered for the product walk", "12"], figures: true });
    expect(walk.rememberAnswers("v2-passkey").figures).toBe(false);
  });

  it("unlocks a passkey seed with the passkey button, and a backup seed with the key", () => {
    expect(screenSteps("unlock", { unlockWith: "passkey" })).toEqual([{ op: "click", role: "button", name: "Unlock with your passkey" }]);
    expect(screenSteps("unlock", { unlockWith: "backup", backupKey: "K" }).map((s: { op: string }) => s.op)).toEqual(["click", "fill", "click"]);
  });

  it("expects no \"You wrote\" on a format 1 Reveal, and both texts on formats 2 and 3", () => {
    const texts = (steps: { op: string; text?: string }[]) => steps.map((s) => `${s.op}:${s.text}`);
    for (const seed of QA_SEEDS) {
      if (seed.stillSealed) continue;
      const w = walk.openingWalk(seed, walk.rememberAnswers(seed.fixture).answers);
      const got = texts(screenSteps("reveal", w));
      if (seed.format === 1) {
        expect(got, seed.fixture).toEqual(["expectText:You remembered", "expectAbsentText:You wrote"]);
      } else {
        expect(got, seed.fixture).toEqual(["expectText:You remembered", "expectText:You wrote"]);
      }
    }
    expect(QA_SEEDS.some((s) => s.format === 1 && !s.stillSealed)).toBe(true);
    // The layout check passes no format, so it still needs both.
    expect(texts(screenSteps("reveal"))).toEqual(["expectText:You remembered", "expectText:You wrote"]);
  });

  it("wants the seed's own letter in the file from Save a copy", () => {
    const fixtures = [...qaFixtures(0), ...qaFormatFixtures(0)];
    for (const f of fixtures) {
      const copy = buildCopyText({
        payload: f.payload,
        record: { answers: [] },
        header: { sealedAt: f.sealedAt, opensAt: f.opensAt },
        envelopeHash: "0".repeat(64),
        timeZone: "UTC",
      } as unknown as SaveCopyInput);
      expect(() => walk.checkSavedCopy(copy, f.fixture), f.fixture).not.toThrow();
      // Another seed's copy, or one with the letter left out, fails.
      for (const other of fixtures.filter((x) => x !== f)) {
        expect(() => walk.checkSavedCopy(copy, other.fixture), other.fixture).toThrow(/does not hold the letter text/);
      }
      expect(() => walk.checkSavedCopy(copy.replace(walk.seedLetterText(f.fixture), ""), f.fixture)).toThrow();
    }
    expect(() => walk.seedLetterText("nope")).toThrow(/no QA seed/);
  });

  it("waits for the Reveal's own loading text, for longer than the page's request can take", () => {
    expect(walk.FIGURES_LOADING_TEXT).toBe(REVEAL_COPY.nowLoading);
    expect(walk.FIGURES_WAIT_MS).toBeGreaterThan(FIGURES_TIMEOUT_MS);
  });

  it("never passes an inherited MIGRATE_DATABASE_URL to the app", () => {
    const qa = "postgres://x@127.0.0.1/efterhand_qa";
    const env = walk.appEnv(4123, { DATABASE_URL: qa, MIGRATE_DATABASE_URL: "postgres://owner@db/efterhand" });
    expect(env.MIGRATE_DATABASE_URL).toBe(qa);
    expect(env.DATABASE_URL).toBe(qa);
    const bare = walk.appEnv(4123, { MIGRATE_DATABASE_URL: "postgres://owner@db/efterhand" });
    expect("MIGRATE_DATABASE_URL" in bare).toBe(false);
  });

  it("never turns on a demo or simulated mode", () => {
    const env = walk.appEnv(4123, { DATABASE_URL: "postgres://x@127.0.0.1/efterhand_qa" });
    expect(env).toMatchObject({ RP_ID: "localhost", APP_ORIGIN: "http://localhost:4123", PORT: "4123" });
    expect(Object.keys(env).some((k) => /SIMULATED|DEMO|REAL_SEALING/i.test(k))).toBe(false);
  });

  it("names a throwaway database and a random password for the container", () => {
    const args: string[] = walk.postgresRunArgs({ name: "n", port: 5999, password: "pw" });
    expect(args).toContain("POSTGRES_DB=efterhand_qa");
    expect(args).toContain("127.0.0.1:5999:5432");
    expect(args).toContain("--rm");
  });

  it("parses its options and refuses unknown walks", () => {
    expect(walk.parseArgs([])).toMatchObject({ out: "product-walk-shots", skipBuild: false });
    expect(walk.parseArgs(["--walks", "formats", "--skip-build"])).toMatchObject({ walks: ["formats"], skipBuild: true });
    expect(() => walk.parseArgs(["--walks", "demo"])).toThrow(/unknown walk/);
  });

  it("keeps the screenshots in a git-ignored folder", () => {
    const shot: string = walk.shotPath(join(ROOT, "product-walk-shots"), "passkey-320x640-keyboard", "first letter", 3, "remember 2");
    expect(shot).toBe(join(ROOT, "product-walk-shots", "passkey-320x640-keyboard", "first-letter", "03-remember-2.png"));
    const ignored = spawnSync("git", ["check-ignore", "-q", shot], { cwd: ROOT });
    expect(ignored.status).toBe(0);
  });
});

describe("the QR link", () => {
  const key = formatBackupKey(Uint8Array.from({ length: 16 }, (_, i) => i * 11));
  const bare = key.replace(/-/g, "");

  it("opens a past-dated backup key seed, and leaves a typed one in every format", () => {
    const typed = QA_SEEDS.filter((s) => s.unlock === "backup" && !s.stillSealed);
    expect(typed.map((s) => s.fixture)).toContain(walk.QR_SEED);
    for (const format of [1, 2, 3]) {
      expect(typed.some((s) => s.format === format && s.fixture !== walk.QR_SEED), `format ${format}`).toBe(true);
    }
  });

  it("is the link the backup key card's QR code holds", () => {
    const id = "A".repeat(22);
    expect(walk.qrLink("http://localhost:4123", { link: `/l/${id}`, backupKey: key })).toBe(
      backupKeyFragmentUrl("http://localhost:4123", id, key),
    );
  });

  it("unlocks without typing the key", () => {
    const w = walk.openingWalk({ unlock: "backup", format: 2, backupKey: key }, [], { fromLink: true });
    expect(screenSteps("unlock", w)).toEqual([{ op: "click", role: "button", name: "Unlock with this key" }]);
  });

  it("wants the key in the field and out of the address bar, and never names it", () => {
    expect(() => walk.checkLinkKey({ field: bare, hash: "", key })).not.toThrow();
    const bad = [
      { field: "", hash: "", key },
      { field: bare.slice(1), hash: "", key },
      { field: bare, hash: `#k=${bare}`, key },
    ];
    for (const input of bad) {
      let message = "";
      try {
        walk.checkLinkKey(input);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).not.toBe("");
      expect(message).not.toContain(bare.slice(1));
    }
  });

  it("takes keys out of messages and leaves the rest", () => {
    const id = "Ab3_".repeat(5) + "xy";
    expect(walk.withoutKeys(`page.goto: net::ERR_FAILED at http://localhost:1/l/${id}#k=${bare}`)).toBe(
      `page.goto: net::ERR_FAILED at http://localhost:1/l/${id}#k=[key]`,
    );
    expect(walk.withoutKeys(`typed ${key}, then ${bare}.`)).toBe("typed [key], then [key].");
    expect(walk.withoutKeys("data-screen is unlock after 30 s")).toBe("data-screen is unlock after 30 s");
  });
});

const CHROMIUM = process.env.CHROMIUM_PATH ?? "/usr/bin/chromium";
const hasBrowser = existsSync(CHROMIUM) && existsSync(join(ROOT, "node_modules", "playwright-core"));

describe.skipIf(!hasBrowser)("keyboard steps in a browser", () => {
  it("fills, ticks and presses with Tab, Enter and Space only", async () => {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true });
    try {
      const page = await browser.newPage();
      await page.setContent(
        '<input name="letter-name"><label><input type="checkbox" name="backup"> b</label><button data-primary onclick="document.body.dataset.done=1">Go</button>',
      );
      await walk.runStepsByKeyboard(page, [
        { op: "fill", sel: '[name="letter-name"]', text: "typed" },
        { op: "check", sel: '[name="backup"]' },
        { op: "click", sel: "[data-primary]" },
      ]);
      expect(await page.inputValue('[name="letter-name"]')).toBe("typed");
      expect(await page.isChecked('[name="backup"]')).toBe(true);
      expect(await page.evaluate(() => document.body.dataset.done)).toBe("1");
    } finally {
      await browser.close();
    }
  });

  it("waits for the figures to load, and covers only a filled key field", async () => {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true });
    try {
      const page = await browser.newPage();
      await page.setContent(
        `<input name="backup-key"><table><tr data-figure-row><td><span data-now-message>${REVEAL_COPY.nowLoading}</span></td></tr></table>`,
      );
      await expect(walk.waitForFigures(page, 300)).rejects.toThrow(/still says it is loading/);
      await page.evaluate(() => {
        setTimeout(() => (document.querySelector("[data-now-message]")!.textContent = "Loaded"), 200);
      });
      await walk.waitForFigures(page, 5000);
      expect(await page.textContent("[data-now-message]")).toBe("Loaded");

      expect(await walk.filledKeyFields(page)).toHaveLength(0);
      await page.fill('[name="backup-key"]', "x");
      expect(await walk.filledKeyFields(page)).toHaveLength(1);
    } finally {
      await browser.close();
    }
  });

  it("gives a PRF output on the page the letters open on, from the passkey seedPasskey made", async () => {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true });
    try {
      const run = { width: 390, height: 844, reducedMotion: false };
      const { page } = await walk.newContext(browser, run, { prf: true });
      // WebAuthn needs a secure origin; localhost is one, so serve a blank page there.
      await page.route("http://localhost/**", (route: { fulfill: (r: { contentType: string; body: string }) => Promise<void> }) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>walk</title>" }));
      await page.goto("http://localhost/", { waitUntil: "load" });
      const passkey = await walk.seedPasskey(page);
      expect(passkey.rpId).toBe("localhost");
      const salt = new Uint8Array(32).fill(7);
      const out: Uint8Array = await passkey.evaluate(salt);
      expect(out).toHaveLength(32);
      // The same check as the unlock screen runs, on the same page after a navigation.
      await page.goto("http://localhost/l/next", { waitUntil: "load" });
      const again = await page.evaluate(
        async ({ id, s }: { id: number[]; s: number[] }) => {
          const got = (await navigator.credentials.get({
            publicKey: {
              challenge: crypto.getRandomValues(new Uint8Array(32)),
              rpId: location.hostname,
              allowCredentials: [{ type: "public-key", id: new Uint8Array(id) }],
              userVerification: "required",
              extensions: { prf: { eval: { first: new Uint8Array(s) } } },
            },
          })) as PublicKeyCredential;
          const first = (got.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer } } }).prf?.results?.first;
          return first ? first.byteLength : 0;
        },
        { id: Array.from(passkey.credentialId as Uint8Array), s: Array.from(salt) },
      );
      expect(again).toBe(32);
    } finally {
      await browser.close();
    }
  });
});
