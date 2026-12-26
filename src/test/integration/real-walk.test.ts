/**
 * Real walk (spec 19). Skipped unless WALK=1.
 *
 * Serves the local build with RP_ID=localhost against a
 * throwaway Postgres container, then drives the real sealing flow in headless
 * Chromium with a virtual passkey. Every walk goes Letter, Questions, Seal and
 * Sealed, at both sizes:
 *   - a new passkey with the backup key off: the second box, the hold, Confirm,
 *     two prompts;
 *   - a new passkey with a backup key and blue wax, with an official figure and a
 *     number of the writer's own. It then opens the stored letter with its backup
 *     key and the server secret from the database, to see what was sealed;
 *   - with reduced motion, a new passkey, then a second letter with that same
 *     passkey: one prompt and no Confirm.
 * The first two check the whole Sealed screen (`sealed-screen-walk.ts`) and leave by Done.
 * Each one checks that the wax shows no pattern before the server has stored the
 * letter. It also checks Home's primary button to /seal, and saves the QA_Shots
 * under `qa-shots/real-walk/`.
 *
 * How to run by hand:
 *   1. npm run build
 *   2. WALK=1 npx vitest run src/test/integration/real-walk.test.ts
 *
 * Without Docker, set WALK_DATABASE_URL to a throwaway Postgres whose database name
 * contains "test" or "qa". The walk migrates it and leaves its rows there.
 *
 * The container is removed in afterAll, even when the walk fails. Without WALK=1
 * the suite is skipped and exits 0.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { QA_FAKE_FIGURE_VALUE, QA_FAKE_SOURCE_URL, QA_METRIC } from "../../../tools/qa/qa-letters.mjs";
import { createPostgresFigureStore } from "../../../scripts/fetch-figures-store";
import { SEAL_PRESS_HOLD_MS } from "../../components/live/press/constants";
import { HOME_COPY } from "../../components/home/copy";
import { WRITE_COPY } from "../../components/write/copy";

import {
  PASSKEY_INIT_SCRIPT,
  SEAL_ORDER_INIT_SCRIPT,
  WALK_SIZES,
  asOwnClient,
  attachPrfAuthenticator,
  checkRectInside,
  databaseCommandEnv,
  launchWalkBrowser,
  letterIdFromCard,
  openStoredLetter,
  passkeyCalls,
  sealOrder,
  startWalkDatabase,
  storedEnvelope,
  type BoxRect,
  type WalkDatabase,
} from "./live-walk-helpers";
import { walkEnabled } from "./live-walk-matrix";
import { pressDone, saveShot as saveShotIn, walkSealedScreen } from "./sealed-screen-walk";

/** The port the walk serves the local build on. It is not 3000, which a layout check may hold. */
const REAL_WALK_PORT = 3100;
const BASE_URL = `http://localhost:${REAL_WALK_PORT}`;

/** Folder for the QA_Shots of this walk. Git-ignored (`qa-shots/`). */
const SHOTS_DIR = path.resolve("qa-shots", "real-walk");

/** Text the walk types as the letter. The walk checks it comes back unchanged. */
const LETTER_TEXT = "Real walk letter: I will check the petrol price again next autumn.";
/** The author's question and the answer sealed with it. */
const QUESTION_TEXT = "What did you hope for the year ahead, the day you sealed this?";
const ANSWER_TEXT = "Walk answer: a quieter year and more time outdoors.";

/** The letter's name. */
const LETTER_NAME = "Walk test letter name";
/** A made-up number of the writer's own. Its period is what the screen fills in. */
const OWN_NUMBER = { name: "Walk test number", value: "1234", unit: "test units", region: "Walk test region" };

/** How long the server may take to answer its health probe after start. */
const SERVER_START_MS = 60_000;
/** How long a prompt or the sealing may take before the walk gives up. */
const SEAL_TIMEOUT_MS = 60_000;
/** The hold for one press: the press threshold plus a margin. */
const PRESS_HOLD_MS = SEAL_PRESS_HOLD_MS + 200;
/** How long the walk holds the seal request back, so a pattern shown too early is seen. */
const STORE_DELAY_MS = 700;
/** The pattern's fade, plus a margin, before the just-sealed screenshot. */
const PATTERN_FADE_MS = 1_500;

/** The three widths the landing check runs at (spec 19, landing check). */
const LANDING_SIZES = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/** Wait until the server answers its health probe, or throw after `timeoutMs`. */
async function waitForHealth(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE_URL}/api/health`);
      if (response.ok) return;
    } catch {
      // The server is not listening yet. Retry until the deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`The local build did not answer ${BASE_URL}/api/health in time.`);
}

/** The box of a locator as the top, right, bottom and left edges the geometry helpers use. */
async function rectOf(locator: Locator): Promise<BoxRect> {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("An element the walk measures has no size on screen.");
  }
  return {
    top: box.y,
    right: box.x + box.width,
    bottom: box.y + box.height,
    left: box.x,
  };
}

/** Save one QA_Shot of this walk at the given size. */
async function saveShot(page: Page, name: string, width: number, height: number): Promise<void> {
  await saveShotIn(page, SHOTS_DIR, name, { width, height });
}

/** Wait until focus lands on the current step's [data-step-heading]. */
async function expectFocusOnHeading(page: Page, step: string): Promise<void> {
  await page
    .waitForFunction(
      () => document.activeElement?.hasAttribute("data-step-heading") === true,
      undefined,
      { timeout: 5000 },
    )
    .catch(() => {
      throw new Error(`Focus did not land on the [data-step-heading] of the ${step} step.`);
    });
}

/** The controls of the Seal screen, by their hooks. */
const SEAL = {
  press: "[data-press]",
  backup: '[name="backup"]',
  understood: '[name="no-backup-understood"]',
  existing: "[data-existing-passkey]",
} as const;

/** Wait until the page shows this screen of the new look. */
async function expectScreen(page: Page, screen: string): Promise<void> {
  await page.locator(`[data-screen="${screen}"]`).waitFor({ state: "visible", timeout: SEAL_TIMEOUT_MS });
}

/** What the words under the wax say. */
async function expectWords(page: Page, words: string): Promise<void> {
  await page
    .getByRole("status")
    .getByText(words, { exact: true })
    .waitFor({ state: "visible", timeout: SEAL_TIMEOUT_MS });
}

/** Hold the wax with the mouse, past the press threshold, and let go. */
async function holdTheWax(page: Page): Promise<void> {
  const press = page.locator(SEAL.press);
  await press.scrollIntoViewIfNeeded();
  const box = await rectOf(press);
  await page.mouse.move((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  await page.mouse.down();
  await expectWords(page, WRITE_COPY.keepHolding);
  await page.waitForTimeout(PRESS_HOLD_MS);
  expect(await passkeyCalls(page), "no prompt before the release").toEqual([]);
  await page.mouse.up();
}

/** Check the Confirm screen after the first prompt, and press its button. */
async function confirmPasskey(page: Page): Promise<void> {
  await expectScreen(page, "confirm");
  await expectFocusOnHeading(page, "Confirm");
  await page.getByText(WRITE_COPY.nothingSealedYet, { exact: true }).waitFor({ state: "visible" });
  expect(await passkeyCalls(page), "prompts before Confirm").toEqual(["create"]);
  await page.getByRole("button", { name: WRITE_COPY.confirmPasskey, exact: true }).click();
}

/** Wait for the stored letter on the Seal screen, and check what came before its pattern. */
async function expectJustSealed(page: Page, prompts: readonly string[]): Promise<void> {
  await expectWords(page, WRITE_COPY.sealing);
  expect(await page.locator('[data-wax="sealed"]').count(), "patterns while sealing").toBe(0);
  await expectWords(page, WRITE_COPY.sealIsYours);
  await expectFocusOnHeading(page, "just sealed");
  // The wax stays plain until its pattern is drawn, a moment after the answer.
  await page.locator('[data-screen="seal"] [data-wax="sealed"]').first().waitFor({ state: "visible" });
  expect(await page.locator('[data-screen="seal"] [data-wax="sealed"]').count(), "patterns once stored").toBe(1);
  expect(await sealOrder(page), "the server's answer, then the pattern").toEqual(["stored", "sealed"]);
  expect(await passkeyCalls(page), "passkey prompts").toEqual(prompts);
  expect(await page.getByRole("button", { name: WRITE_COPY.back, exact: true }).count(), "Back once stored").toBe(0);
}

/** Press Continue on the just-sealed screen, and wait for Sealed. */
async function continueToSealed(page: Page): Promise<void> {
  await page.getByRole("button", { name: WRITE_COPY.continueOn, exact: true }).click();
  await expectScreen(page, "sealed");
  await expectFocusOnHeading(page, "Sealed");
}

/** Start a page of one walk: a passkey, the two counters, and a slower seal request. */
async function openWalkPage(context: BrowserContext): Promise<Page> {
  await asOwnClient(context);
  await context.addInitScript(PASSKEY_INIT_SCRIPT);
  await context.addInitScript(SEAL_ORDER_INIT_SCRIPT);
  const page = await context.newPage();
  await attachPrfAuthenticator(page);
  await page.route("**/api/letters/seal", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, STORE_DELAY_MS));
    await route.continue();
  });
  return page;
}

/** Load /seal, write the letter with one question, and go on to Seal. */
async function writeToSeal(page: Page): Promise<void> {
  await page.goto(`${BASE_URL}/seal`);
  await page.locator(FIELDS.letter).waitFor({ state: "visible" });
  await page.locator(FIELDS.letter).fill(LETTER_TEXT);
  await pressNext(page);
  await expectFocusOnHeading(page, "Questions");
  await page.locator(FIELDS.question).fill(QUESTION_TEXT);
  await page.locator(FIELDS.answer).fill(ANSWER_TEXT);
  await pressNext(page);
  await expectScreen(page, "seal");
  await expectFocusOnHeading(page, "Seal");
}

/** The fields of the Letter and Questions screens that the walk fills. */
const FIELDS = {
  name: '[name="letter-name"]',
  letter: '[name="letter"]',
  question: '[name="question-1"]',
  answer: '[name="answer-1"]',
} as const;

/** Press the Next button of a writing screen. */
async function pressNext(page: Page): Promise<void> {
  await page.getByRole("button", { name: WRITE_COPY.next, exact: true }).click();
}

/** Read the question and the answer back from the Questions screen. */
async function expectQuestionsKept(page: Page, after: string): Promise<void> {
  expect(await page.locator(FIELDS.question).inputValue(), `question after ${after}`).toBe(QUESTION_TEXT);
  expect(await page.locator(FIELDS.answer).inputValue(), `answer after ${after}`).toBe(ANSWER_TEXT);
}

/** The Numbers screen's fields, by name. */
const FIGURE_BOX = `[name="figure-${QA_METRIC.id}"]`;
const ownField = (field: string) => `[name="own-${field}"]`;

/** The week of the fake figure: seven days ago, so it is in the past in every time zone. */
const FIGURE_PERIOD = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);

/** Store one plainly fake official figure, through the fetch job's own store. */
async function storeFakeFigure(databaseUrl: string): Promise<void> {
  const sql = postgres(databaseUrl, { max: 1 });
  try {
    const store = createPostgresFigureStore(sql);
    const now = new Date();
    await store.insertIfChanged([
      {
        metricId: QA_METRIC.id,
        kind: "official",
        value: QA_FAKE_FIGURE_VALUE,
        unit: QA_METRIC.unit,
        region: QA_METRIC.region,
        period: FIGURE_PERIOD,
        source: QA_METRIC.source,
        seriesId: QA_METRIC.series_id,
        sourceUrl: QA_FAKE_SOURCE_URL,
        retrievedAt: now.toISOString().replace(/\.\d+Z$/, "Z"),
      },
    ]);
    await store.recordRun([
      { runStartedAt: now, metricId: QA_METRIC.id, outcome: "stored", added: 1, revisions: 0, reason: "none" },
    ]);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

let db: WalkDatabase | null = null;
let server: ChildProcess | null = null;
let browser: Browser | null = null;

/** Every non-GET request the walk sends to this app, by path. Filled during the walk. */
let writePaths: string[] = [];

/** The visible links and buttons on the landing page, in document order. Set by the first width. */
let landingOrder: string[] | null = null;

describe.skipIf(!walkEnabled(process.env))("real walk", () => {
  beforeAll(async () => {
    db = await startWalkDatabase();
    const migrate = spawnSync(process.execPath, ["scripts/migrate.mjs"], {
      env: databaseCommandEnv(db.databaseUrl),
      encoding: "utf8",
    });
    if (migrate.status !== 0) {
      throw new Error(`Migrations failed with exit code ${migrate.status}.`);
    }
    await storeFakeFigure(db.databaseUrl);
    mkdirSync(SHOTS_DIR, { recursive: true });
    server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", String(REAL_WALK_PORT)],
      {
        env: {
          ...databaseCommandEnv(db.databaseUrl),
          RP_ID: "localhost",
          APP_ORIGIN: BASE_URL,
        },
        stdio: "ignore",
      },
    );
    await waitForHealth(SERVER_START_MS);
    browser = await launchWalkBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close().catch(() => undefined);
    server?.kill();
    await db?.stop();
  });

  it.each(WALK_SIZES.map((size) => [`${size.width}x${size.height}`, size] as const))(
    "seals with a new passkey and no backup key at %s",
    async (_label, size) => {
      if (!browser || !db) throw new Error("The browser or the database did not start.");
      const context = await browser.newContext({ viewport: size });
      try {
        const page = await openWalkPage(context);
        writePaths = [];
        page.on("request", (request) => {
          if (request.method() === "GET") return;
          writePaths.push(new URL(request.url()).pathname);
        });

        // Letter.
        await page.goto(`${BASE_URL}/seal`);
        // A page load does not move focus, so wait for the field to show.
        await page.locator(FIELDS.letter).waitFor({ state: "visible" });
        await page.locator(FIELDS.letter).fill(LETTER_TEXT);
        await saveShot(page, "seal-letter", size.width, size.height);

        // Questions.
        await pressNext(page);
        await expectFocusOnHeading(page, "Questions");
        await page.locator(FIELDS.question).fill(QUESTION_TEXT);
        await page.locator(FIELDS.answer).fill(ANSWER_TEXT);
        await saveShot(page, "seal-questions", size.width, size.height);

        // Seal opens on one year, red wax and a backup key.
        await pressNext(page);
        await expectScreen(page, "seal");
        await expectFocusOnHeading(page, "Seal");
        await page.getByText(WRITE_COPY.lengthYear, { exact: true }).waitFor({ state: "visible" });
        expect(await page.getByRole("radio", { name: WRITE_COPY.waxNames.red }).isChecked(), "red at the start").toBe(true);
        expect(await page.locator(SEAL.backup).isChecked(), "a backup key at the start").toBe(true);
        await saveShot(page, "seal", size.width, size.height);

        // Two years, and no backup key. The wax waits for the second box.
        const twoYears = WRITE_COPY.lengthYears.replace("{n}", "2");
        await page.getByRole("button", { name: WRITE_COPY.openLater, exact: true }).click();
        await page.getByText(twoYears, { exact: true }).waitFor({ state: "visible" });
        await page.locator(SEAL.backup).uncheck();
        const press = page.locator(SEAL.press);
        expect(await page.locator(SEAL.understood).isChecked(), "the second box at the start").toBe(false);
        expect(await press.getAttribute("aria-disabled"), "the wax before the second box").toBe("true");
        await page.getByText(WRITE_COPY.understandFirst, { exact: true }).first().waitFor({ state: "visible" });
        await saveShot(page, "seal-no-backup", size.width, size.height);
        const wax = await rectOf(press);
        await page.mouse.move((wax.left + wax.right) / 2, (wax.top + wax.bottom) / 2);
        await page.mouse.down();
        await page.waitForTimeout(PRESS_HOLD_MS);
        await page.mouse.up();
        expect(await passkeyCalls(page), "prompts from a blocked wax").toEqual([]);
        await page.locator(SEAL.understood).check();
        expect(await press.getAttribute("aria-disabled"), "the wax after the second box").toBe("false");

        // Back goes to Questions, and from there to Letter. Everything is kept.
        await page.getByRole("button", { name: WRITE_COPY.back, exact: true }).click();
        await expectFocusOnHeading(page, "Questions after Back");
        await expectQuestionsKept(page, "Back");
        await page.getByRole("button", { name: WRITE_COPY.backToLetter, exact: true }).click();
        await page.locator(FIELDS.letter).waitFor({ state: "visible" });
        expect(await page.locator(FIELDS.letter).inputValue(), "letter text after Back").toBe(LETTER_TEXT);
        await pressNext(page);
        await expectFocusOnHeading(page, "Questions again");
        await expectQuestionsKept(page, "Back to Letter");
        await pressNext(page);
        await expectScreen(page, "seal");
        await expectFocusOnHeading(page, "Seal after Back");
        await page.getByText(twoYears, { exact: true }).waitFor({ state: "visible" });
        expect(await page.locator(SEAL.understood).isChecked(), "the second box after Back").toBe(true);

        // The hold, Confirm, the stored letter, Sealed.
        await holdTheWax(page);
        await confirmPasskey(page);
        await expectJustSealed(page, ["create", "get"]);
        await continueToSealed(page);
        const { letterId } = await walkSealedScreen(page, {
          size,
          dir: SHOTS_DIR,
          shot: "sealed",
          hasKey: false,
          onShelf: true,
        });
        await pressDone(page);
        const header = JSON.parse(await storedEnvelope(db.databaseUrl, letterId));
        expect(header).toMatchObject({ formatVersion: 3, wax: "red" });
        expect(header.wrappedDeks.map((wrap: { factor: string }) => wrap.factor), "the keys").toEqual(["passkey"]);

        // Every request that changes state goes to the letter API.
        const stray = writePaths.filter((requestPath) => !requestPath.startsWith("/api/letters/"));
        expect(stray, "seal requests outside /api/letters/").toEqual([]);
      } finally {
        await context.close();
      }
    },
    600_000,
  );

  it.each(WALK_SIZES.map((size) => [`${size.width}x${size.height}`, size] as const))(
    "seals the figure, the own number, the question and its answer at %s",
    async (_label, size) => {
      if (!browser || !db) throw new Error("The browser or the database did not start.");
      const context = await browser.newContext({ viewport: size });
      try {
        const page = await openWalkPage(context);

        await page.goto(`${BASE_URL}/seal`);
        await page.locator(FIELDS.letter).waitFor({ state: "visible" });
        await page.locator(FIELDS.name).fill(LETTER_NAME);
        await page.locator(FIELDS.letter).fill(LETTER_TEXT);
        await pressNext(page);
        await expectFocusOnHeading(page, "Questions");
        await page.locator(FIELDS.question).fill(QUESTION_TEXT);
        await page.locator(FIELDS.answer).fill(ANSWER_TEXT);

        // Numbers: tick the figure, and add a number of one's own.
        const openNumbers = page.getByRole("button", { name: WRITE_COPY.addNumber, exact: true });
        const done = page.getByRole("button", { name: WRITE_COPY.done, exact: true });
        await openNumbers.click();
        await expectFocusOnHeading(page, "Numbers");
        await page.locator(FIGURE_BOX).check();
        for (const [field, value] of Object.entries(OWN_NUMBER)) {
          await page.locator(ownField(field)).fill(value);
        }
        const ownPeriod = await page.locator(ownField("period")).inputValue();
        expect(ownPeriod, "the period the screen fills in").toMatch(/^\d{4}-\d{2}-\d{2}$/);
        await saveShot(page, "seal-numbers", size.width, size.height);
        await done.click();
        await expectFocusOnHeading(page, "Questions after Numbers");
        const lines = page.getByRole("list", { name: WRITE_COPY.numbersLabel }).getByRole("listitem");
        expect(await lines.count(), "numbers listed on Questions").toBe(2);
        await saveShot(page, "seal-questions-numbers", size.width, size.height);

        // Back to Letter, then forward through every screen. Nothing is lost.
        await page.getByRole("button", { name: WRITE_COPY.backToLetter, exact: true }).click();
        await page.locator(FIELDS.letter).waitFor({ state: "visible" });
        expect(await page.locator(FIELDS.name).inputValue(), "name after Back").toBe(LETTER_NAME);
        expect(await page.locator(FIELDS.letter).inputValue(), "letter after Back").toBe(LETTER_TEXT);
        await pressNext(page);
        await expectFocusOnHeading(page, "Questions again");
        await expectQuestionsKept(page, "Back to Letter");
        await openNumbers.click();
        await expectFocusOnHeading(page, "Numbers again");
        expect(await page.locator(FIGURE_BOX).isChecked(), "the figure is still ticked").toBe(true);
        for (const [field, value] of Object.entries({ ...OWN_NUMBER, period: ownPeriod })) {
          expect(await page.locator(ownField(field)).inputValue(), `own ${field} after Back`).toBe(value);
        }
        await done.click();
        await expectFocusOnHeading(page, "Questions, last time");
        await pressNext(page);
        await expectFocusOnHeading(page, "Seal");

        // Seal in blue, with a passkey and a backup key. The card has the key.
        await page.getByRole("radio", { name: WRITE_COPY.waxNames.blue }).check();
        await holdTheWax(page);
        await expectScreen(page, "confirm");
        await saveShot(page, "confirm-blue", size.width, size.height);
        await confirmPasskey(page);
        await expectJustSealed(page, ["create", "get"]);
        await page.waitForTimeout(PATTERN_FADE_MS);
        await saveShot(page, "just-sealed-blue", size.width, size.height);
        await continueToSealed(page);
        const { letterId, keyText } = await walkSealedScreen(page, {
          size,
          dir: SHOTS_DIR,
          shot: "sealed-with-key",
          hasKey: true,
          onShelf: true,
        });
        await pressDone(page);

        const { payload, envelope } = await openStoredLetter(
          db.databaseUrl,
          letterId,
          keyText ?? "",
        );
        expect(payload).toMatchObject({ format_version: 3, name: LETTER_NAME });
        expect(JSON.parse(envelope)).toMatchObject({ formatVersion: 3, wax: "blue" });
        expect(payload.letter_text).toBe(LETTER_TEXT);
        expect(payload.figures).toEqual([
          {
            kind: "official",
            metric_id: QA_METRIC.id,
            value: QA_FAKE_FIGURE_VALUE,
            unit: QA_METRIC.unit,
            region: QA_METRIC.region,
            period: FIGURE_PERIOD,
            source: QA_METRIC.source,
            series_id: QA_METRIC.series_id,
            source_url: QA_FAKE_SOURCE_URL,
            retrieved_at: expect.stringMatching(/Z$/),
          },
          {
            kind: "self-reported",
            metric_id: "self-1",
            value: OWN_NUMBER.value,
            unit: OWN_NUMBER.unit,
            region: OWN_NUMBER.region,
            period: ownPeriod,
            source: "self-reported",
            series_id: "self-reported",
            retrieved_at: expect.stringMatching(/Z$/),
          },
        ]);
        expect(payload.metrics.map(({ id, display_name }) => [id, display_name])).toEqual([
          [QA_METRIC.id, QA_METRIC.display_name],
          ["self-1", OWN_NUMBER.name],
        ]);
        expect(payload.recall_questions).toEqual([
          { id: "a1", answer_type: "text", text: QUESTION_TEXT, sealed_answer: ANSWER_TEXT },
          { id: "q1", answer_type: "number", metric_id: QA_METRIC.id, text: expect.any(String) },
        ]);
        // What the writer typed is in the stored row only as ciphertext.
        for (const secret of [LETTER_NAME, LETTER_TEXT, QUESTION_TEXT, ANSWER_TEXT, OWN_NUMBER.name]) {
          expect(envelope.includes(secret), "typed text in the stored envelope").toBe(false);
        }
      } finally {
        await context.close();
      }
    },
    180_000,
  );

  it.each(WALK_SIZES.map((size) => [`${size.width}x${size.height}`, size] as const))(
    "with reduced motion, seals with a new passkey, then again with that passkey, at %s",
    async (_label, size) => {
      if (!browser || !db) throw new Error("The browser or the database did not start.");
      const context = await browser.newContext({ viewport: size, reducedMotion: "reduce" });
      try {
        const page = await openWalkPage(context);

        // The first letter makes the passkey. One click is a whole press.
        await writeToSeal(page);
        await page.locator(SEAL.press).click();
        await expectScreen(page, "confirm");
        await saveShot(page, "confirm", size.width, size.height);
        await confirmPasskey(page);
        await expectJustSealed(page, ["create", "get"]);
        await page.waitForTimeout(PATTERN_FADE_MS);
        await saveShot(page, "just-sealed", size.width, size.height);
        await continueToSealed(page);
        const first = await letterIdFromCard(page);

        // The second letter uses it: one prompt, and no Confirm.
        await writeToSeal(page);
        await page.getByRole("radio", { name: WRITE_COPY.waxNames.green }).check();
        await page.locator(SEAL.existing).click();
        await page.getByRole("button", { name: WRITE_COPY.newPasskey, exact: true }).waitFor({ state: "visible" });
        await page.locator(SEAL.press).click();
        await expectJustSealed(page, ["get"]);
        await continueToSealed(page);
        const second = await letterIdFromCard(page);

        const headers = await Promise.all(
          [first, second].map(async (id) => JSON.parse(await storedEnvelope(db!.databaseUrl, id))),
        );
        expect(headers.map((header) => header.wax), "the picked colours").toEqual(["red", "green"]);
        expect(headers[1].credentialId, "the passkey of the second letter").toBe(headers[0].credentialId);
      } finally {
        await context.close();
      }
    },
    180_000,
  );

  it.each(LANDING_SIZES.map((size) => [`${size.width}x${size.height}`, size] as const))(
    "shows the primary button to /seal, and keeps the actions in order, at %s",
    async (_label, size) => {
      if (!browser) throw new Error("The browser did not start.");
      const context = await browser.newContext({ viewport: size });
      try {
        const page = await context.newPage();
        await page.goto(`${BASE_URL}/`);
        const button = page.locator('a[data-primary][href="/seal"]');
        await button.waitFor({ state: "visible" });
        expect(await button.count()).toBe(1);
        const inside = checkRectInside("Primary button", await rectOf(button), {
          top: 0,
          right: size.width,
          bottom: Infinity,
          left: 0,
        });
        expect(inside.ok, inside.message).toBe(true);

        // The calls to action keep their order: the same visible actions, in the same
        // document order, at every width.
        const order = await page.evaluate(() =>
          Array.from(document.querySelectorAll("a[href], button"))
            .filter((el) => {
              const box = el.getBoundingClientRect();
              return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== "hidden";
            })
            .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim()),
        );
        expect(order).toContain(HOME_COPY.write);
        if (landingOrder === null) {
          landingOrder = order;
        } else {
          expect(order, "the CTA and link order").toEqual(landingOrder);
        }
      } finally {
        await context.close();
      }
    },
  );
});
