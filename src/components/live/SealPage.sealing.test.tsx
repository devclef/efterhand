// Sealing from the page to the server (spec 22, Requirement 5): the real flow,
// runner and crypto, with a fake passkey and fake routes. The page runs without
// a DOM (`write/fake-hooks.test-data.ts`).

import type * as ReactModule from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { CryptoModule } from "./crypto-module";

// Components may reach lib/crypto by import() only (reveal/import-boundary.test.ts).
type CreateFake = typeof import("@/lib/crypto/testing/fake-authenticator").createFakeAuthenticator;

const hold = vi.hoisted(() => ({
  crypto: null as unknown as CryptoModule,
  createFake: null as unknown as CreateFake,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {} }) }));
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
import { ConfirmScreen, type ConfirmScreenProps } from "@/components/write/ConfirmScreen";
import { FailedScreen, type FailedScreenProps } from "@/components/write/FailedScreen";
import { runScreen } from "@/components/write/fake-hooks.test-data";
import { fakePage } from "@/components/write/fake-page";
import { LetterScreen, type LetterScreenProps } from "@/components/write/LetterScreen";
import { QuestionsScreen, type QuestionsScreenProps } from "@/components/write/QuestionsScreen";
import { SealScreen, type SealScreenProps } from "@/components/write/SealScreen";
import { SealedScreen, type SealedScreenProps } from "@/components/write/SealedScreen";
import { formatLongDate } from "@/components/ui/letter-date";
import { encodeBase64url } from "@/lib/seal-format";

import type { SealApi, SealBody } from "./api";
import { sealingTimeZone } from "./real-opening";
import { SealPage } from "./SealPage";
import { LiveStepper } from "./stepper/LiveStepper";

const NOW = "2026-12-24T12:00:00.000Z";
const OPENS = "2028-05-01";

beforeAll(async () => {
  hold.crypto = (await import("@/lib/crypto")) as unknown as CryptoModule;
  hold.createFake = (await import("@/lib/crypto/testing/fake-authenticator")).createFakeAuthenticator;
});
beforeEach(() => void vi.stubGlobal("window", fakePage()));
afterEach(() => vi.unstubAllGlobals());

/** A written letter, on the Seal screen, with blue wax and its own date. */
function mount(config?: Parameters<CreateFake>[0]) {
  const port = hold.createFake(config);
  const sent: SealBody[] = [];
  /** Lets the server answer the seal request. */
  let store = () => {};
  const stored = new Promise<void>((resolve) => void (store = resolve));
  const api = {
    prepare: async () => ({
      ok: true,
      letterId: encodeBase64url(new Uint8Array(16)),
      serverSecret: encodeBase64url(new Uint8Array(32)),
      serverNow: NOW,
    }),
    seal: async (body: SealBody) => {
      sent.push(body);
      await stored;
      return {
        ok: true,
        letterId: body.letterId,
        sealedAt: NOW,
        opensAt: `${OPENS}T00:00:00.000Z`,
        envelopeHash: body.envelopeHash,
      };
    },
    status: async () => ({ ok: false }),
  } as unknown as SealApi;
  const deps = { port, api, nowMs: () => Date.parse(NOW) };
  const screen = runScreen(() => SealPage({ rpId: "localhost", appOrigin: "https://letters.test", deps }), []);
  const shows = (type: unknown) => screen.has((el) => el.type === type);
  const propsOf = <P,>(type: unknown) => screen.find(String(type), (el) => el.type === type) as P;
  const seal = () => propsOf<SealScreenProps>(SealScreen);

  const letter = propsOf<LetterScreenProps>(LetterScreen);
  letter.onDraftChange({ type: "TEXT_CHANGED", text: "Dear me" });
  letter.onDraftChange({ type: "ANSWER_CHANGED", index: 0, text: "The move" });
  letter.onNext();
  propsOf<QuestionsScreenProps>(QuestionsScreen).onNext();
  seal().onOpensOnChange(OPENS);
  seal().onWaxChange("blue");
  return {
    port,
    sent,
    store: () => store(),
    seal,
    shows,
    failed: () => propsOf<FailedScreenProps>(FailedScreen),
    backupOnly: () => propsOf<BackupOnlyScreenProps>(BackupOnlyScreen),
    questions: () => propsOf<QuestionsScreenProps>(QuestionsScreen),
    confirm: () => propsOf<ConfirmScreenProps>(ConfirmScreen),
    sealed: () => propsOf<SealedScreenProps>(SealedScreen),
    prompts: () => port.calls.map(({ method }) => method),
  };
}

const until = (what: () => boolean) => vi.waitFor(() => expect(what()).toBe(true), { interval: 5 });
type Envelope = { wax: string; header: Record<string, unknown> };
const envelopeOf = (sent: SealBody[]) => sent[0]?.envelope as unknown as Envelope;

describe("sealing a letter on /seal", () => {
  it("makes a passkey, confirms it, and shows the pattern only once the letter is stored", async () => {
    const page = mount();
    expect(page.prompts()).toEqual([]);
    page.seal().onCreatePress();
    // Inside the press: the browser drops a prompt that starts later.
    expect(page.prompts()).toEqual(["create"]);
    expect(page.seal().stage).toEqual({ kind: "waiting" });

    await until(() => page.shows(ConfirmScreen));
    expect(page.confirm().wax).toBe("blue");
    expect(page.prompts()).toEqual(["create"]);
    page.confirm().onConfirm();
    expect(page.prompts()).toEqual(["create", "get"]);

    await until(() => page.sent.length === 1);
    expect(page.seal().stage).toEqual({ kind: "sealing" });
    page.store();
    await until(() => page.seal().stage.kind === "stored");
    expect(page.seal()).toMatchObject({
      stage: { kind: "stored", envelopeHash: page.sent[0]?.envelopeHash },
      wax: "blue",
      opensOn: OPENS,
    });

    page.seal().onContinue();
    expect(page.sealed().state.envelopeHash).toBe(page.sent[0]?.envelopeHash);
    expect(page.shows(LiveStepper)).toBe(false);
  });

  it("seals the picked wax and a backup key into the letter", async () => {
    const page = mount();
    page.seal().onExistingPasskeyChange(true);
    page.seal().onExistingPress();
    page.store();
    await until(() => page.seal().stage.kind === "stored");
    // One prompt for a passkey the writer has.
    expect(page.prompts()).toEqual(["get"]);
    expect(envelopeOf(page.sent)).toMatchObject({ formatVersion: 3, wax: "blue" });
    page.seal().onContinue();
    expect(page.sealed().state.factors).toBe("both");
    expect(page.sealed().backupKeyText).toMatch(/^[0-9A-Z-]+$/);
  });

  it("shows the name the letter was sealed with, on its sealing day when it has none", async () => {
    const page = mount();
    page.seal().onExistingPress();
    page.store();
    await until(() => page.seal().stage.kind === "stored");
    page.seal().onContinue();
    // Noon UTC on 24 December, in the zone of the machine that runs the test.
    const day = formatLongDate(new Date(NOW), sealingTimeZone().timeZone);
    expect(page.sealed()).toMatchObject({ name: `Letter of ${day}`, wax: "blue", appOrigin: "https://letters.test" });
  });

  it("makes no backup key when the writer turned it off", async () => {
    const page = mount();
    page.seal().onBackupChange("none-understood");
    page.seal().onExistingPress();
    page.store();
    await until(() => page.seal().stage.kind === "stored");
    page.seal().onContinue();
    expect(page.sealed().state.factors).toBe("passkey");
    expect(page.sealed().backupKeyText).toBeNull();
  });

  it("keeps the date, the colour and the passkey switch after a closed prompt and Try again", async () => {
    const page = mount({ failure: "cancel_get" });
    page.seal().onExistingPasskeyChange(true);
    page.seal().onExistingPress();
    await until(() => page.shows(FailedScreen));
    expect(page.failed()).toMatchObject({ state: { tag: "cancelled", askedForExisting: true }, wax: "blue" });
    page.failed().onRetry();
    expect(page.seal()).toMatchObject({
      stage: { kind: "ready" },
      opensOn: OPENS,
      wax: "blue",
      backup: "key",
      existingPasskey: true,
    });

    page.port.configure({ failure: null });
    page.seal().onExistingPress();
    page.store();
    await until(() => page.seal().stage.kind === "stored");
    expect(envelopeOf(page.sent).wax).toBe("blue");
  });

  it("makes a new passkey when none was found, but only on the next press", async () => {
    const page = mount({ failure: "cancel_get" });
    page.seal().onExistingPasskeyChange(true);
    page.seal().onExistingPress();
    await until(() => page.shows(FailedScreen));
    page.failed().onNewPasskey();
    expect(page.seal()).toMatchObject({ stage: { kind: "ready" }, existingPasskey: false, wax: "blue" });
    expect(page.prompts()).toEqual(["get"]);
    page.seal().onCreatePress();
    expect(page.prompts()).toEqual(["get", "create"]);
  });

  it.each([
    { from: "a closed prompt", config: { failure: "cancel_create" }, state: { tag: "cancelled" } },
    {
      from: "a device that cannot lock",
      config: { available: false },
      state: { tag: "cannot_lock", passkeyCreated: false },
    },
  ] as const)("goes Back from the backup key to $from, with everything typed kept", async ({ config, state }) => {
    const page = mount(config);
    page.seal().onCreatePress();
    await until(() => page.shows(FailedScreen));
    expect(page.failed().state).toEqual(state);
    const prompts = page.prompts();
    page.failed().onBackupKey();
    page.backupOnly().onDecline();
    expect(page.failed()).toMatchObject({ state, wax: "blue" });
    expect(page.prompts()).toEqual(prompts);
    expect(page.sent).toEqual([]);

    page.failed().onRetry();
    expect(page.seal()).toMatchObject({ stage: { kind: "ready" }, opensOn: OPENS, wax: "blue", problem: "" });
    page.seal().onBack();
    expect(page.questions().draft).toMatchObject({ text: "Dear me", answers: ["The move"] });
  });

  it("seals with a backup key on a second try after Back, with no other prompt", async () => {
    const page = mount({ failure: "cancel_create" });
    page.seal().onCreatePress();
    await until(() => page.shows(FailedScreen));
    page.failed().onBackupKey();
    page.backupOnly().onDecline();

    page.failed().onBackupKey();
    expect(page.prompts()).toEqual(["create"]);
    expect(page.sent).toEqual([]);
    page.backupOnly().onSealPress();
    page.store();
    await until(() => page.shows(SealScreen) && page.seal().stage.kind === "stored");
    expect(page.prompts()).toEqual(["create"]);
    expect(envelopeOf(page.sent)).toMatchObject({ wax: "blue", wrappedDeks: [{ factor: "backup" }] });
  });
});
