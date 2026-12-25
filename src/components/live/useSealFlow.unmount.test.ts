// What happens to the passkey outputs when the page goes away (spec 22).
//
// The repo has no DOM test environment, so React's hooks are replaced by a small
// stand-in for this file, as in LiveLetter.strict-mode.test.ts. The test runs the
// effects and their cleanups itself, twice in a row for a strict mode mount. The
// crypto module and the runner are the real ones, on the fake authenticator.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Effect = () => void | (() => void);

const hooks = vi.hoisted(() => ({ effects: [] as Effect[], state: null as unknown }));

vi.mock("react", () => ({
  useCallback: (fn: unknown) => fn,
  useEffect: (effect: Effect) => void hooks.effects.push(effect),
  useReducer: (reduce: (state: unknown, event: unknown) => unknown, initial: unknown) => {
    hooks.state = initial;
    return [initial, (event: unknown) => (hooks.state = reduce(hooks.state, event))];
  },
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [initial, () => {}],
}));

import { encodeBase64url } from "@/lib/seal-format";

import type { SealApi } from "./api";
import type { CryptoModule } from "./crypto-module";
import type { SealState } from "./seal-machine";
import type { SealDeps, SealDraft } from "./seal-runner";
import { useSealFlow, type SealFlow } from "./useSealFlow";

const crypto: CryptoModule = await import("@/lib/crypto");
const { createFakeAuthenticator } = await import("@/lib/crypto/testing/fake-authenticator");

const NOW = "2026-12-25T12:00:00.000Z";
const DRAFT: SealDraft = {
  name: "",
  wax: "red",
  text: "A short note.",
  metricIds: [],
  figures: { fixture: false, series: new Map() },
  opensOn: "2027-12-25",
  timeZone: "UTC",
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
async function waitUntil(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !condition(); i++) await flush();
  expect(condition()).toBe(true);
}
const tag = () => (hooks.state as SealState).tag;
const isZero = (bytes: Uint8Array) => bytes.every((byte) => byte === 0);

/** Mounts the hook in strict mode, on prompts that wait until `answer()`. */
function mount() {
  const fake = createFakeAuthenticator();
  const buffers: Uint8Array[] = [];
  const waiting: (() => void)[] = [];
  const held = () => new Promise<void>((resolve) => waiting.push(resolve));
  const keep = (...found: (Uint8Array | null)[]) => {
    for (const bytes of found) if (bytes !== null) buffers.push(bytes);
  };
  const api = {
    prepare: vi.fn<SealApi["prepare"]>(async () => ({
      ok: true,
      letterId: encodeBase64url(new Uint8Array(16).fill(1)),
      serverSecret: encodeBase64url(new Uint8Array(32).fill(2)),
      serverNow: NOW,
    })),
    seal: vi.fn<SealApi["seal"]>(async (body) => ({
      ok: true,
      letterId: body.letterId,
      sealedAt: NOW,
      opensAt: "2027-12-25T00:00:00.000Z",
      envelopeHash: body.envelopeHash,
    })),
    status: vi.fn<SealApi["status"]>(async () => ({ ok: false })),
  };
  const deps: SealDeps = {
    port: fake,
    api,
    rpId: "localhost",
    now: () => Date.parse(NOW),
    crypto: {
      ...crypto,
      createPasskey: async (...args) => {
        await held();
        const result = await crypto.createPasskey(...args);
        if (result.ok) keep(result.createdPrf, result.createdShelfPrf);
        return result;
      },
      confirmPasskey: async (...args) => {
        await held();
        const result = await crypto.confirmPasskey(...args);
        if (result.ok) keep(result.prfOutput, result.shelfPrf);
        return result;
      },
      getSealingPasskey: async (...args) => {
        await held();
        const result = await crypto.getSealingPasskey(...args);
        if (result.ok) keep(result.prfOutput, result.shelfPrf);
        return result;
      },
    },
  };

  hooks.effects = [];
  let captured: SealFlow | undefined;
  function Page() {
    captured = useSealFlow(deps, DRAFT);
    return null;
  }
  Page();
  if (captured === undefined) throw new Error("hook did not run");
  const flow: SealFlow = captured;
  const run = () => hooks.effects.map((effect) => effect());
  const clean = (cleanups: ReturnType<typeof run>) => cleanups.forEach((cleanup) => cleanup?.());
  clean(run());
  const mounted = run();
  return {
    flow,
    api,
    buffers,
    answer: () => waiting.shift()?.(),
    unmount: () => clean(mounted),
  };
}

/** Makes the passkey and stops before the confirm press. */
async function untilCreated(page: ReturnType<typeof mount>) {
  page.flow.onCreatePress();
  page.answer();
  await waitUntil(() => tag() === "created");
  await flush();
  expect(page.buffers).toHaveLength(2);
}

describe("useSealFlow when the page goes away", () => {
  const consoleError = vi.spyOn(console, "error");
  beforeEach(() => consoleError.mockClear());
  afterEach(() => expect(consoleError).not.toHaveBeenCalled());

  it("still seals on both paths after a strict mode double mount", async () => {
    const created = mount();
    await untilCreated(created);
    expect(created.buffers.some(isZero)).toBe(false);
    created.flow.onConfirmPress();
    created.answer();
    await waitUntil(() => tag() === "sealed");
    await waitUntil(() => created.buffers.every(isZero));
    expect(created.buffers).toHaveLength(4);

    const existing = mount();
    existing.flow.onExistingPress();
    expect(tag()).toBe("using_existing");
    existing.answer();
    await waitUntil(() => tag() === "sealed");
    await waitUntil(() => existing.buffers.every(isZero));
    expect(existing.buffers).toHaveLength(2);
  });

  it("zeroes the create outputs at once when no prompt is open", async () => {
    const page = mount();
    await untilCreated(page);
    expect(page.buffers.some(isZero)).toBe(false);
    page.unmount();
    expect(page.buffers.every(isZero)).toBe(true);
  });

  it("zeroes a create result that arrives later", async () => {
    const page = mount();
    page.flow.onCreatePress();
    page.unmount();
    page.answer();
    await waitUntil(() => page.buffers.length === 2 && page.buffers.every(isZero));
  });

  it("zeroes everything when the confirm result arrives later, and seals nothing", async () => {
    const page = mount();
    await untilCreated(page);
    page.flow.onConfirmPress();
    page.unmount();
    // The open prompt still compares with them.
    expect(page.buffers.some(isZero)).toBe(false);
    page.answer();
    await waitUntil(() => page.buffers.length === 4 && page.buffers.every(isZero));
    expect(page.api.prepare).not.toHaveBeenCalled();
  });

  it("zeroes an existing passkey's result that arrives later, and seals nothing", async () => {
    const page = mount();
    page.flow.onExistingPress();
    page.unmount();
    page.answer();
    await waitUntil(() => page.buffers.length === 2 && page.buffers.every(isZero));
    expect(page.api.prepare).not.toHaveBeenCalled();
  });
});
