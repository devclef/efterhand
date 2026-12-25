import type * as ReactModule from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UnlockViewProps } from "@/components/live/UnlockView";
import { runScreen, type RunningScreen } from "@/components/write/fake-hooks.test-data";
import { OPEN_COPY } from "./copy";
import type { OpeningStatusProps } from "./OpeningStatus";

/**
 * Unlock needs two loads: its own code and the crypto code (issue 135). Either
 * mocked module throws while its `down` flag is set, so its dynamic import
 * rejects as a lost chunk would. `OpeningFlow` runs with the real
 * `useOpeningFlow` on the DOM-free hooks, with only the server's answers faked,
 * so the presses of "Try again" go through the code that ships.
 */

const net = vi.hoisted(() => ({
  down: { unlock: false, crypto: false },
  asked: { unlock: 0, crypto: 0 },
}));

vi.mock("react", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);
vi.mock("@/components/wax/Wax", () => ({ Wax: () => null }));
vi.mock("@/components/reveal/api", () => ({
  getLetter: async () => ({
    outcome: "openable",
    envelope: { sealedAt: "2019-06-01T12:00:00.000Z" },
    envelopeHash: "h",
    wax: null,
  }),
  getSecret: async () => ({ outcome: "ok", serverSecret: "s" }),
  postOpening: async () => ({ outcome: "failed" }),
}));
vi.mock("@/components/live/unlock", async (original) => ({
  ...(await original<object>()),
  readUnlockEnvelope: () => ({
    ok: true,
    serverSecret: new Uint8Array(32),
    passkeyHeader: null,
    unlock: { passkey: null, backup: true },
  }),
}));

const KEY = "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A"; // made up, in the real shape

let running: RunningScreen | null = null;

/** Opens the letter page afresh, as a new page load would. */
async function open(initialBackupKey?: string) {
  vi.resetModules();
  // A mock is made again for each load, so a failed import can work next time.
  vi.doMock("@/components/live/UnlockView", async (original) => {
    net.asked.unlock += 1;
    if (net.down.unlock) throw new Error("chunk did not load");
    return original<object>();
  });
  vi.doMock("@/lib/crypto", () => {
    net.asked.crypto += 1;
    if (net.down.crypto) throw new Error("chunk did not load");
    return { browserAuthenticatorPort: {} };
  });
  const { OpeningFlow } = await import("@/components/reveal/OpeningFlow");
  const screen = runScreen(() => OpeningFlow({ letterId: "TestLetterTestLetter0A", initialBackupKey }), []);
  running = screen;
  const isUnlock = ({ props }: { props: object }) => "controls" in props;
  const isFailed = ({ props }: { props: object }) => "onRetry" in props && "line" in props;
  return {
    unlock: () => screen.find("Unlock", isUnlock) as unknown as UnlockViewProps,
    failed: () => screen.find("failed-load page", isFailed) as unknown as OpeningStatusProps,
    showsUnlock: () => screen.has(isUnlock),
    showsFailed: () => screen.has(isFailed),
    ready: () => screen.has(isUnlock) && (screen.find("Unlock", isUnlock) as unknown as UnlockViewProps).controls.ready,
  };
}

/** The import counts, then the counts after `act` has settled. */
async function asksDuring(act: () => void, settled: () => boolean) {
  const before = { ...net.asked };
  act();
  await vi.waitFor(() => expect(settled()).toBe(true));
  return { unlock: net.asked.unlock - before.unlock, crypto: net.asked.crypto - before.crypto };
}

beforeEach(() => {
  net.down = { unlock: false, crypto: false };
  net.asked = { unlock: 0, crypto: 0 };
});
afterEach(() => {
  running?.unmount();
  running = null;
});

const CASES = [
  ["only the crypto code", { unlock: false, crypto: true }],
  ["only the Unlock screen's code", { unlock: true, crypto: false }],
  ["both", { unlock: true, crypto: true }],
] as const;

describe("a failed load on the way to Unlock", () => {
  it("shows no failed-load page when both loads work", async () => {
    const page = await open();
    await vi.waitFor(() => expect(page.ready()).toBe(true));
    expect(page.showsFailed()).toBe(false);
  });

  it.each(CASES)("shows the failed-load page, and not Unlock, when %s fails", async (_name, down) => {
    net.down = { ...down };
    const page = await open(KEY);
    await vi.waitFor(() => expect(page.showsFailed()).toBe(true));
    expect(page.showsUnlock()).toBe(false);

    const { OpeningStatus } = await import("./OpeningStatus");
    const html = renderToStaticMarkup(createElement(OpeningStatus, page.failed()));
    expect(html).toContain('data-look="22"');
    expect(html).toMatch(new RegExp(`<h1[^>]*tabindex="-1"[^>]*>${OPEN_COPY.loadFailedHeading}</h1>`));
    expect(html).toMatch(new RegExp(`role="alert"[^>]*>${OPEN_COPY.loadFailed}<`));
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*data-primary=""[^>]*>Try again<\/button>/);
    expect(html).toMatch(/<nav aria-label="Pages"[^>]*><a[^>]*href="\/letters"[^>]*>Your letters<\/a><\/nav>/);
    expect(html).not.toContain(KEY);
  });

  it.each(CASES)("Try again loads what failed, keeps the key and focuses Unlock, when %s failed", async (_name, down) => {
    net.down = { ...down };
    const page = await open(KEY);
    // Wait until every load that is down has failed, not just the first.
    await vi.waitFor(() => {
      expect(page.showsFailed()).toBe(true);
      expect(net.asked.unlock).toBeGreaterThan(0);
      expect(net.asked.crypto).toBeGreaterThan(0);
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    net.down = { unlock: false, crypto: false };
    const asked = await asksDuring(() => page.failed().onRetry?.(), page.ready);
    expect(asked).toEqual({ unlock: down.unlock ? 1 : 0, crypto: down.crypto ? 1 : 0 });
    expect(page.showsFailed()).toBe(false);
    expect(page.unlock().keyText).toBe(KEY);
    expect(page.unlock().focusOnMount).toBe(true);
  });

  it("offers Try again once more when the second load fails too", async () => {
    net.down.crypto = true;
    const page = await open();
    await vi.waitFor(() => expect(page.showsFailed()).toBe(true));
    const asked = await asksDuring(() => page.failed().onRetry?.(), () => net.asked.crypto > 1 && page.showsFailed());
    expect(asked.crypto).toBe(1);
    // Unlock showed "Getting ready." in between, so the page replaces a screen.
    expect(page.failed().focusOnMount).toBe(true);
    net.down.crypto = false;
    page.failed().onRetry?.();
    await vi.waitFor(() => expect(page.ready()).toBe(true));
  });

  it("keeps a key typed while the crypto code was still loading", async () => {
    net.down.crypto = true;
    const page = await open();
    await vi.waitFor(() => expect(page.showsFailed()).toBe(true));
    page.failed().onRetry?.();
    await vi.waitFor(() => expect(page.showsUnlock()).toBe(true));
    page.unlock().onKeyTextChange(KEY);
    await vi.waitFor(() => expect(page.showsFailed()).toBe(true));
    net.down.crypto = false;
    page.failed().onRetry?.();
    await vi.waitFor(() => expect(page.ready()).toBe(true));
    expect(page.unlock().keyText).toBe(KEY);
  });
});
