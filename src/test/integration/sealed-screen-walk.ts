/**
 * What the sealing walks check on the Sealed screen (spec 22, design.md
 * "Sealed"), for a letter with a passkey, with a backup key, or with both. It
 * runs only when a walk test calls it.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "playwright-core";
import { expect } from "vitest";

import { LETTERS_HREF } from "../../components/letters/routes";
import { WRITE_COPY } from "../../components/write/copy";

import { letterIdFromCard, openKeyCard } from "./live-walk-helpers";

const SCREEN = '[data-screen="sealed"]';
const KEY_SAVED = `${SCREEN} [name="key-saved"]`;
/** An address that answers 204, so a page that leaves for it stays where it is. */
const LEAVE_PATH = "/walk-leave-check";

/** Save one QA_Shot in `dir`. The name carries the width and height. */
export async function saveShot(
  page: Page,
  dir: string,
  name: string,
  size: { width: number; height: number },
): Promise<void> {
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}-${size.width}x${size.height}.png`) });
}

const button = (page: Page, name: string) =>
  page.locator(SCREEN).getByRole("button", { name, exact: true });
const done = (page: Page) =>
  page.locator(SCREEN).getByRole("link", { name: WRITE_COPY.done, exact: true });

/** Leave by `go`, stay when the browser asks, and return whether it asked. */
async function asksBeforeLeaving(page: Page, go: () => Promise<unknown>): Promise<boolean> {
  let asked = false;
  let left = false;
  const onDialog = (dialog: { type: () => string; dismiss: () => Promise<void> }) => {
    asked = dialog.type() === "beforeunload";
    void dialog.dismiss();
  };
  const onRequest = (request: { url: () => string }) => {
    if (new URL(request.url()).pathname === LEAVE_PATH) left = true;
  };
  page.on("dialog", onDialog);
  page.on("request", onRequest);
  try {
    await go();
    await expect.poll(() => asked || left, { message: "the page asks or leaves", timeout: 5_000 }).toBe(true);
    // The two exclude each other: a page that asked has not left.
    expect(asked && left, "asked, and left anyway").toBe(false);
  } finally {
    page.off("dialog", onDialog);
    page.off("request", onRequest);
  }
  expect(await page.locator(SCREEN).count(), "still on Sealed").toBe(1);
  return asked;
}

/** A full page load to another address, as a typed address or a closed tab would be. */
const loadAway = (page: Page) => () =>
  page.evaluate((href) => {
    setTimeout(() => window.location.assign(href), 0);
  }, LEAVE_PATH);

export interface SealedWalk {
  size: { width: number; height: number };
  /** The folder and the first part of the name of the QA_Shots. */
  dir: string;
  shot: string;
  hasKey: boolean;
  /** Whether the letter shows under Your letters. */
  onShelf: boolean;
}

/**
 * Check the Sealed screen, from its first moment to Done being there. Returns
 * the letter's ID and the key on its card, which is null without a backup key.
 */
export async function walkSealedScreen(
  page: Page,
  { size, dir, shot, hasKey, onShelf }: SealedWalk,
): Promise<{ letterId: string; keyText: string | null }> {
  const screen = page.locator(SCREEN);
  await screen.waitFor({ state: "visible", timeout: 10_000 });
  await expect
    .poll(() => page.evaluate((s) => document.activeElement === document.querySelector(`${s} h1[data-step-heading]`), SCREEN), {
      message: "focus on the Sealed heading",
      timeout: 5_000,
    })
    .toBe(true);
  await screen.locator('[data-wax="sealed"]').waitFor({ state: "visible" });
  await saveShot(page, dir, shot, size);

  // The calendar comes first, and its file is a calendar with this letter's link.
  const actions = await screen.locator('[data-card="live-sealed"]').locator("button, a[href]").allTextContents();
  expect(actions.map((text) => text.trim()), "the actions, in order").toEqual([
    WRITE_COPY.addToCalendar,
    ...(hasKey ? [WRITE_COPY.saveBackupKey] : []),
    WRITE_COPY.saveLetterCard,
    ...(hasKey ? [] : [WRITE_COPY.done]),
  ]);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(page, WRITE_COPY.addToCalendar).click(),
  ]);
  expect(download.suggestedFilename(), "the calendar file").toMatch(/\.ics$/);
  // Lines of an .ics file are folded, so unfold them before looking for the link.
  const ics = readFileSync(await download.path(), "utf8").replace(/\r\n[ \t]/g, "");
  expect(ics).toMatch(/^BEGIN:VCALENDAR/);

  expect(await screen.getByText(WRITE_COPY.notOnShelf, { exact: true }).count(), "the shelf sentence").toBe(
    onShelf ? 0 : 1,
  );

  await page.route(`**${LEAVE_PATH}`, (route) => route.fulfill({ status: 204 }));
  let keyText: string | null = null;
  if (hasKey) {
    // Until the box is ticked there is no Done, and every way out asks.
    expect(await page.locator(KEY_SAVED).count(), "the box before the card").toBe(0);
    expect(await asksBeforeLeaving(page, loadAway(page)), "asks before the card is open").toBe(true);
    await openKeyCard(page);
    await saveShot(page, dir, `${shot}-key-card`, size);
    keyText = await screen.locator("[data-live-backup-card] [data-live-key]").textContent();
    expect(await page.locator(KEY_SAVED).isChecked(), "the box at the start").toBe(false);
    expect(await done(page).count(), "Done before the tick").toBe(0);
    expect(await asksBeforeLeaving(page, loadAway(page)), "asks before the tick").toBe(true);
    const wordmark = screen.getByRole("link", { name: WRITE_COPY.wordmark, exact: true });
    expect(await asksBeforeLeaving(page, () => wordmark.click()), "the wordmark asks before the tick").toBe(true);
    await page.locator(KEY_SAVED).check();
  }
  await done(page).waitFor({ state: "visible" });
  expect(await asksBeforeLeaving(page, loadAway(page)), "asks when nothing can be lost").toBe(false);

  const letterId = await letterIdFromCard(page);
  expect(ics, "the letter's link in the calendar file").toContain(`/l/${letterId}`);
  // The card's own wax takes its pattern a moment after the card opens.
  await screen.locator('[data-live-letter-card] [data-wax="sealed"]').waitFor({ state: "visible", timeout: 10_000 });
  await saveShot(page, dir, `${shot}-letter-card`, size);
  return { letterId, keyText };
}

/** Press Done, and check that it lands on Your letters without a question. */
export async function pressDone(page: Page): Promise<void> {
  let asked = false;
  page.once("dialog", (dialog) => {
    asked = true;
    void dialog.accept();
  });
  await done(page).click();
  await page.locator('[data-screen="letters-locked"]').waitFor({ state: "visible", timeout: 10_000 });
  expect(new URL(page.url()).pathname, "where Done lands").toBe(LETTERS_HREF);
  expect(asked, "a question on Done").toBe(false);
}
