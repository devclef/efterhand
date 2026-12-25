/**
 * Real walk (spec 19). Skipped unless WALK=1.
 *
 * Serves the local build with RP_ID=localhost against a
 * throwaway Postgres container, then drives the real sealing flow in headless
 * Chromium with a virtual passkey. The walk goes Letter, Questions, then Press the
 * seal, then Keep. A second walk adds an official figure and a number of the writer's
 * own on Numbers, then opens the stored letter with its backup key and the server
 * secret from the database, to see what was sealed. It also checks Home's
 * primary button to /seal, and saves the QA_Shots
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

import type { Browser, Locator, Page } from "playwright-core";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { QA_FAKE_FIGURE_VALUE, QA_FAKE_SOURCE_URL, QA_METRIC } from "../../../tools/qa/qa-letters.mjs";
import { createPostgresFigureStore } from "../../../scripts/fetch-figures-store";
import { SEAL_PRESS_HOLD_MS } from "../../components/live/press/constants";
import { PRESS_COPY } from "../../components/live/press/copy";
import { LIVE_COPY, REAL_COPY } from "../../components/live/copy";
import { HOME_COPY } from "../../components/home/copy";
import { WRITE_COPY } from "../../components/write/copy";
import { openLetter, parseBackupKey } from "../../lib/crypto";

import {
  WALK_SIZES,
  attachPrfAuthenticator,
  checkRectInside,
  databaseCommandEnv,
  launchWalkBrowser,
  startWalkDatabase,
  type BoxRect,
  type WalkDatabase,
} from "./live-walk-helpers";
import { walkEnabled } from "./live-walk-matrix";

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
/** How long a passkey press or the sealing may take before the walk gives up. */
const SEAL_TIMEOUT_MS = 60_000;
/** The hold for one press: the press threshold plus a margin. */
const PRESS_HOLD_MS = SEAL_PRESS_HOLD_MS + 200;

/** The three widths the landing check runs at (spec 19, landing check). */
const LANDING_SIZES = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/**
 * The opening date the walk chooses: one year after today, as a calendar date.
 * It is far past the three-month minimum for a real letter.
 */
function openingDateOneYearAhead(): string {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
}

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

/** Save one QA_Shot at the given width. The name carries the width and height. */
async function saveShot(page: Page, name: string, width: number, height: number): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}x${height}.png`) });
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

/** Press the Press the seal control with the mouse, held past the press threshold. */
async function holdPressTheSeal(page: Page): Promise<void> {
  const press = page.locator(`button[aria-label="${PRESS_COPY.name}"]`);
  if ((await press.count()) === 0) {
    const labels = await page
      .locator("button")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? (el.textContent ?? "").trim()));
    throw new Error(`No Press the seal control at ${page.url()}. Buttons on the page: ${labels.join(" | ")}`);
  }
  // On a phone the control is below the window until the writer scrolls to it.
  await press.scrollIntoViewIfNeeded();
  const box = await press.boundingBox();
  if (!box) {
    throw new Error("The Press the seal control has no size on screen.");
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(PRESS_HOLD_MS);
  await page.mouse.up();
}

/** Tick a visually hidden radio or checkbox the way a keyboard user does: focus it, press Space. */
async function tickWithKeyboard(locator: Locator): Promise<void> {
  if (await locator.isChecked()) return;
  await locator.focus();
  await locator.page().keyboard.press("Space");
  expect(await locator.isChecked(), "a control the walk ticks is checked").toBe(true);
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

/**
 * Seal the letter with the virtual passkey. A first press creates the passkey and
 * a second press confirms it, so the walk presses again while the confirm
 * control is still on screen. It stops when the Keep step shows.
 */
async function sealWithPasskey(page: Page): Promise<void> {
  const deadline = Date.now() + SEAL_TIMEOUT_MS;
  const keep = page.getByText(REAL_COPY.stillSealed).first();
  while (Date.now() < deadline) {
    if (await keep.isVisible().catch(() => false)) return;
    if ((await page.locator(`button[aria-label="${PRESS_COPY.name}"]`).count()) > 0) {
      await holdPressTheSeal(page);
    }
    await page.waitForTimeout(500);
  }
  await keep.waitFor({ state: "visible", timeout: 1000 });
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

/** Open the stored letter as its writer could after the date, and return what was sealed. */
async function openStoredLetter(databaseUrl: string, letterId: string, keyText: string) {
  const sql = postgres(databaseUrl, { max: 1 });
  try {
    const [row] = await sql<{ envelope: string; envelope_hash: string; server_secret: Buffer }[]>`
      SELECT envelope, envelope_hash, server_secret FROM letters WHERE id = ${letterId}`;
    if (!row) throw new Error("The sealed letter is not in the database.");
    const key = parseBackupKey(keyText);
    if (!key.ok) throw new Error("The key on the backup card does not parse.");
    const opened = await openLetter({
      envelope: JSON.parse(row.envelope),
      envelopeHash: row.envelope_hash,
      serverSecret: new Uint8Array(row.server_secret),
      backupKey: key.key,
    });
    if (!opened.ok) throw new Error(`The sealed letter did not open: ${opened.error.kind}.`);
    return { payload: opened.payload, envelope: row.envelope };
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
    "walks Letter, Questions, Press the seal and Keep at %s",
    async (_label, size) => {
      if (!browser) throw new Error("The browser did not start.");
      const context = await browser.newContext({ viewport: size });
      try {
        const page = await context.newPage();
        await attachPrfAuthenticator(page);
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

        // Seal, with no opening date yet.
        await pressNext(page);
        await expectFocusOnHeading(page, "Seal");
        await saveShot(page, "seal-no-date", size.width, size.height);

        // Seal, with an opening date. Choose to skip the backup card, then tick the confirmation.
        const opensOn = openingDateOneYearAhead();
        await page.getByLabel(REAL_COPY.dateLabel, { exact: true }).fill(opensOn);
        await tickWithKeyboard(page.getByLabel(LIVE_COPY.backupChoiceSkip));
        const acknowledgements = page.getByRole("checkbox");
        for (let i = 0; i < (await acknowledgements.count()); i += 1) {
          await tickWithKeyboard(acknowledgements.nth(i));
        }
        // Ticking a control does not change the step, so focus stays where it was.
        await page.locator("[data-step-heading]").first().waitFor({ state: "visible" });
        await saveShot(page, "seal-with-date", size.width, size.height);

        // Back goes to Questions, and from there to Letter. Everything is kept.
        await page.getByRole("button", { name: LIVE_COPY.backToLetter, exact: true }).click();
        await expectFocusOnHeading(page, "Questions after Back");
        await expectQuestionsKept(page, "Back");
        await page.getByRole("button", { name: WRITE_COPY.backToLetter, exact: true }).click();
        await page.locator(FIELDS.letter).waitFor({ state: "visible" });
        expect(await page.locator(FIELDS.letter).inputValue(), "letter text after Back").toBe(LETTER_TEXT);
        await pressNext(page);
        await expectFocusOnHeading(page, "Questions again");
        await expectQuestionsKept(page, "Back to Letter");
        await pressNext(page);
        await expectFocusOnHeading(page, "Seal after Back");
        expect(
          await page.getByLabel(REAL_COPY.dateLabel, { exact: true }).inputValue(),
          "opening date after Back",
        ).toBe(opensOn);

        // Press the seal, then Keep.
        await sealWithPasskey(page);
        await expectFocusOnHeading(page, "Keep");
        await page.getByText(REAL_COPY.stillSealed).first().waitFor({ state: "visible" });
        await saveShot(page, "keep", size.width, size.height);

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
        const page = await context.newPage();
        await attachPrfAuthenticator(page);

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

        // Seal with a passkey and a backup key card. The card has the key.
        await page.getByLabel(REAL_COPY.dateLabel, { exact: true }).fill(openingDateOneYearAhead());
        await tickWithKeyboard(page.locator("#live-backup-choice-card"));
        const acknowledgements = page.getByRole("checkbox");
        for (let i = 0; i < (await acknowledgements.count()); i += 1) {
          await tickWithKeyboard(acknowledgements.nth(i));
        }
        await sealWithPasskey(page);
        await expectFocusOnHeading(page, "Keep");
        const link = (await page.locator("[data-live-link]").first().textContent()) ?? "";
        await page.locator("[data-live-backup-offer]").click();
        const keyText = (await page.locator("[data-live-backup-card] [data-live-key]").textContent()) ?? "";

        const { payload, envelope } = await openStoredLetter(
          db.databaseUrl,
          link.trim().split("/").pop() ?? "",
          keyText,
        );
        expect(payload).toMatchObject({ format_version: 3, name: LETTER_NAME });
        expect(JSON.parse(envelope)).toMatchObject({ formatVersion: 3, wax: "red" });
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
