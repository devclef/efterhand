import type * as ReactModule from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UnlockViewProps } from "@/components/live/UnlockView";
import type { CeremonyFlowProps } from "@/components/reveal/CeremonyFlow";
import { runScreen, type RunningScreen } from "@/components/write/fake-hooks.test-data";
import { OPEN_COPY } from "./copy";
import type { OpeningStatusProps } from "./OpeningStatus";

/**
 * Unlock needs two loads: its own code and the crypto code (issue 135). Either
 * mocked module throws while its `down` flag is set, so its dynamic import
 * rejects as a lost chunk would. `OpeningFlow` runs with the real
 * `useOpeningFlow` on the DOM-free hooks, with only the server's answers faked,
 * so the presses of "Try again" go through the code that ships.
 *
 * Remember needs a third load, its own code, which is due once a key is right.
 * The mocked crypto code opens a made-up letter, so submitting the backup key
 * takes the real hook there.
 */

const net = vi.hoisted(() => ({
  down: { unlock: false, crypto: false, ceremony: false },
  asked: { unlock: 0, crypto: 0, ceremony: 0 },
  /** Remember's code arrives, and the key is checked, once these resolve. */
  ceremonyArrives: Promise.resolve(),
  keyChecked: Promise.resolve(),
  keyIsRight: true,
  keysTried: 0,
}));

/** What the made-up letter holds. */
const PAYLOAD = {
  letter_text: "A made-up letter for this test.",
  metrics: [],
  figures: [],
  recall_questions: [{ id: "q1", answer_type: "text", text: "What do I hope for?" }],
};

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

vi.mock("@/lib/seal-format", async (original) => ({
  ...(await original<object>()),
  parseEnvelope: () => ({
    ok: true,
    value: { sealedAt: "2019-06-01T12:00:00.000Z", opensAt: "2020-06-01T12:00:00.000Z" },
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
    return {
      browserAuthenticatorPort: {},
      parseBackupKey: () => ({ ok: true, key: new Uint8Array(16) }),
      openLetter: async () => {
        net.keysTried += 1;
        await net.keyChecked;
        return net.keyIsRight
          ? { ok: true, payload: PAYLOAD, openingKey: {} }
          : { ok: false, error: { kind: "wrong_key" } };
      },
    };
  });
  vi.doMock("@/components/reveal/CeremonyFlow", async () => {
    net.asked.ceremony += 1;
    await net.ceremonyArrives;
    if (net.down.ceremony) throw new Error("chunk did not load");
    return { CeremonyFlow: () => null };
  });
  const { OpeningFlow } = await import("@/components/reveal/OpeningFlow");
  let blankDraws = 0;
  const screen = runScreen(() => {
    const drawn = OpeningFlow({ letterId: "TestLetterTestLetter0A", initialBackupKey });
    if (!drawn) blankDraws += 1;
    return drawn;
  }, []);
  running = screen;
  const isUnlock = ({ props }: { props: object }) => "controls" in props;
  const isFailed = ({ props }: { props: object }) => "onRetry" in props && "line" in props;
  const isStatus = ({ props }: { props: object }) => "line" in props && !("onRetry" in props);
  const isCeremony = ({ props }: { props: object }) => "flow" in props;
  return {
    unlock: () => screen.find("Unlock", isUnlock) as unknown as UnlockViewProps,
    failed: () => screen.find("failed-load page", isFailed) as unknown as OpeningStatusProps,
    status: () => screen.find("status page", isStatus) as unknown as OpeningStatusProps,
    ceremony: () => screen.find("ceremony", isCeremony) as unknown as CeremonyFlowProps,
    showsStatus: () => screen.has(isStatus),
    showsCeremony: () => screen.has(isCeremony),
    /** How many times the page was drawn with nothing on it. */
    blankDraws: () => blankDraws,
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
  return {
    unlock: net.asked.unlock - before.unlock,
    crypto: net.asked.crypto - before.crypto,
    ceremony: net.asked.ceremony - before.ceremony,
  };
}

/** A promise, and the call that resolves it. */
function held() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
}

/** Long enough for every import and answer that is not held to settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Opens the page with the backup key filled in, and submits it from Unlock. */
async function openAndSubmitKey() {
  const page = await open(KEY);
  await vi.waitFor(() => expect(page.ready()).toBe(true));
  page.unlock().controls.backup(page.unlock().keyText);
  return page;
}

/** The markup of a status or failed-load page. */
async function markupOf(props: OpeningStatusProps) {
  const { OpeningStatus } = await import("./OpeningStatus");
  return renderToStaticMarkup(createElement(OpeningStatus, props));
}

beforeEach(() => {
  net.down = { unlock: false, crypto: false, ceremony: false };
  net.asked = { unlock: 0, crypto: 0, ceremony: 0 };
  net.ceremonyArrives = Promise.resolve();
  net.keyChecked = Promise.resolve();
  net.keyIsRight = true;
  net.keysTried = 0;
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
    net.down = { ...net.down, ...down };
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
    net.down = { ...net.down, ...down };
    const page = await open(KEY);
    // Wait until every load that is down has failed, not just the first.
    await vi.waitFor(() => {
      expect(page.showsFailed()).toBe(true);
      expect(net.asked.unlock).toBeGreaterThan(0);
      expect(net.asked.crypto).toBeGreaterThan(0);
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    net.down = { unlock: false, crypto: false, ceremony: false };
    const asked = await asksDuring(() => page.failed().onRetry?.(), page.ready);
    expect(asked).toEqual({ unlock: down.unlock ? 1 : 0, crypto: down.crypto ? 1 : 0, ceremony: 0 });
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

describe("the load of Remember's code after a key is given", () => {
  it("keeps Unlock on screen, checking the seal, while the code is slow after a correct key", async () => {
    const code = held();
    net.ceremonyArrives = code.promise;
    const page = await openAndSubmitKey();
    await vi.waitFor(() => expect(net.keysTried).toBe(1));
    await settle();
    // No page in between: tools/qa would take a second data-screen="unlock" for a new key step.
    expect(page.showsCeremony()).toBe(false);
    expect(page.showsStatus()).toBe(false);
    expect(page.unlock().checking).toBe(true);
    expect(page.unlock().notice).toBeNull();
    expect(page.unlock().keyText).toBe(KEY);

    code.release();
    await vi.waitFor(() => expect(page.showsCeremony()).toBe(true));
    expect(page.ceremony().flow.state.tag).toBe("recall");
    expect(page.blankDraws()).toBe(0);
  });

  it("shows the failed-load page when the code fails after a correct key", async () => {
    net.down.ceremony = true;
    const page = await openAndSubmitKey();
    await vi.waitFor(() => expect(page.showsFailed()).toBe(true));
    expect(page.showsCeremony()).toBe(false);
    expect(page.showsUnlock()).toBe(false);
    expect(page.failed().focusOnMount).toBe(true);
    const html = await markupOf(page.failed());
    expect(html).toMatch(new RegExp(`<h1[^>]*tabindex="-1"[^>]*>${OPEN_COPY.loadFailedHeading}</h1>`));
    expect(html).toMatch(new RegExp(`role="alert"[^>]*>${OPEN_COPY.loadFailed}<`));
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*>Try again<\/button>/);
    expect(html).not.toContain(KEY);
    expect(page.blankDraws()).toBe(0);
  });

  it("Try again loads only that code, and keeps the opened letter without asking for the key", async () => {
    net.down.ceremony = true;
    const page = await openAndSubmitKey();
    await vi.waitFor(() => expect(page.showsFailed()).toBe(true));

    net.down.ceremony = false;
    const code = held();
    net.ceremonyArrives = code.promise;
    const asked = await asksDuring(
      () => page.failed().onRetry?.(),
      () => net.asked.ceremony > 1 && page.showsStatus(),
    );
    expect(asked).toEqual({ unlock: 0, crypto: 0, ceremony: 1 });
    expect(page.showsUnlock()).toBe(false);

    code.release();
    await vi.waitFor(() => expect(page.showsCeremony()).toBe(true));
    expect(net.asked.ceremony).toBe(2);
    expect(net.keysTried).toBe(1);
    const { state } = page.ceremony().flow;
    expect(state.tag === "recall" && state.opened.payload).toBe(PAYLOAD);
    expect(page.blankDraws()).toBe(0);
  });

  it("shows the failed-load page again after a second failure, and a later Try again works", async () => {
    net.down.ceremony = true;
    const page = await openAndSubmitKey();
    await vi.waitFor(() => expect(page.showsFailed()).toBe(true));
    page.failed().onRetry?.();
    expect(page.showsFailed()).toBe(false);
    await vi.waitFor(() => expect(page.showsFailed()).toBe(true));
    expect(net.asked.ceremony).toBe(2);
    expect(page.failed().focusOnMount).toBe(true);

    net.down.ceremony = false;
    page.failed().onRetry?.();
    await vi.waitFor(() => expect(page.showsCeremony()).toBe(true));
    expect(page.blankDraws()).toBe(0);
  });

  it("goes back to Unlock with the wrong-key notice when the code failed and the key is wrong", async () => {
    const check = held();
    net.keyChecked = check.promise;
    net.keyIsRight = false;
    net.down.ceremony = true;
    const page = await openAndSubmitKey();
    await vi.waitFor(() => expect(net.asked.ceremony).toBe(1));
    await settle();
    // The load has failed, but the key is still being checked.
    expect(page.showsFailed()).toBe(false);
    expect(page.unlock().checking).toBe(true);

    check.release();
    await vi.waitFor(() => expect(page.unlock().notice).toBe("wrong_backup"));
    expect(page.showsFailed()).toBe(false);
    expect(page.unlock().checking).toBe(false);
    expect(page.unlock().keyText).toBe(KEY);
  });
});
