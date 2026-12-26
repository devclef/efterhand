import { readFileSync } from "node:fs";

import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { UnsealedBackupKeyCard } from "@/components/live/BackupKeyCard";
import { LIVE_COPY } from "@/components/live/copy";
import { Header, type HeaderAction, type HeaderWordmark } from "@/components/shell/Header";
import { Tick } from "@/components/shell/Tick";
import card from "@/lib/cards/card.module.css";

import { BackupOnlyScreen, type BackupOnlyScreenProps } from "./BackupOnlyScreen";
import styles from "./BackupOnlyScreen.module.css";
import { WRITE_COPY } from "./copy";
import { runScreen } from "./fake-hooks.test-data";
import { leavingFor } from "./leaving.test-data";

const KEY = "ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-234";
const onSealPress = vi.fn();
const onDecline = vi.fn();
const props: BackupOnlyScreenProps = {
  keyText: KEY,
  onSealPress,
  onDecline,
  printCard: <UnsealedBackupKeyCard keyText={KEY} />,
  leaving: leavingFor(),
};
const html = renderToStaticMarkup(<BackupOnlyScreen {...props} />);
const printAt = html.indexOf(`<div class="${styles.printOnly}"`);
/** What the screen shows, and what only paper shows. */
const fallback = html.slice(html.indexOf('data-live-fallback="backup"'), printAt);
const printed = html.slice(printAt, html.indexOf("</section>", printAt));
/** The words of the markup, one entry for each element that holds text. */
const wordsOf = (markup: string) => markup.replace(/^[^<]*>/, "").split(/<[^>]*>/).filter((text) => text.trim() !== "");

/** Runs the screen with a clipboard that answers `works`. */
function withClipboard(works: boolean) {
  const clipboard = { works };
  const writeText = vi.fn(async () => {
    if (!clipboard.works) throw new Error("refused");
  });
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  return { clipboard, writeText, screen: runScreen(() => BackupOnlyScreen(props), []) };
}

type Screen = ReturnType<typeof runScreen>;
const box = (screen: Screen) => screen.find("box", ({ type }) => type === Tick);
const tick = (screen: Screen, checked: boolean) =>
  (box(screen).onChange as (event: object) => void)({ target: { checked } });
const seal = (screen: Screen) =>
  screen.find("seal button", ({ props: p }) => p.children === WRITE_COPY.sealWithThisKey);
const status = (screen: Screen) => screen.find("status", ({ props: p }) => p.role === "status").children;
const clearShown = (screen: Screen) => screen.has(({ props: p }) => p.children === LIVE_COPY.keyClear);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("BackupOnlyScreen", () => {
  it("sets the hooks tools/qa reads", () => {
    expect(html).toMatch(/data-look="22" data-screen="backup-only"/);
    expect(html.match(/data-look=/g)).toHaveLength(1);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<h1[^>]*data-step-heading=""[^>]*tabindex="-1"[^>]*>${WRITE_COPY.backupKeyHeading}</h1>`));
  });

  it("says design.md's words in order, and nothing else", () => {
    expect(wordsOf(fallback)).toEqual([
      "Your backup key",
      "This key is the only way to open this letter. Efterhand cannot recover it.",
      ...KEY.split("-"),
      "Copy the key",
      "Print the key card",
      "I have saved this key. I understand a lost key means a lost letter.",
      "Seal with this key",
    ]);
  });

  it("holds exactly one box, key-saved, inside the backup key hook", () => {
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
    expect(fallback).toMatch(/<input type="checkbox"[^>]*name="key-saved"/);
    expect(fallback).toContain(WRITE_COPY.keySaved);
  });

  it("makes Seal with this key the only filled button, disabled until the box is ticked", () => {
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(fallback).toMatch(
      new RegExp(`<button type="button" disabled=""[^>]*data-primary=""[^>]*>${WRITE_COPY.sealWithThisKey}</button>`),
    );
    const screen = runScreen(() => BackupOnlyScreen(props), []);
    expect(seal(screen).disabled).toBe(true);
    tick(screen, true);
    expect(seal(screen).disabled).toBe(false);
    screen.press(WRITE_COPY.sealWithThisKey);
    expect(onSealPress).toHaveBeenCalledOnce();
  });

  it("holds the button again when the box is unticked", () => {
    const screen = runScreen(() => BackupOnlyScreen(props), []);
    tick(screen, true);
    tick(screen, false);
    expect(seal(screen).disabled).toBe(true);
  });

  it("shows one key, in its groups, which join to the key without hyphens", () => {
    expect(html.match(/data-live-key=/g)).toHaveLength(1);
    const shown = /<div[^>]*data-live-key="[^"]*"[^>]*>(.*?)<\/div>/.exec(html)?.[1] ?? "";
    const groups = [...shown.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((match) => match[1]);
    expect(groups).toEqual(KEY.split("-"));
    expect(shown.replace(/<[^>]*>/g, "")).toBe(KEY.replace(/-/g, ""));
  });

  it("goes back on Back in the header, and seals nothing", () => {
    const screen = runScreen(() => BackupOnlyScreen(props), []);
    const header = screen.find("header", ({ type }) => type === Header);
    const back = header.action as HeaderAction;
    expect(back.label).toBe("Back");
    back.onClick({} as never);
    expect(onDecline).toHaveBeenCalledOnce();
    expect(onSealPress).not.toHaveBeenCalled();
    // The wordmark keeps the way out that asks first.
    expect(header.wordmark as HeaderWordmark).toBe(props.leaving.wordmark);
  });

  it("copies the key, offers to clear it, and says each result", async () => {
    const { writeText, screen } = withClipboard(true);
    expect(status(screen)).toBe("");
    expect(clearShown(screen)).toBe(false);

    screen.press(WRITE_COPY.copyTheKey);
    await settle();
    expect(writeText).toHaveBeenLastCalledWith(KEY);
    expect(status(screen)).toBe(LIVE_COPY.keyCopied);
    expect(clearShown(screen)).toBe(true);
    expect(screen.focused()).toBeNull();

    screen.press(LIVE_COPY.keyClear);
    await settle();
    expect(writeText).toHaveBeenLastCalledWith("");
    expect(status(screen)).toBe(LIVE_COPY.keyCleared);
    expect(clearShown(screen)).toBe(false);
    expect(screen.focused()).toBe(WRITE_COPY.copyTheKey);
  });

  it("empties the line before a repeat copy, so it is announced again", async () => {
    const { screen } = withClipboard(true);
    screen.press(WRITE_COPY.copyTheKey);
    await settle();
    screen.press(WRITE_COPY.copyTheKey);
    expect(status(screen)).toBe("");
    await settle();
    expect(status(screen)).toBe(LIVE_COPY.keyCopied);
  });

  it("says so when the copy fails, and offers no clear", async () => {
    const { screen } = withClipboard(false);
    screen.press(WRITE_COPY.copyTheKey);
    await settle();
    expect(status(screen)).toBe(LIVE_COPY.keyCopyFailed);
    expect(clearShown(screen)).toBe(false);
  });

  it("keeps Clear, and the focus on it, when a clear or a later copy fails", async () => {
    const { clipboard, screen } = withClipboard(true);
    screen.press(WRITE_COPY.copyTheKey);
    await settle();
    clipboard.works = false;
    screen.press(LIVE_COPY.keyClear);
    await settle();
    expect(status(screen)).toBe(LIVE_COPY.keyClearFailed);
    expect(clearShown(screen)).toBe(true);
    expect(screen.focused()).toBeNull();
    screen.press(WRITE_COPY.copyTheKey);
    await settle();
    expect(status(screen)).toBe(LIVE_COPY.keyCopyFailed);
    expect(clearShown(screen)).toBe(true);
  });

  it.each([false, true])("leaves the box at %s on a copy, a print and a clear", async (ticked) => {
    const { screen } = withClipboard(true);
    vi.stubGlobal("window", { print: vi.fn() });
    tick(screen, ticked);
    for (const label of [WRITE_COPY.copyTheKey, WRITE_COPY.printKeyCard, LIVE_COPY.keyClear]) {
      screen.press(label);
      await settle();
      expect(box(screen).checked, label).toBe(ticked);
      expect(seal(screen).disabled, label).toBe(!ticked);
    }
    expect(onSealPress).not.toHaveBeenCalled();
  });

  it("has nothing of the old look", () => {
    expect(html).not.toMatch(/data-soil-strip|data-live-stepper|data-topbar|data-ghost/);
  });
});

describe("the printed key card", () => {
  it("prints on the press, and only then", () => {
    const print = vi.fn();
    vi.stubGlobal("window", { print });
    const screen = runScreen(() => BackupOnlyScreen(props), []);
    expect(print).not.toHaveBeenCalled();
    screen.press(WRITE_COPY.printKeyCard);
    expect(print).toHaveBeenCalledOnce();
  });

  it("is the one card on the page, so print shows nothing else", () => {
    expect(html.split(`class="${card.card} ${card.page}"`)).toHaveLength(2);
    expect(printed).toContain(`class="${card.card} ${card.page}"`);
  });

  it("holds the title, the key and how to keep it: no code, link or letter ID", () => {
    expect(wordsOf(printed)).toEqual(["Backup key card", ...KEY.split("-"), WRITE_COPY.backupCardKeep]);
    expect(printed).not.toMatch(/<svg|<img|<a |<button|href|\/l\/|#k=|data-live-key|data-live-card-link/);
  });

  it("is not on screen, so a screen reader does not read the key twice", () => {
    const css = readFileSync(new URL("./BackupOnlyScreen.module.css", import.meta.url), "utf8");
    expect(css).toMatch(/@media screen \{\s*\.printOnly \{\s*display: none;/);
  });
});
