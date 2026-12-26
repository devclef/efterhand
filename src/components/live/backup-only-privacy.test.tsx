// The backup key never leaves the page while a letter is sealed with it alone
// (spec 22, Requirement 12). SealPage runs with the real flow, crypto and
// routes client, a fake passkey port and a fake server behind `fetch`. The page
// runs without a DOM (`write/fake-hooks.test-data.ts`), so everything that could
// carry the key out is recorded: requests, the console, addresses and storage.

import type * as ReactModule from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { CryptoModule } from "./crypto-module";

// Components may reach lib/crypto by import() only (reveal/import-boundary.test.ts).
type CreateFake = typeof import("@/lib/crypto/testing/fake-authenticator").createFakeAuthenticator;

const hold = vi.hoisted(() => ({
  crypto: null as unknown as CryptoModule,
  createFake: null as unknown as CreateFake,
  router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => hold.router }));
vi.mock("react-dom", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);
vi.mock("./useCryptoModule", () => ({ useCryptoModule: () => hold.crypto }));
vi.mock("@/components/reveal/figures-api", async (original) => ({
  ...(await original<object>()),
  useFigures: () => ({ status: "loading" }),
}));
vi.mock("./stepper/step-start", () => ({ startStep: () => {} }));

import { BackupOnlyScreen, type BackupOnlyScreenProps } from "@/components/write/BackupOnlyScreen";
import { WRITE_COPY } from "@/components/write/copy";
import { FailedScreen, type FailedScreenProps } from "@/components/write/FailedScreen";
import { runScreen } from "@/components/write/fake-hooks.test-data";
import { fakePage, type FakePage } from "@/components/write/fake-page";
import { LetterScreen, type LetterScreenProps } from "@/components/write/LetterScreen";
import { QuestionsScreen, type QuestionsScreenProps } from "@/components/write/QuestionsScreen";
import { SealScreen, type SealScreenProps } from "@/components/write/SealScreen";
import { encodeBase64url } from "@/lib/seal-format";

import { PREPARE_PATH, SEAL_PATH } from "./api";
import { SealPage } from "./SealPage";

const NOW = "2026-12-24T12:00:00.000Z";
const OPENS_AT = "2028-05-01T00:00:00.000Z";
const SERVER_SECRET = new Uint8Array(32).fill(7);
const CONSOLE = ["log", "info", "warn", "error", "debug", "trace", "dir", "table"] as const;

/** Everything that left the page or stayed on the device, by the way it went. */
interface Traces {
  requests: { url: string; method: string; headers: unknown; body: string }[];
  console: unknown[];
  storage: string[];
  clipboard: string[];
}

let traces: Traces;
let page: FakePage;

/** A storage that keeps a record of what was written, also after it is removed. */
function recordingStorage(name: string): Storage {
  const held = new Map<string, string>();
  return {
    get length() {
      return held.size;
    },
    key: (index) => [...held.keys()][index] ?? null,
    getItem: (key) => held.get(key) ?? null,
    setItem(key, value) {
      traces.storage.push(`${name} ${key} ${value}`);
      held.set(key, String(value));
    },
    removeItem: (key) => void held.delete(key),
    clear: () => held.clear(),
  };
}

/** The two routes of a seal, as the server answers them. */
async function fakeServer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  const body = init?.body == null ? "" : String(init.body);
  traces.requests.push({ url, method: init?.method ?? "GET", headers: init?.headers ?? {}, body });
  if (url === PREPARE_PATH) {
    const letterId = encodeBase64url(new Uint8Array(16).fill(3));
    return Response.json(
      { letterId, serverSecret: encodeBase64url(SERVER_SECRET), serverNow: NOW },
      { status: 201 },
    );
  }
  if (url === SEAL_PATH) {
    const { letterId, envelopeHash } = JSON.parse(body) as { letterId: string; envelopeHash: string };
    return Response.json({ letterId, sealedAt: NOW, opensAt: OPENS_AT, envelopeHash }, { status: 201 });
  }
  return new Response(null, { status: 404 });
}

beforeAll(async () => {
  hold.crypto = (await import("@/lib/crypto")) as unknown as CryptoModule;
  hold.createFake = (await import("@/lib/crypto/testing/fake-authenticator")).createFakeAuthenticator;
});

beforeEach(() => {
  traces = { requests: [], console: [], storage: [], clipboard: [] };
  page = fakePage();
  const globals = {
    localStorage: recordingStorage("localStorage"),
    sessionStorage: recordingStorage("sessionStorage"),
    navigator: {
      clipboard: { writeText: async (text: string) => void traces.clipboard.push(text) },
    },
  };
  Object.assign(page, globals, { print: () => {} });
  vi.stubGlobal("window", page);
  vi.stubGlobal("location", page.location);
  vi.stubGlobal("history", page.history);
  for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value);
  vi.stubGlobal("fetch", fakeServer);
  for (const method of CONSOLE) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void traces.console.push(...args));
  }
  hold.router.push.mockReset();
  hold.router.replace.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** An error's own text too: JSON leaves it out. */
const asText = (value: unknown): string =>
  value instanceof Error ? `${value.message} ${value.stack}` : typeof value === "string" ? value : JSON.stringify(value) ?? "";

/** Every form of the key that must not be found. */
function formsOf(keyText: string): string[] {
  const parsed = hold.crypto.parseBackupKey(keyText);
  if (!parsed.ok) throw new Error("the key on the screen does not parse");
  return [keyText, keyText.replaceAll("-", ""), encodeBase64url(parsed.key)];
}

/** Which ways out hold the key, in any of its forms and also URL-encoded. */
function leaks(keyText: string): string[] {
  const routes = [hold.router.push.mock.calls, hold.router.replace.mock.calls];
  const places: Record<string, unknown[]> = {
    requests: traces.requests.flatMap(({ url, headers, body }) => [url, headers, body]),
    console: traces.console,
    addresses: [...page.entries, ...page.pushes, ...page.loads, ...routes],
    storage: traces.storage,
  };
  const forms = formsOf(keyText);
  return Object.entries(places)
    .filter(([, values]) => {
      const text = values.map(asText).join("\n").toLowerCase();
      return forms.some((form) => text.includes(form.toLowerCase()));
    })
    .map(([name]) => name);
}

const until = (what: () => boolean) => vi.waitFor(() => expect(what()).toBe(true), { interval: 5 });

/** Writes a letter, closes the prompt, and starts the backup key. */
async function openBackupKey() {
  const deps = { port: hold.createFake({ failure: "cancel_create" }), nowMs: () => Date.parse(NOW) };
  const screen = runScreen(() => SealPage({ rpId: "localhost", appOrigin: "https://letters.test", deps }), []);
  const propsOf = <P,>(type: unknown) => screen.find(String(type), (el) => el.type === type) as P;
  const shows = (type: unknown) => screen.has((el) => el.type === type);

  const letter = propsOf<LetterScreenProps>(LetterScreen);
  letter.onDraftChange({ type: "TEXT_CHANGED", text: "Dear me" });
  letter.onDraftChange({ type: "ANSWER_CHANGED", index: 0, text: "The move" });
  letter.onNext();
  propsOf<QuestionsScreenProps>(QuestionsScreen).onNext();
  propsOf<SealScreenProps>(SealScreen).onCreatePress();
  await until(() => shows(FailedScreen));
  propsOf<FailedScreenProps>(FailedScreen).onBackupKey();
  const backupOnly = propsOf<BackupOnlyScreenProps>(BackupOnlyScreen);
  return {
    backupOnly,
    async seal() {
      backupOnly.onSealPress();
      await until(() => shows(SealScreen) && propsOf<SealScreenProps>(SealScreen).stage.kind === "stored");
    },
  };
}

describe("sealing with the backup key only", () => {
  it("keeps the key out of every request, the console, the address and storage", async () => {
    const { backupOnly, seal } = await openBackupKey();
    const key = backupOnly.keyText;
    expect(key).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{3,4}){6}$/);
    expect(traces.requests, "requests before the seal").toEqual([]);
    await seal();

    expect(traces.requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
      `POST ${PREPARE_PATH}`,
      `POST ${SEAL_PATH}`,
    ]);
    expect(leaks(key)).toEqual([]);
    expect(traces.storage).toEqual([]);
    expect(traces.console).toEqual([]);

    // The key looked for is the one that was used: it opens what was sent.
    const { envelope, envelopeHash } = JSON.parse(traces.requests[1]?.body ?? "") as {
      envelope: { wrappedDeks: { factor: string }[] };
      envelopeHash: string;
    };
    expect(envelope.wrappedDeks.map(({ factor }) => factor)).toEqual(["backup"]);
    const { openLetter, parseBackupKey } = await import("@/lib/crypto");
    const parsed = parseBackupKey(key);
    if (!parsed.ok) throw new Error("the key on the screen does not parse");
    const opened = await openLetter({
      envelope,
      envelopeHash,
      serverSecret: SERVER_SECRET,
      backupKey: parsed.key,
    });
    expect(opened).toMatchObject({ ok: true, payload: { letter_text: "Dear me" } });
  });

  it("gives the key to the clipboard only, on Copy, and nowhere on Print or Clear", async () => {
    const { backupOnly } = await openBackupKey();
    const screen = runScreen(() => BackupOnlyScreen(backupOnly), []);
    screen.press(WRITE_COPY.copyTheKey);
    await until(() => screen.has(({ props }) => "data-live-clear-key" in props));
    screen.press(WRITE_COPY.printKeyCard);
    (screen.find("clear", ({ props }) => "data-live-clear-key" in props).onClick as () => void)();
    await until(() => traces.clipboard.length === 2);
    expect(traces.clipboard).toEqual([backupOnly.keyText, ""]);
    expect(traces.requests).toEqual([]);
    expect(leaks(backupOnly.keyText)).toEqual([]);
  });

  it("would notice each form of the key on each way out", async () => {
    const { backupOnly } = await openBackupKey();
    const key = backupOnly.keyText;
    expect(leaks(key)).toEqual([]);
    for (const form of formsOf(key)) {
      const ways: [string, () => unknown][] = [
        ["requests", () => fetch(`/api/x?k=${form}`)],
        ["requests", () => fetch("/api/x", { method: "POST", body: JSON.stringify({ a: { form } }) })],
        ["requests", () => fetch("/api/x", { headers: { "x-key": form } })],
        ["console", () => console.warn("sealed", { form })],
        ["console", () => console.error(new Error(form))],
        ["addresses", () => window.history.pushState(null, "", `/seal#k=${form}`)],
        ["addresses", () => page.location.assign(`/l/a#k=${form}`)],
        ["addresses", () => hold.router.push(`/l/a#k=${form}`)],
        ["storage", () => localStorage.setItem("key", form)],
        ["storage", () => window.sessionStorage.setItem(form, "1")],
      ];
      for (const [place, leak] of ways) {
        await leak();
        expect(leaks(key), `${place}: ${leak}`).toEqual([place]);
        Object.assign(traces, { requests: [], console: [], storage: [] });
        for (const entry of page.entries) entry.href = "https://letters.test/seal";
        page.pushes.length = 0;
        page.loads.length = 0;
        hold.router.push.mockReset();
      }
    }
  });
});
