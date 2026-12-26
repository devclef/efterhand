/**
 * Tests for the sealing hook (useSealFlow.ts). The project has no DOM test
 * library, so the hook runs inside a capture component rendered with
 * renderToStaticMarkup. The handlers returned from that render are then called
 * directly. The passkey port and the routes are fakes, loaded and built here
 * with dynamic imports (import-boundary.test.ts forbids a static crypto import).
 */

import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { CryptoModule } from "./crypto-module";
import type { PrepareResult, SealApi, SealPostResult } from "./api";
import type { SealDeps, SealDraft } from "./seal-runner";
import { useSealFlow, type SealFlow } from "./useSealFlow";
import { sealReducer, type SealState } from "./seal-machine";
import { catalogueMetric, makeFigures } from "./test-figures.test-data";
import { encodeBase64url } from "@/lib/seal-format";

// A pass-through spy on the reducer. The hook keeps its state private, so the
// failed state's passkeyCreated flag is read from what the reducer returns.
// The implementation is the real reducer, so no other test changes.
vi.mock("./seal-machine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./seal-machine")>();
  return { ...actual, sealReducer: vi.fn(actual.sealReducer) };
});
const sealReducerSpy = vi.mocked(sealReducer);

const T0 = Date.parse("2026-11-02T10:00:00.000Z");

const PREPARED: PrepareResult = {
  ok: true,
  letterId: encodeBase64url(new Uint8Array(16)),
  serverSecret: encodeBase64url(new Uint8Array(32)),
  serverNow: "2026-11-02T10:00:00.000Z",
};

const SEALED: SealPostResult = {
  ok: true,
  letterId: encodeBase64url(new Uint8Array(16)),
  sealedAt: "2026-11-02T10:00:00.000Z",
  opensAt: "2027-06-01T00:00:00.000Z",
  envelopeHash: "a".repeat(64),
};

function draft(): SealDraft {
  return {
    name: "",
    wax: "red",
    text: "A short note.",
    metricIds: ["us-gasoline-regular"],
    figures: makeFigures([
      {
        metric: catalogueMetric("us-gasoline-regular"),
        figures: [{ period: "2026-10-26", value: "3.412" }],
      },
    ]),
    opensOn: "2027-06-01",
    timeZone: "UTC",
  };
}

async function buildDeps(fakeConfig: Parameters<typeof import("@/lib/crypto/testing/fake-authenticator").createFakeAuthenticator>[0] = {}) {
  const crypto = await import("@/lib/crypto");
  const { createFakeAuthenticator } = await import("@/lib/crypto/testing/fake-authenticator");
  const fake = createFakeAuthenticator(fakeConfig);
  const createSpy = vi.fn(fake.create);
  const getSpy = vi.fn(fake.get);
  const port = {
    isAvailable: () => fake.isAvailable(),
    create: createSpy,
    get: getSpy,
  };
  const api = {
    prepare: vi.fn(async () => PREPARED),
    seal: vi.fn<SealApi["seal"]>(async () => SEALED),
    status: vi.fn<SealApi["status"]>(async () => ({ ok: false })),
  };
  const deps: SealDeps = {
    crypto: crypto as CryptoModule,
    port,
    api: api as unknown as SealApi,
    rpId: "localhost",
    now: () => T0,
  };
  return { deps, createSpy, getSpy, api };
}

/** Renders the hook once and returns the handlers it produced. */
function mount(deps: SealDeps | null, d: SealDraft): SealFlow {
  let captured: SealFlow | undefined;
  function Capture() {
    captured = useSealFlow(deps, d);
    return null;
  }
  renderToStaticMarkup(createElement(Capture));
  if (captured === undefined) throw new Error("hook did not render");
  return captured;
}

/** Lets queued promise callbacks run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Polls until the condition holds. WebCrypto needs several macrotasks to seal. */
async function waitUntil(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !condition(); i++) await flush();
}

/**
 * Repeats a press after each macrotask until `done` holds. The hook refuses a
 * press while the previous step is still in flight, so under load the first
 * press can land too early. Retrying makes the test wait for the step, not for
 * a fixed number of ticks.
 */
async function pressUntil(press: () => void, done: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !done(); i++) {
    press();
    await flush();
  }
}

describe("useSealFlow double-press guard", () => {
  it("a second Create_Press before the first resolves starts one passkey prompt", async () => {
    const { deps, createSpy } = await buildDeps();
    const flow = mount(deps, draft());
    flow.onCreatePress();
    flow.onCreatePress();
    await flush();
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it("a second Confirm_Press before the first resolves starts one confirm and one seal", async () => {
    const { deps, createSpy, getSpy, api } = await buildDeps();
    const flow = mount(deps, draft());
    flow.onCreatePress();
    await waitUntil(() => createSpy.mock.calls.length > 0);
    await pressUntil(() => flow.onConfirmPress(), () => getSpy.mock.calls.length > 0);
    flow.onConfirmPress();
    await waitUntil(() => api.seal.mock.calls.length > 0);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(api.prepare).toHaveBeenCalledTimes(1);
    expect(api.seal).toHaveBeenCalledTimes(1);
  });

  it("Confirm_Press before a passkey exists starts no prompt", async () => {
    const { deps, createSpy, getSpy } = await buildDeps();
    const flow = mount(deps, draft());
    flow.onConfirmPress();
    await flush();
    expect(createSpy).not.toHaveBeenCalled();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it("presses do nothing while the crypto module is not loaded", async () => {
    const { createSpy } = await buildDeps();
    const flow = mount(null, draft());
    flow.onCreatePress();
    await flush();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("Retry after a cancelled passkey lets the writer press Create_Press again", async () => {
    const { deps, createSpy } = await buildDeps({ failure: "cancel_create" });
    const flow = mount(deps, draft());
    flow.onCreatePress();
    await waitUntil(() => createSpy.mock.calls.length > 0);
    await pressUntil(
      () => {
        flow.onRetry();
        flow.onCreatePress();
      },
      () => createSpy.mock.calls.length >= 2,
    );
    expect(createSpy).toHaveBeenCalledTimes(2);
  });
});

/**
 * Drives the flow to cannot_lock with a short PRF at Confirm_Press. The create
 * prompt succeeds, then the confirm prompt fails, so the reducer lands in
 * cannot_lock with passkeyCreated true and no prepare request is sent.
 */
async function reachCannotLock(flow: SealFlow, createSpy: { mock: { calls: unknown[] } }, getSpy: { mock: { calls: unknown[] } }): Promise<void> {
  flow.onCreatePress();
  await waitUntil(() => createSpy.mock.calls.length > 0);
  await pressUntil(() => flow.onConfirmPress(), () => getSpy.mock.calls.length > 0);
  await flush();
}

/** Deps whose crypto module records each generateBackupKey call. */
async function fallbackDeps(config: Parameters<typeof buildDeps>[0] = {}) {
  const built = await buildDeps(config);
  const generateSpy = vi.fn(built.deps.crypto.generateBackupKey);
  const crypto = { ...built.deps.crypto, generateBackupKey: generateSpy } as unknown as CryptoModule;
  return { ...built, generateSpy, deps: { ...built.deps, crypto } };
}

describe("useSealFlow backup-key fallback", () => {
  it("generates the key from the loaded module on FALLBACK_START, and not before", async () => {
    const { deps, createSpy, getSpy, generateSpy } = await fallbackDeps({ getPrf: "short" });
    const flow = mount(deps, draft());
    flow.onFallbackStart();
    await flush();
    expect(generateSpy).not.toHaveBeenCalled();

    await reachCannotLock(flow, createSpy, getSpy);
    await pressUntil(() => flow.onFallbackStart(), () => generateSpy.mock.calls.length > 0);
    flow.onFallbackStart();
    await flush();
    expect(generateSpy).toHaveBeenCalledTimes(1);
  });

  it("declining seals nothing and sends no request", async () => {
    const { deps, createSpy, getSpy, api, generateSpy } = await fallbackDeps({ getPrf: "short" });
    const flow = mount(deps, draft());
    await reachCannotLock(flow, createSpy, getSpy);
    await pressUntil(() => flow.onFallbackStart(), () => generateSpy.mock.calls.length > 0);

    flow.onFallbackDecline();
    flow.onFallbackSealPress();
    await flush();

    expect(api.prepare).not.toHaveBeenCalled();
    expect(api.seal).not.toHaveBeenCalled();
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(getSpy).toHaveBeenCalledTimes(1);
  });

  it("the seal press before a fallback start sends no request", async () => {
    const { deps, createSpy, getSpy, api } = await fallbackDeps({ getPrf: "short" });
    const flow = mount(deps, draft());
    await reachCannotLock(flow, createSpy, getSpy);
    flow.onFallbackSealPress();
    await flush();
    expect(api.prepare).not.toHaveBeenCalled();
  });

  it("sealing with the backup key sends one prepare and one seal and no passkey prompt", async () => {
    const { deps, createSpy, getSpy, api, generateSpy } = await fallbackDeps({ getPrf: "short" });
    const flow = mount(deps, draft());
    await reachCannotLock(flow, createSpy, getSpy);
    await pressUntil(() => flow.onFallbackStart(), () => generateSpy.mock.calls.length > 0);

    const promptsBefore = createSpy.mock.calls.length + getSpy.mock.calls.length;
    await pressUntil(() => flow.onFallbackSealPress(), () => api.seal.mock.calls.length > 0);
    flow.onFallbackSealPress();
    await waitUntil(() => api.seal.mock.calls.length > 0);

    expect(api.prepare).toHaveBeenCalledTimes(1);
    expect(api.seal).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls.length + getSpy.mock.calls.length).toBe(promptsBefore);
  });

  it("a backup-only seal posts a header with one backup wrap and no passkey fields", async () => {
    const { deps, createSpy, getSpy, api, generateSpy } = await fallbackDeps({ getPrf: "short" });
    const flow = mount(deps, draft());
    await reachCannotLock(flow, createSpy, getSpy);
    await pressUntil(() => flow.onFallbackStart(), () => generateSpy.mock.calls.length > 0);
    await pressUntil(() => flow.onFallbackSealPress(), () => api.seal.mock.calls.length > 0);
    await waitUntil(() => api.seal.mock.calls.length > 0);

    const calls = api.seal.mock.calls as unknown as [
      { envelope: { wrappedDeks: { factor: string }[]; rpId?: unknown; credentialId?: unknown; prfSalt?: unknown } },
    ][];
    const body = calls[0]?.[0];
    if (body === undefined) throw new Error("no seal request was posted");
    expect(body.envelope.wrappedDeks.map((w) => w.factor)).toEqual(["backup"]);
    expect(body.envelope).not.toHaveProperty("rpId");
    expect(body.envelope).not.toHaveProperty("credentialId");
    expect(body.envelope).not.toHaveProperty("prfSalt");
  });

  it("writes nothing to the console while the backup key is generated and sealed", async () => {
    const { deps, createSpy, getSpy, api, generateSpy } = await fallbackDeps({ getPrf: "short" });
    const calls: unknown[][] = [];
    const methods = ["log", "info", "warn", "error", "debug"] as const;
    const spies = methods.map((m) => vi.spyOn(console, m).mockImplementation((...args: unknown[]) => { calls.push(args); }));
    try {
      const flow = mount(deps, draft());
      await reachCannotLock(flow, createSpy, getSpy);
      await pressUntil(() => flow.onFallbackStart(), () => generateSpy.mock.calls.length > 0);
      await pressUntil(() => flow.onFallbackSealPress(), () => api.seal.mock.calls.length > 0);
      await waitUntil(() => api.seal.mock.calls.length > 0);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(calls).toEqual([]);
  });
});

describe("useSealFlow backup key after a closed prompt (spec 22, Requirement 5.7)", () => {
  /** Closes the first prompt: cancelled, with no passkey made. */
  async function closePrompt(press: "onCreatePress" | "onExistingPress") {
    const built = await fallbackDeps({ failure: press === "onCreatePress" ? "cancel_create" : "cancel_get" });
    const flow = mount(built.deps, draft());
    sealReducerSpy.mockClear();
    flow[press]();
    await waitUntil(() =>
      sealReducerSpy.mock.results.some(({ value }) => (value as SealState).tag === "cancelled"),
    );
    await flush();
    const lastState = () => sealReducerSpy.mock.results.at(-1)?.value as SealState;
    const prompts = () => built.createSpy.mock.calls.length + built.getSpy.mock.calls.length;
    return { ...built, flow, lastState, prompts };
  }

  it("shows one key, and makes no prompt and no request", async () => {
    const { flow, api, generateSpy, lastState, prompts } = await closePrompt("onCreatePress");
    flow.onFallbackStart();
    flow.onFallbackStart();
    await flush();
    expect(lastState()).toEqual({ tag: "fallback_key", origin: "cancelled", passkeyCreated: false });
    expect(generateSpy).toHaveBeenCalledTimes(1);
    expect(flow.getBackupKeyText()).not.toBeNull();
    expect(prompts()).toBe(1);
    expect(api.prepare).not.toHaveBeenCalled();
    expect(api.seal).not.toHaveBeenCalled();
  });

  it("declining drops the key and returns to the same screen", async () => {
    const { flow, api, lastState, prompts } = await closePrompt("onCreatePress");
    flow.onFallbackStart();
    flow.onFallbackDecline();
    await flush();
    expect(lastState()).toEqual({ tag: "cancelled" });
    expect(flow.getBackupKeyText()).toBeNull();
    expect(prompts()).toBe(1);
    expect(api.prepare).not.toHaveBeenCalled();
  });

  it("seals with the backup key alone, with no more prompts", async () => {
    const { flow, api, prompts } = await closePrompt("onCreatePress");
    flow.onFallbackStart();
    flow.onFallbackSealPress();
    await waitUntil(() => api.seal.mock.calls.length > 0);
    const body = api.seal.mock.calls[0]?.[0] as unknown as {
      envelope: { wrappedDeks: { factor: string }[] };
    };
    expect(body.envelope.wrappedDeks.map(({ factor }) => factor)).toEqual(["backup"]);
    expect(prompts()).toBe(1);
  });

  it("starts nothing when the closed prompt asked for a passkey the writer has", async () => {
    const { flow, generateSpy } = await closePrompt("onExistingPress");
    flow.onFallbackStart();
    expect(generateSpy).not.toHaveBeenCalled();
    expect(flow.getBackupKeyText()).toBeNull();
  });
});

/** A draft with the backup key card box ticked. */
function draftWithCard(): SealDraft {
  return { ...draft(), backupCard: true };
}

describe("useSealFlow backup key card at the seal step (R21.1)", () => {
  it("generates no backup key on Create_Press, and generates one at the seal step when ticked", async () => {
    const { deps, createSpy, getSpy, api, generateSpy } = await fallbackDeps();
    const flow = mount(deps, draftWithCard());
    flow.onCreatePress();
    await waitUntil(() => createSpy.mock.calls.length > 0);
    expect(generateSpy).not.toHaveBeenCalled();
    await pressUntil(() => flow.onConfirmPress(), () => getSpy.mock.calls.length > 0);
    await waitUntil(() => api.seal.mock.calls.length > 0);
    expect(generateSpy).toHaveBeenCalledTimes(1);
  });

  it("seals with both wraps, backup first, when the card box is ticked", async () => {
    const { deps, createSpy, getSpy, api } = await fallbackDeps();
    const flow = mount(deps, draftWithCard());
    flow.onCreatePress();
    await waitUntil(() => createSpy.mock.calls.length > 0);
    await pressUntil(() => flow.onConfirmPress(), () => getSpy.mock.calls.length > 0);
    await waitUntil(() => api.seal.mock.calls.length > 0);

    const calls = api.seal.mock.calls as unknown as [
      { envelope: { wrappedDeks: { factor: string }[] } },
    ][];
    const body = calls[0]?.[0];
    if (body === undefined) throw new Error("no seal request was posted");
    expect(body.envelope.wrappedDeks.map((w) => w.factor)).toEqual(["backup", "passkey"]);
  });

  it("generates no backup key and seals the passkey wrap alone when the card box is unticked", async () => {
    const { deps, createSpy, getSpy, api, generateSpy } = await fallbackDeps();
    const flow = mount(deps, draft());
    flow.onCreatePress();
    await waitUntil(() => createSpy.mock.calls.length > 0);
    await pressUntil(() => flow.onConfirmPress(), () => getSpy.mock.calls.length > 0);
    await waitUntil(() => api.seal.mock.calls.length > 0);

    expect(generateSpy).not.toHaveBeenCalled();
    const calls = api.seal.mock.calls as unknown as [
      { envelope: { wrappedDeks: { factor: string }[] } },
    ][];
    const body = calls[0]?.[0];
    if (body === undefined) throw new Error("no seal request was posted");
    expect(body.envelope.wrappedDeks.map((w) => w.factor)).toEqual(["passkey"]);
  });
});

describe("useSealFlow backup key text is held in a ref, not in state (R21.3)", () => {
  it("returns the printed key from the getter once the fallback starts", async () => {
    const { deps, createSpy, getSpy, generateSpy } = await fallbackDeps({ getPrf: "short" });
    const flow = mount(deps, draft());
    expect(flow.getBackupKeyText()).toBeNull();
    await reachCannotLock(flow, createSpy, getSpy);
    await pressUntil(() => flow.onFallbackStart(), () => generateSpy.mock.calls.length > 0);
    const text = flow.getBackupKeyText();
    expect(text).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){5}-[0-9A-Z]{3}$/);
  });

  it("clears the ref when the fallback is declined", async () => {
    const { deps, createSpy, getSpy, generateSpy } = await fallbackDeps({ getPrf: "short" });
    const flow = mount(deps, draft());
    await reachCannotLock(flow, createSpy, getSpy);
    await pressUntil(() => flow.onFallbackStart(), () => generateSpy.mock.calls.length > 0);
    expect(flow.getBackupKeyText()).not.toBeNull();
    flow.onFallbackDecline();
    expect(flow.getBackupKeyText()).toBeNull();
  });

  it("does not expose the key text as a state value on the flow", async () => {
    const { deps } = await fallbackDeps();
    const flow = mount(deps, draft());
    expect(flow).not.toHaveProperty("backupKeyText");
  });

  it("the hook source keeps the key text out of useState", () => {
    const source = readFileSync(resolve(__dirname, "useSealFlow.ts"), "utf8");
    expect(source).not.toMatch(/useState<string/);
    expect(source).toMatch(/const backupKeyText = useRef<string \| null>\(null\)/);
  });
});

describe("useSealFlow fake port: one create and at most one get under repeated presses (spec 20, Part C)", () => {
  it("three Create_Press calls make one create, and three Confirm_Press calls make at most one get", async () => {
    const { deps, createSpy, getSpy, api } = await buildDeps();
    const flow = mount(deps, draft());
    flow.onCreatePress();
    flow.onCreatePress();
    flow.onCreatePress();
    await waitUntil(() => createSpy.mock.calls.length > 0);
    await flush();
    expect(createSpy).toHaveBeenCalledTimes(1);

    await pressUntil(
      () => {
        flow.onConfirmPress();
        flow.onConfirmPress();
        flow.onConfirmPress();
      },
      () => getSpy.mock.calls.length > 0,
    );
    await waitUntil(() => api.seal.mock.calls.length > 0);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(getSpy.mock.calls.length).toBeLessThanOrEqual(1);
  });
});

/**
 * Backup-only start from the Seal_Step. The state is
 * not readable from the handlers, so "back at write" is checked by
 * onBackupOnlyStart, which returns true only from write with no press in flight.
 */
describe("useSealFlow backup-only start from the Seal_Step", () => {
  it("after Not now from seal_step the state is write and no key is held", async () => {
    const { deps } = await fallbackDeps();
    const flow = mount(deps, draft());
    expect(flow.onBackupOnlyStart()).toBe(true);
    expect(flow.getBackupKeyText()).not.toBeNull();

    flow.onFallbackDecline();

    expect(flow.getBackupKeyText()).toBeNull();
    expect(flow.onBackupOnlyStart()).toBe(true);
  });

  it("two starts with a seeded source give different keys", async () => {
    const { deps } = await fallbackDeps();
    const flow = mount(deps, draft());
    // A deterministic source: each call fills the buffer with the next value.
    let seed = 0;
    const spy = vi
      .spyOn(globalThis.crypto, "getRandomValues")
      .mockImplementation((arr) => {
        seed += 1;
        if (arr !== null) new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength).fill(seed);
        return arr;
      });
    try {
      expect(flow.onBackupOnlyStart()).toBe(true);
      const first = flow.getBackupKeyText();
      flow.onFallbackDecline();
      expect(flow.onBackupOnlyStart()).toBe(true);
      const second = flow.getBackupKeyText();

      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      expect(second).not.toBe(first);
    } finally {
      spy.mockRestore();
    }
  });

  it("a double Seal with this key sends one prepare request", async () => {
    const { deps, api } = await fallbackDeps();
    const flow = mount(deps, draft());
    expect(flow.onBackupOnlyStart()).toBe(true);

    flow.onFallbackSealPress();
    flow.onFallbackSealPress();
    await waitUntil(() => api.seal.mock.calls.length > 0);

    expect(api.prepare).toHaveBeenCalledTimes(1);
    expect(api.seal).toHaveBeenCalledTimes(1);
  });

  it("a failed seal clears the key and leaves the flow at failed until Try again", async () => {
    const { deps, api } = await fallbackDeps();
    api.seal.mockResolvedValueOnce({ ok: false, kind: "server" });
    const flow = mount(deps, draft());
    expect(flow.onBackupOnlyStart()).toBe(true);

    sealReducerSpy.mockClear();
    flow.onFallbackSealPress();
    await waitUntil(() => flow.getBackupKeyText() === null);

    expect(flow.getBackupKeyText()).toBeNull();
    // The FAILED event from the backup-only seal carries no passkey, and the
    // reducer keeps that flag in the failed state it returns.
    const failedIndex = sealReducerSpy.mock.calls.findIndex(
      ([, event]) => event.type === "FAILED",
    );
    expect(failedIndex).toBeGreaterThanOrEqual(0);
    expect(sealReducerSpy.mock.calls[failedIndex]?.[1]).toMatchObject({ passkeyCreated: false });
    expect(sealReducerSpy.mock.results[failedIndex]?.value).toMatchObject({
      tag: "failed",
      passkeyCreated: false,
    });
    // Failed is not write, so a backup-only start is refused.
    expect(flow.onBackupOnlyStart()).toBe(false);
  });

  it("Try again returns to write with no key held", async () => {
    const { deps, api } = await fallbackDeps();
    api.seal.mockResolvedValueOnce({ ok: false, kind: "server" });
    const flow = mount(deps, draft());
    expect(flow.onBackupOnlyStart()).toBe(true);
    flow.onFallbackSealPress();
    await waitUntil(() => flow.getBackupKeyText() === null);

    flow.onRetry();

    expect(flow.getBackupKeyText()).toBeNull();
    expect(flow.onBackupOnlyStart()).toBe(true);
  });
});

type FakeApi = Awaited<ReturnType<typeof buildDeps>>["api"];

/** Loses the seal answer. The status then knows the letter that was sent, or nothing. */
function loseAnswer(api: FakeApi, stored: boolean): void {
  api.seal.mockResolvedValue({ ok: false, kind: "network" });
  api.status.mockImplementation(async () => {
    const [body] = api.seal.mock.calls[0];
    return stored
      ? { ok: true, opensAt: "2027-06-01T00:00:00.000Z", envelopeHash: body.envelopeHash }
      : { ok: false };
  });
}

/** The state the reducer returned last. */
function lastState(): SealState {
  return sealReducerSpy.mock.results.at(-1)?.value as SealState;
}

describe("useSealFlow when the seal answer is lost (spec 22)", () => {
  it("a stored backup-only letter goes on to sealed and keeps its key", async () => {
    const { deps, api } = await buildDeps();
    loseAnswer(api, true);
    const flow = mount(deps, draft());
    expect(flow.onBackupOnlyStart()).toBe(true);
    const key = flow.getBackupKeyText();
    sealReducerSpy.mockClear();
    flow.onFallbackSealPress();
    await waitUntil(() => lastState()?.tag === "sealed");
    await flush();

    expect(lastState()).toMatchObject({ tag: "sealed", factors: "backup", onShelf: false });
    expect(sealReducerSpy.mock.calls.some(([, event]) => event.type === "FAILED")).toBe(false);
    expect(key).not.toBeNull();
    expect(flow.getBackupKeyText()).toBe(key);
    expect(api.seal).toHaveBeenCalledTimes(1);
    expect(api.status).toHaveBeenCalledTimes(1);
  });

  it("a letter that is not known gives the network failure and drops the key", async () => {
    const { deps, api } = await buildDeps();
    loseAnswer(api, false);
    const flow = mount(deps, draft());
    expect(flow.onBackupOnlyStart()).toBe(true);
    sealReducerSpy.mockClear();
    flow.onFallbackSealPress();
    await waitUntil(() => flow.getBackupKeyText() === null);

    expect(lastState()).toEqual({ tag: "failed", kind: "network", passkeyCreated: false });
    expect(api.seal).toHaveBeenCalledTimes(1);
    expect(api.status).toHaveBeenCalledTimes(1);
  });
});

describe("useSealFlow wipes the passkey outputs", () => {
  /** Deps that keep every PRF buffer the flow is handed. */
  async function wipeDeps(patch: Partial<CryptoModule> = {}) {
    const built = await buildDeps();
    const real = built.deps.crypto;
    const buffers: Uint8Array[] = [];
    const keep = (...found: (Uint8Array | null)[]) => {
      for (const buffer of found) {
        if (buffer === null) throw new Error("the fake gave no output");
        buffers.push(buffer);
      }
    };
    const createPasskey: CryptoModule["createPasskey"] = async (...args) => {
      const result = await real.createPasskey(...args);
      if (result.ok) keep(result.createdPrf, result.createdShelfPrf);
      return result;
    };
    const confirmPasskey: CryptoModule["confirmPasskey"] = async (...args) => {
      const result = await real.confirmPasskey(...args);
      if (result.ok) keep(result.prfOutput, result.shelfPrf);
      return result;
    };
    const getSealingPasskey: CryptoModule["getSealingPasskey"] = async (...args) => {
      const result = await real.getSealingPasskey(...args);
      if (result.ok) keep(result.prfOutput, result.shelfPrf);
      return result;
    };
    const crypto = { ...real, createPasskey, confirmPasskey, getSealingPasskey, ...patch };
    const deps = { ...built.deps, crypto };
    return { ...built, deps, buffers };
  }
  const allZero = (buffers: Uint8Array[]) => buffers.every((b) => b.every((byte) => byte === 0));

  it("after a sealed letter", async () => {
    const { deps, buffers, api } = await wipeDeps();
    const flow = mount(deps, draft());
    flow.onCreatePress();
    await pressUntil(() => flow.onConfirmPress(), () => buffers.length === 4);
    expect(allZero(buffers)).toBe(false);
    await waitUntil(() => api.seal.mock.calls.length > 0 && allZero(buffers));
    expect(buffers).toHaveLength(4);
    expect(allZero(buffers)).toBe(true);
  });

  it.each([
    ["is stored", true, "sealed"],
    ["is not known", false, "failed"],
  ])("after a lost answer, when the letter %s", async (_label, stored, tag) => {
    const { deps, buffers, api } = await wipeDeps();
    loseAnswer(api, stored);
    const flow = mount(deps, { ...draft(), backupCard: true });
    sealReducerSpy.mockClear();
    flow.onCreatePress();
    await pressUntil(() => flow.onConfirmPress(), () => buffers.length === 4);
    await waitUntil(() => lastState()?.tag === tag && allZero(buffers));
    expect(lastState().tag).toBe(tag);
    expect(allZero(buffers)).toBe(true);
    // Only a sealed letter keeps its key, for the card.
    expect(flow.getBackupKeyText() !== null).toBe(stored);
  });

  it("when the date became too early before the second prompt", async () => {
    const { deps, buffers, getSpy } = await wipeDeps();
    let now = T0;
    const flow = mount({ ...deps, now: () => now }, draft());
    flow.onCreatePress();
    await waitUntil(() => buffers.length === 2);
    expect(allZero(buffers)).toBe(false);
    now = Date.parse("2027-05-30T10:00:00.000Z");
    await pressUntil(() => flow.onConfirmPress(), () => allZero(buffers));
    expect(allZero(buffers)).toBe(true);
    expect(getSpy).not.toHaveBeenCalled();
  });

  it("the create outputs as soon as the confirm settles, before the seal is over", async () => {
    const { deps, buffers, api } = await wipeDeps();
    api.prepare.mockReturnValue(new Promise(() => {}));
    const flow = mount(deps, draft());
    flow.onCreatePress();
    await pressUntil(() => flow.onConfirmPress(), () => api.prepare.mock.calls.length > 0);
    expect(buffers).toHaveLength(4);
    expect(allZero(buffers.slice(0, 2))).toBe(true);
    expect(allZero(buffers.slice(2))).toBe(false);
  });

  it.each<[string, () => Promise<never>]>([
    ["is cancelled", async () => ({ ok: false, reason: "cancelled" }) as never],
    ["throws", () => Promise.reject(new Error("no"))],
  ])("the create outputs when the confirm prompt %s", async (_label, confirmPasskey) => {
    const { deps, buffers, api } = await wipeDeps({ confirmPasskey });
    const flow = mount(deps, draft());
    flow.onCreatePress();
    await waitUntil(() => buffers.length === 2);
    expect(allZero(buffers)).toBe(false);
    await pressUntil(() => flow.onConfirmPress(), () => allZero(buffers));
    expect(allZero(buffers)).toBe(true);
    expect(api.prepare).not.toHaveBeenCalled();
  });

  it("the create outputs on Try again", async () => {
    const { deps, buffers } = await wipeDeps();
    const flow = mount(deps, draft());
    flow.onCreatePress();
    await waitUntil(() => buffers.length === 2);
    await pressUntil(() => flow.onRetry(), () => allZero(buffers));
    expect(allZero(buffers)).toBe(true);
  });

  it("an existing passkey's outputs after a sealed letter", async () => {
    const { deps, buffers, api } = await wipeDeps();
    const flow = mount(deps, draft());
    flow.onExistingPress();
    await waitUntil(() => buffers.length === 2);
    expect(allZero(buffers)).toBe(false);
    await waitUntil(() => api.seal.mock.calls.length > 0 && allZero(buffers));
    expect(buffers).toHaveLength(2);
    expect(allZero(buffers)).toBe(true);
  });

  it("an existing passkey's outputs when making the backup key throws", async () => {
    const { deps, buffers, api } = await wipeDeps({
      generateBackupKey: () => {
        throw new Error("no key");
      },
    });
    const flow = mount(deps, { ...draft(), backupCard: true });
    sealReducerSpy.mockClear();
    flow.onExistingPress();
    await waitUntil(() => lastState()?.tag === "failed" && allZero(buffers));
    expect(buffers).toHaveLength(2);
    expect(allZero(buffers)).toBe(true);
    expect(lastState()).toEqual({ tag: "failed", kind: "server", passkeyCreated: false });
    expect(api.prepare).not.toHaveBeenCalled();
  });

  it("when making the backup key throws after the second prompt", async () => {
    const { deps, buffers, api } = await wipeDeps({
      generateBackupKey: () => {
        throw new Error("no key");
      },
    });
    const flow = mount(deps, { ...draft(), backupCard: true });
    flow.onCreatePress();
    await pressUntil(() => flow.onConfirmPress(), () => buffers.length === 4);
    await waitUntil(() => allZero(buffers));
    expect(allZero(buffers)).toBe(true);
    expect(api.prepare).not.toHaveBeenCalled();
  });
});

describe("useSealFlow with a passkey the writer already has", () => {
  it("makes one get and no create, however often it is pressed, and seals both wraps", async () => {
    const { deps, createSpy, getSpy, api } = await buildDeps();
    const flow = mount(deps, draftWithCard());
    sealReducerSpy.mockClear();
    flow.onExistingPress();
    flow.onExistingPress();
    flow.onCreatePress();
    expect(flow.onBackupOnlyStart()).toBe(false);
    await waitUntil(() => lastState()?.tag === "sealed");
    flow.onExistingPress();
    await flush();

    expect(lastState()).toMatchObject({ tag: "sealed", factors: "both", onShelf: true });
    expect(flow.getBackupKeyText()).not.toBeNull();
    expect(createSpy).not.toHaveBeenCalled();
    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(getSpy.mock.calls[0][0]).not.toHaveProperty("allowCredentialIds");
    expect(api.prepare).toHaveBeenCalledTimes(1);
    expect(api.seal).toHaveBeenCalledTimes(1);
  });

  it("is refused before the crypto module loads and while the create prompt is open", async () => {
    const { deps, createSpy, getSpy } = await buildDeps();
    mount(null, draft()).onExistingPress();
    const flow = mount(deps, draft());
    flow.onCreatePress();
    flow.onExistingPress();
    // Wait for the create prompt to end inside this test. Under load one tick
    // is not enough, and a late "created" then lands in the next test's spy.
    await waitUntil(() => lastState()?.tag === "created");
    // The passkey is made now, and only the confirm press may follow.
    flow.onExistingPress();
    await flush();
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(getSpy).not.toHaveBeenCalled();
  });

  it.each([
    [null, "invalid_date"],
    ["2026-11-10", "too_early"],
  ])("opens no prompt for the date %s", async (opensOn, kind) => {
    const { deps, getSpy, api } = await buildDeps();
    const flow = mount(deps, { ...draft(), opensOn });
    sealReducerSpy.mockClear();
    flow.onExistingPress();
    await flush();
    expect(lastState()).toEqual({ tag: "failed", kind, passkeyCreated: false });
    expect(getSpy).not.toHaveBeenCalled();
    expect(api.prepare).not.toHaveBeenCalled();
  });

  it("marks a cancel, sends nothing, and lets the writer press again", async () => {
    const { deps, getSpy, api } = await buildDeps({ failure: "cancel_get" });
    const flow = mount(deps, draft());
    sealReducerSpy.mockClear();
    flow.onExistingPress();
    await waitUntil(() => lastState()?.tag === "cancelled");
    expect(lastState()).toEqual({ tag: "cancelled", askedForExisting: true });
    await flush();
    flow.onRetry();
    flow.onExistingPress();
    await flush();
    expect(getSpy).toHaveBeenCalledTimes(2);
    expect(api.prepare).not.toHaveBeenCalled();
  });

  it("reports no passkey made when the wrap check fails after the prompt", async () => {
    const { deps, api } = await buildDeps();
    const sealLetter = () => Promise.reject(deps.crypto.SealError.wrapFailed());
    const flow = mount({ ...deps, crypto: { ...deps.crypto, sealLetter } }, draftWithCard());
    sealReducerSpy.mockClear();
    flow.onExistingPress();
    await waitUntil(() => lastState()?.tag === "cannot_lock");
    expect(lastState()).toEqual({ tag: "cannot_lock", passkeyCreated: false });
    expect(flow.getBackupKeyText()).toBeNull();
    expect(api.seal).not.toHaveBeenCalled();
  });
});

/**
 * The opening date is a required draft field. While it is unset, no path may
 * send a request, and the passkey path may not even open a prompt.
 */
describe("useSealFlow with no opening date", () => {
  const undated = (): SealDraft => ({ ...draft(), opensOn: null });

  /** The failed state the reducer reached, if it did. */
  const failedState = () =>
    sealReducerSpy.mock.results
      .map((result) => result.value as { tag: string; kind?: string })
      .find((state) => state.tag === "failed");

  it("Create_Press opens no passkey prompt and sends no request", async () => {
    const { deps, createSpy, getSpy, api } = await buildDeps();
    const flow = mount(deps, undated());
    sealReducerSpy.mockClear();
    flow.onCreatePress();
    await flush();
    expect(createSpy).not.toHaveBeenCalled();
    expect(getSpy).not.toHaveBeenCalled();
    expect(api.prepare).not.toHaveBeenCalled();
    expect(api.seal).not.toHaveBeenCalled();
    expect(failedState()).toMatchObject({ kind: "invalid_date" });
  });

  it("the backup-only seal sends no request and drops the key", async () => {
    const { deps, api } = await buildDeps();
    const flow = mount(deps, undated());
    expect(flow.onBackupOnlyStart()).toBe(true);
    sealReducerSpy.mockClear();
    flow.onFallbackSealPress();
    await waitUntil(() => flow.getBackupKeyText() === null);
    expect(api.prepare).not.toHaveBeenCalled();
    expect(api.seal).not.toHaveBeenCalled();
    expect(failedState()).toMatchObject({ kind: "invalid_date" });
  });

  it("posts a dated letter to the two real routes and to nothing else", async () => {
    const paths: string[] = [];
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const path = String(input);
        paths.push(path);
        const body = path.endsWith("/prepare") ? PREPARED : SEALED;
        return new Response(JSON.stringify(body), { status: 201 });
      });
    try {
      const { deps, createSpy, getSpy } = await buildDeps();
      const { sealApi } = await import("./api");
      const flow = mount({ ...deps, api: sealApi }, draft());
      flow.onCreatePress();
      await waitUntil(() => createSpy.mock.calls.length > 0);
      await pressUntil(() => flow.onConfirmPress(), () => getSpy.mock.calls.length > 0);
      await waitUntil(() => paths.length >= 2);
      await flush();
    } finally {
      fetchSpy.mockRestore();
    }
    expect(paths).toEqual(["/api/letters/prepare", "/api/letters/seal"]);
  });
});
