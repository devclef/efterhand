import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { LIVE_COPY, REAL_COPY } from "@/components/live/copy";

import { CannotLockScreen, type CannotLockScreenProps } from "./CannotLockScreen";
import { runScreen } from "./fake-hooks.test-data";
import { leavingFor } from "./leaving.test-data";

const onFallbackStart = vi.fn();
const props: CannotLockScreenProps = {
  wax: "green",
  passkeyCreated: false,
  onFallbackStart,
  leaving: leavingFor(),
};
const draw = (change: Partial<CannotLockScreenProps> = {}) =>
  renderToStaticMarkup(<CannotLockScreen {...props} {...change} />);
const html = draw();

/** React escapes quotes in static markup. */
const esc = (text: string) => text.replace(/'/g, "&#x27;").replace(/"/g, "&quot;");

describe("CannotLockScreen", () => {
  it("sets the hooks tools/qa reads", () => {
    expect(html).toMatch(/data-look="22" data-screen="failed"/);
    expect(html).not.toContain("data-fits");
    expect(html.match(/data-look=/g)).toHaveLength(1);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*data-step-heading=""[^>]*tabindex="-1"/);
  });

  it("keeps the button the backup key walks press, as the one filled button", () => {
    const failure = html.slice(html.indexOf('data-live-failure="cannot_lock"'));
    expect(failure).toMatch(
      new RegExp(`<button type="button"[^>]*data-primary=""[^>]*>${LIVE_COPY.fallbackButton}</button>`),
    );
    expect(LIVE_COPY.fallbackButton).toBe("Seal with a backup key instead");
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(html.match(/<button/g)).toHaveLength(1);
  });

  it("has the words of the old screen, in order", () => {
    expect(html.replace(/<[^>]*>/g, "|").split("|").filter(Boolean)).toEqual(
      [
        "Efterhand",
        LIVE_COPY.cannotLockTitle,
        LIVE_COPY.cannotLockBody,
        LIVE_COPY.cannotLockNext1,
        LIVE_COPY.cannotLockNext2,
        LIVE_COPY.fallbackButton,
      ].map(esc),
    );
  });

  it("tells the writer to delete the passkey only when one was made", () => {
    expect(html).not.toContain(esc(REAL_COPY.passkeyDeleteNote));
    expect(draw({ passkeyCreated: true })).toContain(esc(REAL_COPY.passkeyDeleteNote));
  });

  it("disables the button without a way to start the backup key", () => {
    expect(html).not.toMatch(/<button[^>]*disabled/);
    expect(draw({ onFallbackStart: undefined })).toMatch(/<button[^>]*disabled=""/);
  });

  it("shows blank wax in the chosen colour", () => {
    expect(html).toContain('data-wax="blank"');
    expect(html).toContain("/wax/green-");
  });

  it("starts the backup key only on a press", () => {
    const screen = runScreen(() => CannotLockScreen(props), []);
    expect(onFallbackStart).not.toHaveBeenCalled();
    screen.press(LIVE_COPY.fallbackButton);
    expect(onFallbackStart).toHaveBeenCalledOnce();
  });

  it("has nothing of the old look", () => {
    expect(html).not.toMatch(/data-soil-strip|data-live-stepper|data-topbar|data-ghost/);
  });
});
