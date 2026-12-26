/**
 * QA walk for sealing with the backup key only (spec 20, Part A; spec 22).
 * Skipped unless WALK=1 and DATABASE_URL is set, and skipped per test when the
 * app or a Chromium browser cannot be reached.
 *
 * The screen is reached the way a writer reaches it: from the failure screen of a
 * device whose passkey can't lock a letter (after the hold and Confirm), or of a
 * first prompt that was refused. Each check loads /seal afresh, at both sizes.
 *
 * The checks are:
 *   a      starting the backup key opens no more prompts and calls no letter route
 *   b      "Back" goes back to the failure screen, with focus on its heading
 *   c      after a second start, the tick and "Seal with this key": no more prompts,
 *          the prepare and seal routes only, no pattern before the server's answer,
 *          and the stored letter opens to what was written
 *   d      the backup key card shows the key from the backup key screen
 *   e      from the cancelled screen, "Seal with a backup key instead" ends in a
 *          stored letter that opens with the key
 *   f      "Back" keeps the name, letter, question, answer, date and colour
 *   g      "Seal with this key" is held until the box is ticked
 *   h      the Sealed screen (`sealed-screen-walk.ts`): the letter is not under Your
 *          letters, the key on its card opens it, and Done goes to Your letters
 *   real   the letter link shows the still-sealed state and no letter content
 *   leak   the key check below notices a key on each way out
 *
 * Checks a, c, d, e, h and real end by looking for the shown key: it may not be in a
 * request, the console, a page URL, a cookie or browser storage. Screenshots of the failure and
 * backup key screens go to `qa-shots/backup-only-walk/`, which git ignores.
 *
 * How to run by hand, against a production build with a throwaway database whose
 * name contains "test" or "qa":
 *   WALK=1 DATABASE_URL=<url> npx vitest run src/test/integration/backup-only-walk.test.ts
 * The app runs at WALK_BASE_URL with that DATABASE_URL, RP_ID=localhost and
 * APP_ORIGIN=http://localhost:3000.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";

import type { Browser, BrowserContext, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";

import { LIVE_COPY } from "../../components/live/copy";
import { SEAL_PRESS_HOLD_MS } from "../../components/live/press/constants";
import { OPEN_COPY } from "../../components/open/copy";
import { WRITE_COPY } from "../../components/write/copy";
import { parseBackupKey } from "../../lib/crypto";
import { encodeBase64url } from "../../lib/seal-format";
import {
  PASSKEY_INIT_SCRIPT,
  SEAL_ORDER_INIT_SCRIPT,
  WALK_BASE_URL,
  WALK_SIZES,
  asOwnClient,
  attachPrfAuthenticator,
  launchWalkBrowser,
  letterIdFromCard,
  openKeyCard,
  openStoredLetter,
  passkeyCalls,
  saveShot,
  sealOrder,
} from "./live-walk-helpers";
import { walkEnabled } from "./live-walk-matrix";
import { pressDone, walkSealedScreen } from "./sealed-screen-walk";

const WALK_LETTER = "Backup walk letter: I will check the bus fare again next autumn.";
const WALK_QUESTION = "What did you hope for the year ahead, the day you sealed this?";
const WALK_ANSWER = "Backup walk answer: a quieter year and more time outdoors.";

const WALK_NAME = "Backup walk letter name";
const WALK_WAX = "blue";

/** Folder for the screenshots of this walk. Git-ignored (`qa-shots/`). */
const SHOTS_DIR = path.resolve("qa-shots", "backup-only-walk");

type Cause = "cannot_lock" | "cancelled";
const failureOf = (cause: Cause) => `[data-live-failure="${cause}"]`;
const FAILURE = failureOf("cannot_lock");
const FAILURE_COPY = {
  cannot_lock: { text: WRITE_COPY.failedCannotLock, backupKey: WRITE_COPY.sealWithBackupKey },
  cancelled: { text: WRITE_COPY.failedCancelled, backupKey: WRITE_COPY.sealWithBackupKeyInstead },
} as const;
const FALLBACK = '[data-live-fallback="backup"]';
/** The prompts of the hold and of Confirm. Nothing after them may open one. */
const PROMPTS = ["create", "get"];

/** Key text as the user sees it, with spaces and hyphens removed, for comparing. */
function normaliseKey(text: string): string {
  return text.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** What left the page, or stayed in the browser, by the way it went. */
type Traces = Record<"requests" | "console" | "addresses" | "storage", string[]>;

/** Record every request, console line and page address from now on. */
function watch(page: Page): Traces {
  const traces: Traces = { requests: [], console: [], addresses: [], storage: [] };
  page.on("request", (request) => {
    traces.requests.push(request.url(), JSON.stringify(request.headers()), request.postData() ?? "");
  });
  page.on("console", (message) => traces.console.push(message.text()));
  page.on("pageerror", (error) => traces.console.push(`${error.message} ${error.stack ?? ""}`));
  page.on("framenavigated", (frame) => traces.addresses.push(frame.url()));
  return traces;
}

/** Add what the browser holds now: the address, cookies and storage. */
async function readBrowser(page: Page, traces: Traces): Promise<void> {
  traces.addresses.push(page.url(), await page.evaluate(() => JSON.stringify(history.state) ?? ""));
  traces.storage.push(JSON.stringify(await page.context().cookies()));
  const held = await page.evaluate(async () => ({
    local: JSON.stringify(localStorage),
    session: JSON.stringify(sessionStorage),
    databases: (await indexedDB.databases()).map(({ name }) => name ?? ""),
    caches: await caches.keys(),
  }));
  traces.storage.push(held.local, held.session);
  // The app has neither, so there is nothing in them to read.
  expect(held.databases, "IndexedDB databases").toEqual([]);
  expect(held.caches, "caches").toEqual([]);
}

/** Which ways out hold this key: with hyphens, without, or its bytes in base64url. */
function leaksOf(traces: Traces, keyText: string): string[] {
  const parsed = parseBackupKey(keyText);
  if (!parsed.ok) throw new Error("the key on the screen does not parse");
  const forms = [keyText, keyText.replaceAll("-", ""), encodeBase64url(parsed.key)].map((form) => form.toLowerCase());
  return Object.entries(traces)
    .filter(([, texts]) => texts.some((text) => forms.some((form) => text.toLowerCase().includes(form))))
    .map(([way]) => way);
}

/** The key the backup key screen shows, as it is printed. */
async function shownKey(page: Page): Promise<string> {
  return (await page.locator("[data-live-key] > span").allTextContents()).join("-");
}

/** The opening date the Seal screen holds. */
const openingDate = (page: Page) => page.locator('[name="opens-on"]').inputValue();

/**
 * Write a letter, pick a date and a colour, press the seal and confirm, up to the
 * failure screen. Returns the picked date.
 */
async function openFailure(page: Page, cause: Cause): Promise<string> {
  await page.goto(`${WALK_BASE_URL}/seal`);
  await page.locator('[name="letter-name"]').fill(WALK_NAME);
  await page.locator('[name="letter"]').fill(WALK_LETTER);
  await button(page, WRITE_COPY.next).click();
  await page.locator('[name="question-1"]').fill(WALK_QUESTION);
  await page.locator('[name="answer-1"]').fill(WALK_ANSWER);
  await button(page, WRITE_COPY.next).click();

  // Neither is what the screen starts with.
  const firstDate = await openingDate(page);
  await button(page, WRITE_COPY.openLater).click();
  const opensOn = await openingDate(page);
  expect(opensOn > firstDate, "a later date").toBe(true);
  await page.locator(`input[type="radio"][value="${WALK_WAX}"]`).check();

  const press = page.locator('[data-screen="seal"] [data-press]');
  await press.scrollIntoViewIfNeeded();
  const box = await press.boundingBox();
  if (!box) throw new Error("the wax has no size on screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(SEAL_PRESS_HOLD_MS + 200);
  await page.mouse.up();
  if (cause === "cannot_lock") await button(page, WRITE_COPY.confirmPasskey).click();
  const failure = page.locator(failureOf(cause));
  await failure.waitFor({ state: "visible", timeout: 10_000 });
  await failure.getByText(FAILURE_COPY[cause].text, { exact: true }).waitFor({ state: "visible" });
  return opensOn;
}

/** From the failure screen to the backup key screen. */
async function startBackupOnly(page: Page, cause: Cause = "cannot_lock"): Promise<void> {
  await button(page, FAILURE_COPY[cause].backupKey).click();
  await page.locator(FALLBACK).waitFor({ state: "visible", timeout: 10_000 });
}

/** Open the stored letter with this key, and check it holds everything that was written. */
async function expectStored(letterId: string, keyText: string, opensOn: string): Promise<void> {
  const { payload, envelope } = await openStoredLetter(process.env.DATABASE_URL ?? "", letterId, keyText);
  expect(payload).toMatchObject({ name: WALK_NAME, letter_text: WALK_LETTER });
  expect(payload.recall_questions).toMatchObject([{ text: WALK_QUESTION, sealed_answer: WALK_ANSWER }]);
  const stored = JSON.parse(envelope);
  expect(stored.wax, "the colour").toBe(WALK_WAX);
  expect(stored.wrappedDeks.map((wrap: { factor: string }) => wrap.factor), "the keys").toEqual(["backup"]);
  // Midnight where the browser is, which is where this test runs.
  expect(new Date(stored.opensAt).getTime(), "the date").toBe(new Date(`${opensOn}T00:00:00`).getTime());
}

/** Tick, seal, and go on to Sealed. */
async function sealToSealed(page: Page): Promise<void> {
  await page.locator(`${FALLBACK} input[type="checkbox"]`).check();
  await button(page, LIVE_COPY.sealWithKey).click();
  // The pattern is drawn a moment after the server's answer.
  await page.locator('[data-screen="seal"] [data-wax="sealed"]').waitFor({ state: "visible", timeout: 60_000 });
  await button(page, WRITE_COPY.continueOn).click();
  await page.locator('[data-screen="sealed"]').waitFor({ state: "visible", timeout: 10_000 });
}

/** As `sealToSealed`. Returns the letter's ID from its card. */
async function sealWithKey(page: Page): Promise<string> {
  await sealToSealed(page);
  return letterIdFromCard(page);
}

const WALK_ON = walkEnabled(process.env) && Boolean(process.env.DATABASE_URL);

describe.skipIf(!WALK_ON).each(WALK_SIZES)("Backup-only seal QA walk at $width x $height", (size) => {
  const shot = (page: Page, name: string) => saveShot(page, SHOTS_DIR, name, size.width, size.height);
  let browser: Browser | null = null;
  let appUp = false;

  beforeAll(async () => {
    mkdirSync(SHOTS_DIR, { recursive: true });
    appUp = await fetch(`${WALK_BASE_URL}/api/health`).then((response) => response.ok, () => false);
    browser = await launchWalkBrowser().catch(() => null);
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  });

  /** What one check gets: the letter routes called since the page loaded, and the date it picked. */
  type Walk = { page: Page; requests: string[]; traces: Traces; opensOn: string };

  /** Run one check on the failure screen in a fresh context. */
  async function onFailure(ctx: TestContext, run: (walk: Walk) => Promise<void>, cause: Cause = "cannot_lock"): Promise<void> {
    if (browser === null || !appUp) return ctx.skip();
    const context: BrowserContext = await browser.newContext({ viewport: size });
    try {
      await asOwnClient(context);
      await context.addInitScript(PASSKEY_INIT_SCRIPT);
      await context.addInitScript(SEAL_ORDER_INIT_SCRIPT);
      const page = await context.newPage();
      // Without a verified user the browser refuses the prompt, as it does when it is closed.
      await attachPrfAuthenticator(page, false, cause !== "cancelled");
      const requests: string[] = [];
      page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith("/api/letters")) requests.push(pathname);
      });
      const traces = watch(page);
      const opensOn = await openFailure(page, cause);
      await run({ page, requests, traces, opensOn });
    } finally {
      await context.close();
    }
  }

  /** The key was seen on no way out, up to now. */
  async function expectKeyKept(page: Page, traces: Traces, keyText: string): Promise<void> {
    await readBrowser(page, traces);
    expect(traces.requests.length, "recorded requests").toBeGreaterThan(0);
    expect(leaksOf(traces, keyText), "ways out that hold the key").toEqual([]);
  }

  it("check a: starting the backup key makes no prompt and no letter request", async (ctx) => {
    await onFailure(ctx, async ({ page, requests, traces }) => {
      await shot(page, "failed-cannot-lock");
      await startBackupOnly(page);
      await shot(page, "backup-only");
      await page.waitForTimeout(1_000);
      expect(await passkeyCalls(page), "passkey prompts").toEqual(PROMPTS);
      expect(requests, "letter requests").toEqual([]);
      await expectKeyKept(page, traces, await shownKey(page));
    });
  }, 120_000);

  it("check b: Back returns to the failure screen with focus on its heading", async (ctx) => {
    await onFailure(ctx, async ({ page, requests }) => {
      await startBackupOnly(page);
      await button(page, WRITE_COPY.back).click();
      await page.locator(FAILURE).waitFor({ state: "visible", timeout: 10_000 });
      await page.waitForFunction(
        () => document.activeElement?.hasAttribute("data-step-heading") === true,
        undefined,
        { timeout: 5_000 },
      );
      expect(requests, "letter requests").toEqual([]);
    });
  }, 120_000);

  it("check c: a second start seals what was written, with no more prompts", async (ctx) => {
    await onFailure(ctx, async ({ page, requests, traces, opensOn }) => {
      await startBackupOnly(page);
      const firstKey = await shownKey(page);
      await button(page, WRITE_COPY.back).click();
      await startBackupOnly(page);
      const key = await shownKey(page);
      expect((await page.locator("[data-live-key]").textContent()) ?? "", "the key in its groups").toBe(key.replaceAll("-", ""));
      expect(key, "a new key for each start").not.toBe(firstKey);
      const letterId = await sealWithKey(page);
      expect(await passkeyCalls(page), "passkey prompts").toEqual(PROMPTS);
      expect(requests, "letter requests").toEqual(["/api/letters/prepare", "/api/letters/seal"]);
      expect(await sealOrder(page), "the server's answer, then the pattern").toEqual(["stored", "sealed"]);
      await expectStored(letterId, key, opensOn);
      for (const shown of [firstKey, key]) await expectKeyKept(page, traces, shown);
    });
  }, 150_000);

  it("check d: the backup key card shows the key from the backup key screen", async (ctx) => {
    await onFailure(ctx, async ({ page, traces }) => {
      await startBackupOnly(page);
      const key = await shownKey(page);
      expect(normaliseKey(key).length, "the key's length").toBeGreaterThan(0);
      await sealWithKey(page);
      await openKeyCard(page);
      const card = (await page.locator("[data-live-backup-card]").textContent()) ?? "";
      expect(normaliseKey(card).includes(normaliseKey(key)), "the card holds the key").toBe(true);
      await expectKeyKept(page, traces, key);
    });
  }, 150_000);

  it("check e: from the cancelled screen, the backup key seals a letter that opens with it", async (ctx) => {
    await onFailure(ctx, async ({ page, requests, traces, opensOn }) => {
      await shot(page, "failed-cancelled");
      expect(await passkeyCalls(page), "the refused prompt").toEqual(["create"]);
      await startBackupOnly(page, "cancelled");
      const key = await shownKey(page);
      expect(requests, "letter requests before the seal").toEqual([]);
      const letterId = await sealWithKey(page);
      expect(await passkeyCalls(page), "passkey prompts").toEqual(["create"]);
      expect(requests, "letter requests").toEqual(["/api/letters/prepare", "/api/letters/seal"]);
      await expectStored(letterId, key, opensOn);
      await expectKeyKept(page, traces, key);
    }, "cancelled");
  }, 150_000);

  it.for(["cannot_lock", "cancelled"] as const)(
    "check f: Back keeps everything typed and picked (%s)",
    { timeout: 120_000 },
    async (cause, ctx) => {
      await onFailure(ctx, async ({ page, requests, opensOn }) => {
        await startBackupOnly(page, cause);
        await button(page, WRITE_COPY.back).click();
        await page.locator(failureOf(cause)).waitFor({ state: "visible", timeout: 10_000 });
        await button(page, WRITE_COPY.tryAgain).click();
        await page.locator('[data-screen="seal"]').waitFor({ state: "visible" });
        expect(await openingDate(page), "the date").toBe(opensOn);
        expect(await page.locator(`input[type="radio"][value="${WALK_WAX}"]`).isChecked(), "the colour").toBe(true);
        await button(page, WRITE_COPY.back).click();
        expect(await page.locator('[name="question-1"]').inputValue(), "the question").toBe(WALK_QUESTION);
        expect(await page.locator('[name="answer-1"]').inputValue(), "the answer").toBe(WALK_ANSWER);
        await button(page, WRITE_COPY.backToLetter).click();
        expect(await page.locator('[name="letter-name"]').inputValue(), "the name").toBe(WALK_NAME);
        expect(await page.locator('[name="letter"]').inputValue(), "the letter").toBe(WALK_LETTER);
        expect(requests, "letter requests").toEqual([]);
      }, cause);
    },
  );

  it("check g: the button is held until the box is ticked", async (ctx) => {
    await onFailure(ctx, async ({ page, requests }) => {
      await startBackupOnly(page);
      const seal = button(page, LIVE_COPY.sealWithKey);
      const box = page.locator(`${FALLBACK} [name="key-saved"]`);
      expect(await box.isChecked(), "the box at the start").toBe(false);
      expect(await seal.isDisabled(), "held at the start").toBe(true);
      // A real press on the held button, past Playwright's own wait for an enabled one.
      await seal.click({ force: true });
      await page.waitForTimeout(500);
      expect(await page.locator(FALLBACK).isVisible(), "still on the backup key screen").toBe(true);
      expect(requests, "letter requests").toEqual([]);
      await box.check();
      expect(await seal.isDisabled(), "held once ticked").toBe(false);
      await box.uncheck();
      expect(await seal.isDisabled(), "held once unticked").toBe(true);
    });
  }, 120_000);

  it("check h: the Sealed screen, and Done", async (ctx) => {
    await onFailure(ctx, async ({ page, traces, opensOn }) => {
      await startBackupOnly(page);
      const key = await shownKey(page);
      await sealToSealed(page);
      const { letterId, keyText } = await walkSealedScreen(page, {
        size,
        dir: SHOTS_DIR,
        shot: "sealed-backup-only",
        hasKey: true,
        onShelf: false,
      });
      await pressDone(page);
      expect(normaliseKey(keyText ?? ""), "the key on the card").toBe(normaliseKey(key));
      await expectStored(letterId, keyText ?? "", opensOn);
      await expectKeyKept(page, traces, key);
    });
  }, 150_000);

  it("real: the letter link shows the still-sealed state and no letter content", async (ctx) => {
    await onFailure(ctx, async ({ page, traces }) => {
      await startBackupOnly(page);
      const key = await shownKey(page);
      const letterId = await sealWithKey(page);
      await page.goto(`${WALK_BASE_URL}/l/${letterId}`);
      await page.getByText(OPEN_COPY.stillSealed, { exact: true }).first().waitFor({ state: "visible", timeout: 30_000 });
      const text = (await page.locator("body").textContent()) ?? "";
      expect(text).toMatch(/\b\d+\s*(months?|days?|hours?|minutes?|seconds?)\b/i);
      for (const secret of [WALK_LETTER, WALK_ANSWER, WALK_NAME]) {
        expect(text.includes(secret), "letter content on the page").toBe(false);
      }
      await expectKeyKept(page, traces, key);
    });
  }, 240_000);

  it("leak: the key check notices a key on each way out", async (ctx) => {
    await onFailure(ctx, async ({ page }) => {
      await startBackupOnly(page);
      const key = await shownKey(page);
      const bare = key.replaceAll("-", "");
      const ways: Record<string, (form: string) => unknown> = {
        requests: (form) => fetch("/api/health", { method: "POST", body: form }).catch(() => undefined),
        console: (form) => console.info(form),
        addresses: (form) => history.replaceState(history.state, "", `#${form}`),
        storage: (form) => sessionStorage.setItem("walk", form),
      };
      for (const [way, leak] of Object.entries(ways)) {
        const traces = watch(page);
        await page.evaluate(leak, bare);
        await readBrowser(page, traces);
        expect(leaksOf(traces, key), way).toEqual([way]);
        await page.evaluate(() => {
          history.replaceState(history.state, "", location.pathname);
          sessionStorage.clear();
        });
      }
    });
  }, 120_000);
});
