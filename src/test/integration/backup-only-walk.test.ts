/**
 * QA walk for sealing with the backup key only (spec 20, Part A; spec 22).
 * Skipped unless WALK=1 and DATABASE_URL is set, and skipped per test when the
 * app or a Chromium browser cannot be reached.
 *
 * The screen is reached the way a writer reaches it: the device makes a passkey
 * that can't lock a letter, so after the hold and Confirm the page says so and
 * offers the backup key. Each check loads /seal afresh.
 *
 * The checks are:
 *   a      starting the backup key opens no more prompts and calls no letter route
 *   b      "Not now" goes back to the failure screen, with focus on its heading
 *   c      after a second start, the tick and "Seal with this key": no more prompts,
 *          the prepare and seal routes only, no pattern before the server's answer,
 *          and the stored letter opens to what was written
 *   d      the backup key card shows the key from the backup key screen
 *   e      the Sealed screen at both sizes (`sealed-screen-walk.ts`): the letter is not
 *          under Your letters, and the key on its card opens it. QA_Shots go to
 *          `qa-shots/backup-only-walk/`
 *   real   the letter link shows the still-sealed state and no letter content
 *
 * How to run by hand, against a production build with a throwaway database:
 *   WALK=1 DATABASE_URL=<url> npx vitest run src/test/integration/backup-only-walk.test.ts
 * The app runs at WALK_BASE_URL with that DATABASE_URL, RP_ID=localhost and
 * APP_ORIGIN=http://localhost:3000.
 */
import path from "node:path";

import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";

import { LIVE_COPY } from "../../components/live/copy";
import { SEAL_PRESS_HOLD_MS } from "../../components/live/press/constants";
import { OPEN_COPY } from "../../components/open/copy";
import { WRITE_COPY } from "../../components/write/copy";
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
  sealOrder,
} from "./live-walk-helpers";
import { walkEnabled } from "./live-walk-matrix";
import { pressDone, walkSealedScreen } from "./sealed-screen-walk";

const WALK_LETTER = "Backup walk letter: I will check the bus fare again next autumn.";
const WALK_QUESTION = "What did you hope for the year ahead, the day you sealed this?";
const WALK_ANSWER = "Backup walk answer: a quieter year and more time outdoors.";

/** Folder for the QA_Shots of this walk. Git-ignored (`qa-shots/`). */
const SHOTS_DIR = path.resolve("qa-shots", "backup-only-walk");

const VIEWPORT = { width: 1440, height: 900 };
const FAILURE = '[data-live-failure="cannot_lock"]';
const FALLBACK = '[data-live-fallback="backup"]';
/** The prompts of the hold and of Confirm. Nothing after them may open one. */
const PROMPTS = ["create", "get"];

/** Key text as the user sees it, with spaces and hyphens removed, for comparing. */
function normaliseKey(text: string): string {
  return text.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Write a letter, press the seal and confirm, up to "this device cannot lock". */
async function openFailure(page: Page): Promise<void> {
  await page.goto(`${WALK_BASE_URL}/seal`);
  await page.locator('[name="letter"]').fill(WALK_LETTER);
  await button(page, WRITE_COPY.next).click();
  await page.locator('[name="question-1"]').fill(WALK_QUESTION);
  await page.locator('[name="answer-1"]').fill(WALK_ANSWER);
  await button(page, WRITE_COPY.next).click();

  const press = page.locator('[data-screen="seal"] [data-press]');
  await press.scrollIntoViewIfNeeded();
  const box = await press.boundingBox();
  if (!box) throw new Error("the wax has no size on screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(SEAL_PRESS_HOLD_MS + 200);
  await page.mouse.up();
  await button(page, WRITE_COPY.confirmPasskey).click();
  await page.locator(FAILURE).waitFor({ state: "visible", timeout: 10_000 });
}

/** From the failure screen to the backup key screen. */
async function startBackupOnly(page: Page): Promise<void> {
  await button(page, LIVE_COPY.fallbackButton).click();
  await page.locator(FALLBACK).waitFor({ state: "visible", timeout: 10_000 });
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

describe.skipIf(!WALK_ON)("Backup-only seal QA walk (spec 20, task 10)", () => {
  let browser: Browser | null = null;
  let appUp = false;

  beforeAll(async () => {
    appUp = await fetch(`${WALK_BASE_URL}/api/health`).then((response) => response.ok, () => false);
    browser = await launchWalkBrowser().catch(() => null);
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  });

  /**
   * Run one check on the failure screen in a fresh context. `requests` holds the
   * letter routes the page has called since it loaded.
   */
  async function onFailure(
    ctx: TestContext,
    run: (page: Page, requests: string[]) => Promise<void>,
    viewport: { width: number; height: number } = VIEWPORT,
  ): Promise<void> {
    if (browser === null || !appUp) return ctx.skip();
    const context = await browser.newContext({ viewport });
    try {
      await asOwnClient(context);
      await context.addInitScript(PASSKEY_INIT_SCRIPT);
      await context.addInitScript(SEAL_ORDER_INIT_SCRIPT);
      const page = await context.newPage();
      await attachPrfAuthenticator(page, false);
      const requests: string[] = [];
      page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith("/api/letters")) requests.push(pathname);
      });
      await openFailure(page);
      await run(page, requests);
    } finally {
      await context.close();
    }
  }

  it("check a: starting the backup key makes no prompt and no letter request", async (ctx) => {
    await onFailure(ctx, async (page, requests) => {
      await startBackupOnly(page);
      await page.waitForTimeout(1_000);
      expect(await passkeyCalls(page), "passkey prompts").toEqual(PROMPTS);
      expect(requests, "letter requests").toEqual([]);
    });
  }, 120_000);

  it("check b: Not now returns to the failure screen with focus on its heading", async (ctx) => {
    await onFailure(ctx, async (page, requests) => {
      await startBackupOnly(page);
      await button(page, LIVE_COPY.notNow).click();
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
    await onFailure(ctx, async (page, requests) => {
      await startBackupOnly(page);
      await button(page, LIVE_COPY.notNow).click();
      await startBackupOnly(page);
      const key = (await page.locator("[data-live-key]").textContent()) ?? "";
      const groups = await page.locator("[data-live-key] > span").allTextContents();
      expect(groups.join(""), "the key in its groups").toBe(key);
      const letterId = await sealWithKey(page);
      expect(await passkeyCalls(page), "passkey prompts").toEqual(PROMPTS);
      expect(requests, "letter requests").toEqual(["/api/letters/prepare", "/api/letters/seal"]);
      expect(await sealOrder(page), "the server's answer, then the pattern").toEqual(["stored", "sealed"]);

      // Neither the failure nor "Not now" lost what was written.
      const { payload, envelope } = await openStoredLetter(process.env.DATABASE_URL ?? "", letterId, groups.join("-"));
      expect(payload.letter_text).toBe(WALK_LETTER);
      expect(payload.recall_questions).toMatchObject([{ text: WALK_QUESTION, sealed_answer: WALK_ANSWER }]);
      const factors = JSON.parse(envelope).wrappedDeks.map((wrap: { factor: string }) => wrap.factor);
      expect(factors, "the keys").toEqual(["backup"]);
    });
  }, 150_000);

  it("check d: the backup key card shows the key from the backup key screen", async (ctx) => {
    await onFailure(ctx, async (page) => {
      await startBackupOnly(page);
      const shownKey = normaliseKey((await page.locator("[data-live-key]").textContent()) ?? "");
      expect(shownKey.length, "the key's length").toBeGreaterThan(0);
      await sealWithKey(page);
      await openKeyCard(page);
      const card = (await page.locator("[data-live-backup-card]").textContent()) ?? "";
      expect(normaliseKey(card).includes(shownKey), "the card holds the key").toBe(true);
    });
  }, 150_000);

  for (const size of WALK_SIZES) {
    it(`check e: the Sealed screen, and Done, at ${size.width}x${size.height}`, async (ctx) => {
      const walk = async (page: Page) => {
        await startBackupOnly(page);
        await sealToSealed(page);
        const { letterId, keyText } = await walkSealedScreen(page, {
          size,
          dir: SHOTS_DIR,
          shot: "sealed-backup-only",
          hasKey: true,
          onShelf: false,
        });
        await pressDone(page);
        const { payload } = await openStoredLetter(process.env.DATABASE_URL ?? "", letterId, keyText ?? "");
        expect(payload.letter_text).toBe(WALK_LETTER);
      };
      await onFailure(ctx, walk, size);
    }, 150_000);
  }

  it("real: the letter link shows the still-sealed state and no letter content", async (ctx) => {
    await onFailure(ctx, async (page) => {
      await startBackupOnly(page);
      const letterId = await sealWithKey(page);
      await page.goto(`${WALK_BASE_URL}/l/${letterId}`);
      await page.getByText(OPEN_COPY.stillSealed, { exact: true }).first().waitFor({ state: "visible", timeout: 30_000 });
      const text = (await page.locator("body").textContent()) ?? "";
      expect(text).toMatch(/\b\d+\s*(months?|days?|hours?|minutes?|seconds?)\b/i);
      for (const secret of [WALK_LETTER, WALK_ANSWER]) {
        expect(text.includes(secret), "letter content on the page").toBe(false);
      }
    });
  }, 240_000);
});
