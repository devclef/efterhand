import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { LIVE_COPY } from "@/components/live/copy";
import { Tick } from "@/components/shell/Tick";

import { BackupOnlyScreen, type BackupOnlyScreenProps } from "./BackupOnlyScreen";
import { runScreen } from "./fake-hooks.test-data";
import { leavingFor } from "./leaving.test-data";

const KEY = "ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-234";
const onSealPress = vi.fn();
const onDecline = vi.fn();
const props: BackupOnlyScreenProps = {
  keyText: KEY,
  onSealPress,
  onDecline,
  origin: "cannot_lock",
  leaving: leavingFor(),
};
const draw = (change: Partial<BackupOnlyScreenProps> = {}) =>
  renderToStaticMarkup(<BackupOnlyScreen {...props} {...change} />);
const html = draw();
const fallback = html.slice(html.indexOf('data-live-fallback="backup"'));

/** React escapes quotes in static markup. */
const esc = (text: string) => text.replace(/'/g, "&#x27;").replace(/"/g, "&quot;");

/** Runs the screen with a clipboard that answers `works`. */
function withClipboard(works: boolean) {
  const writeText = vi.fn(async () => {
    if (!works) throw new Error("refused");
  });
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  return { writeText, screen: runScreen(() => BackupOnlyScreen(props), []) };
}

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
    expect(html).toMatch(new RegExp(`<h1[^>]*data-step-heading=""[^>]*tabindex="-1"[^>]*>${LIVE_COPY.fallbackTitle}</h1>`));
  });

  it("holds exactly one box, key-saved, inside the backup key hook", () => {
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
    expect(fallback).toMatch(/<input type="checkbox"[^>]*name="key-saved"/);
    expect(fallback).toContain(esc(LIVE_COPY.savedLabel));
  });

  it("makes Seal with this key the only filled button, disabled until the box is ticked", () => {
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(fallback).toMatch(
      new RegExp(`<button type="button" disabled=""[^>]*data-primary=""[^>]*>${LIVE_COPY.sealWithKey}</button>`),
    );
    const screen = runScreen(() => BackupOnlyScreen(props), []);
    const seal = () => screen.find("seal button", ({ props: p }) => p.children === LIVE_COPY.sealWithKey);
    expect(seal().disabled).toBe(true);
    const tick = screen.find("box", ({ type }) => type === Tick);
    (tick.onChange as (event: object) => void)({ target: { checked: true } });
    expect(seal().disabled).toBe(false);
    screen.press(LIVE_COPY.sealWithKey);
    expect(onSealPress).toHaveBeenCalledOnce();
  });

  it("shows the key in its groups, which join to the key without hyphens", () => {
    const box = /<div[^>]*data-live-key="[^"]*"[^>]*>(.*?)<\/div>/.exec(html)?.[1] ?? "";
    const groups = [...box.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((match) => match[1]);
    expect(groups).toEqual(KEY.split("-"));
    expect(box.replace(/<[^>]*>/g, "")).toBe(KEY.replace(/-/g, ""));
  });

  it("goes back on Not now, and seals nothing", () => {
    const screen = runScreen(() => BackupOnlyScreen(props), []);
    screen.press(LIVE_COPY.notNow);
    expect(onDecline).toHaveBeenCalledOnce();
    expect(onSealPress).not.toHaveBeenCalled();
  });

  it("says the passkey does not work on other devices only after cannot_lock", () => {
    expect(html).toContain("data-no-prf-other");
    expect(html).toContain("data-no-prf-press");
    expect(draw({ origin: "seal_step" })).not.toContain("data-no-prf-other");
  });

  it("copies the key, offers to clear it, and says each result", async () => {
    const { writeText, screen } = withClipboard(true);
    const status = () => screen.find("status", ({ props: p }) => p.role === "status").children;
    const clearShown = () => screen.has(({ props: p }) => p.children === LIVE_COPY.keyClear);
    expect(status()).toBe("");
    expect(clearShown()).toBe(false);

    screen.press(LIVE_COPY.copyKey);
    await settle();
    expect(writeText).toHaveBeenLastCalledWith(KEY);
    expect(status()).toBe(LIVE_COPY.keyCopied);
    expect(clearShown()).toBe(true);

    screen.press(LIVE_COPY.keyClear);
    await settle();
    expect(writeText).toHaveBeenLastCalledWith("");
    expect(status()).toBe(LIVE_COPY.keyCleared);
    expect(clearShown()).toBe(false);
    expect(screen.focused()).toBe(LIVE_COPY.copyKey);
  });

  it("says so when the copy fails, and offers no clear", async () => {
    const { screen } = withClipboard(false);
    screen.press(LIVE_COPY.copyKey);
    await settle();
    expect(screen.find("status", ({ props: p }) => p.role === "status").children).toBe(LIVE_COPY.keyCopyFailed);
    expect(screen.has(({ props: p }) => p.children === LIVE_COPY.keyClear)).toBe(false);
  });

  it("never ticks the box on a copy", async () => {
    const { screen } = withClipboard(true);
    screen.press(LIVE_COPY.copyKey);
    await settle();
    expect(screen.find("box", ({ type }) => type === Tick).checked).toBe(false);
  });

  it("has nothing of the old look", () => {
    expect(html).not.toMatch(/data-soil-strip|data-live-stepper|data-topbar|data-ghost/);
  });
});
