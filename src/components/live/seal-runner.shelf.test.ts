/**
 * Format 3 and the shelf entry (spec 22, design.md "Seal format 3" and "The
 * Efterhand passkey and the shelf"). The real crypto module seals, the fake
 * authenticator answers the prompts, and the seal body is checked with the
 * route's own schemas. The crypto module is loaded with a dynamic import
 * (import-boundary.test.ts).
 */

import { describe, expect, it, vi } from "vitest";

import { shelfAllowed, shelfBodySchema } from "@/lib/letter-store/shelf";
import { encodeBase64url, parseEnvelope } from "@/lib/seal-format";

import type { PrepareResult, SealApi, SealBody, SealPostResult, StatusResult } from "./api";
import type { CryptoModule } from "./crypto-module";
import {
  pressConfirm,
  pressCreate,
  pressExisting,
  sealWithBackupKey,
  sealWithPasskey,
  type SealDeps,
  type SealDraft,
} from "./seal-runner";

const crypto: CryptoModule = await import("@/lib/crypto");
const { createFakeAuthenticator } = await import("@/lib/crypto/testing/fake-authenticator");

type FakeConfig = NonNullable<Parameters<typeof createFakeAuthenticator>[0]>;

const RP_ID = "localhost";
/** 26 December in Auckland, 25 December in UTC. */
const NOW = "2026-12-25T12:00:00.000Z";
const LETTER_ID = encodeBase64url(Uint8Array.from({ length: 16 }, (_, i) => i + 1));
const SECRET = Uint8Array.from({ length: 32 }, (_, i) => i + 100);

function draft(patch: Partial<SealDraft> = {}): SealDraft {
  return {
    name: "  About the garden ",
    wax: "red",
    text: "A short note.",
    metricIds: [],
    figures: { fixture: false, series: new Map() },
    opensOn: "2027-12-25",
    timeZone: "Pacific/Auckland",
    ...patch,
  };
}

interface Options {
  fake?: FakeConfig;
  crypto?: Partial<CryptoModule>;
  prepare?: () => Promise<PrepareResult>;
  seal?: (body: SealBody) => Promise<SealPostResult>;
  status?: (sent: SealBody) => StatusResult;
}

function harness(options: Options = {}) {
  const fake = createFakeAuthenticator(options.fake);
  const secrets: Record<string, Uint8Array> = {};
  const bodies: SealBody[] = [];
  const api: SealApi = {
    prepare:
      options.prepare ??
      (async () => ({
        ok: true,
        letterId: LETTER_ID,
        serverSecret: encodeBase64url(SECRET),
        serverNow: NOW,
      })),
    seal: async (body) => {
      bodies.push(body);
      if (options.seal) return options.seal(body);
      const { sealedAt, opensAt } = body.envelope as { sealedAt: string; opensAt: string };
      return { ok: true, letterId: body.letterId, sealedAt, opensAt, envelopeHash: body.envelopeHash };
    },
    status: async () => options.status?.(bodies[bodies.length - 1]) ?? { ok: false },
  };
  const deps: SealDeps = {
    port: fake,
    api,
    rpId: RP_ID,
    now: () => Date.parse(NOW),
    crypto: {
      ...crypto,
      // Both keep the runner's own buffer, so a test can see it wiped.
      sealLetter: (input) => {
        secrets.serverSecret = input.serverSecret;
        return crypto.sealLetter(input);
      },
      openShelf: async (...args) => {
        const shelf = await crypto.openShelf(...args);
        if (shelf.ok) secrets.token = shelf.shelfToken;
        return shelf;
      },
      ...options.crypto,
    },
  };
  return { deps, fake, bodies, secrets };
}

type Harness = ReturnType<typeof harness>;

async function confirmPasskey({ deps, secrets }: Harness) {
  const created = await pressCreate(deps, "Test passkey");
  if (!created.ok) throw new Error(created.event.type);
  const confirmed = await pressConfirm(deps, created.created);
  if (!confirmed.ok) throw new Error(confirmed.event.type);
  secrets.prfOutput = confirmed.confirmed.prfOutput;
  if (confirmed.confirmed.shelfPrf) secrets.shelfPrf = confirmed.confirmed.shelfPrf;
  return confirmed.confirmed;
}

/** The one prompt for a passkey the writer already has. */
async function useExisting({ deps, secrets }: Harness) {
  const step = await pressExisting(deps);
  if (!step.ok) throw new Error(step.event.type);
  secrets.prfOutput = step.confirmed.prfOutput;
  if (step.confirmed.shelfPrf) secrets.shelfPrf = step.confirmed.shelfPrf;
  return step.confirmed;
}

/** Both prompts, then the seal. The backup key is only there to open the letter. */
async function sealOne(h: Harness, patch: Partial<SealDraft> = {}) {
  const confirmed = await confirmPasskey(h);
  const backupKey = crypto.generateBackupKey();
  const outcome = await sealWithPasskey(h.deps, { draft: draft(patch), confirmed, backupKey });
  return { outcome, backupKey };
}

async function openBody(body: SealBody, backupKey: ReturnType<CryptoModule["generateBackupKey"]>) {
  const opened = await crypto.openLetter({
    envelope: body.envelope,
    envelopeHash: body.envelopeHash,
    serverSecret: SECRET.slice(),
    backupKey,
  });
  if (!opened.ok) throw new Error(opened.error.kind);
  return opened.payload;
}

describe("every letter is sealed in format 3", () => {
  it.each([
    ["  About the garden ", "About the garden"],
    ["   ", "Letter of 26 December 2026"],
  ])("a name typed as %j is sealed, and shelved, as %j", async (typed, name) => {
    const h = harness();
    const { outcome, backupKey } = await sealOne(h, { name: typed });
    expect(outcome).toMatchObject({ ok: true, event: { onShelf: true } });

    const [body] = h.bodies;
    expect(body.envelope).toMatchObject({ formatVersion: 3, wax: "red" });
    expect(await openBody(body, backupKey)).toMatchObject({ format_version: 3, name });

    // What Your letters does later with the same passkey.
    const shelf = await crypto.openShelf(h.fake, { rpId: RP_ID });
    if (!shelf.ok) throw new Error(shelf.reason);
    expect(body.shelf?.token).toBe(encodeBase64url(shelf.shelfToken));
    const sent = shelfBodySchema.parse(body.shelf);
    const shown = await crypto.decryptShelfName(shelf.shelfNameKey, LETTER_ID, {
      nonce: Uint8Array.from(sent.nameNonce),
      ciphertext: Uint8Array.from(sent.nameCiphertext),
    });
    expect(shown).toBe(name);
  });

  it("puts the draft's own wax in the header", async () => {
    const h = harness();
    await sealOne(h, { wax: "ochre" });
    expect(h.bodies[0].envelope).toMatchObject({ wax: "ochre" });
  });

  it("sends a shelf entry the seal route accepts, and asks for two prompts only", async () => {
    const h = harness();
    await sealOne(h);
    const header = parseEnvelope(h.bodies[0].envelope);
    if (!header.ok) throw new Error("the envelope does not parse");
    expect(shelfAllowed(header.value)).toBe(true);
    expect(h.fake.calls.map((call) => call.method)).toEqual(["create", "get"]);
  });
});

describe("a passkey the writer already has", () => {
  it("calls getSealingPasskey before the press returns", async () => {
    const getSealingPasskey = vi.fn(crypto.getSealingPasskey);
    const { deps } = harness({ crypto: { getSealingPasskey } });
    const pending = pressExisting(deps);
    expect(getSealingPasskey).toHaveBeenCalledTimes(1);
    await pending;
  });

  it("seals with a single get and no allowed credentials, and the passkey opens the letter", async () => {
    const h = harness();
    const confirmed = await useExisting(h);
    const prfOutput = confirmed.prfOutput.slice();
    const outcome = await sealWithPasskey(h.deps, { draft: draft(), confirmed });
    expect(outcome).toMatchObject({ ok: true, event: { factors: "passkey", onShelf: true } });
    expect(h.fake.calls.map((call) => call.method)).toEqual(["get"]);
    expect(h.fake.calls[0].options).not.toHaveProperty("allowCredentialIds");

    const [body] = h.bodies;
    const opened = await crypto.openLetter({
      envelope: body.envelope,
      envelopeHash: body.envelopeHash,
      serverSecret: SECRET.slice(),
      passkey: { prfOutput },
    });
    expect(opened).toMatchObject({ ok: true, payload: { name: "About the garden" } });
  });

  it("puts two letters on one shelf, each with its own salt", async () => {
    const h = harness();
    // The first letter makes the passkey, the second one uses it again.
    await sealWithPasskey(h.deps, { draft: draft(), confirmed: await confirmPasskey(h) });
    await sealWithPasskey(h.deps, { draft: draft({ name: "Two" }), confirmed: await useExisting(h) });
    expect(h.fake.calls.map((call) => call.method)).toEqual(["create", "get", "get"]);

    const [one, two] = h.bodies;
    expect(one.shelf?.token).toBeTruthy();
    expect(two.shelf?.token).toBe(one.shelf?.token);
    const headers = h.bodies.map((body) => body.envelope as { credentialId: string; prfSalt: string });
    expect(headers[1].credentialId).toBe(headers[0].credentialId);
    expect(headers[1].prfSalt).not.toBe(headers[0].prfSalt);
  });

  it("seals without a shelf entry when there is no second output", async () => {
    const h = harness({ fake: { secondPrf: "none" } });
    const confirmed = await useExisting(h);
    expect(confirmed.shelfPrf).toBeNull();
    const outcome = await sealWithPasskey(h.deps, { draft: draft(), confirmed });
    expect(outcome).toMatchObject({ ok: true, event: { type: "SEALED", onShelf: false } });
    expect(h.bodies[0]).not.toHaveProperty("shelf");
    expect(h.fake.calls).toHaveLength(1);
  });

  it.each<[string, FakeConfig, object]>([
    ["a closed prompt or no passkey", { failure: "cancel_get" }, { type: "CANCELLED" }],
    ["an unsupported browser", { available: false }, { type: "CANNOT_LOCK", passkeyCreated: false }],
    ["no PRF output", { getPrf: "none" }, { type: "CANNOT_LOCK", passkeyCreated: false }],
    ["a short PRF output", { getPrf: "short" }, { type: "CANNOT_LOCK", passkeyCreated: false }],
    ["a failed prompt", { failure: "error_get" }, { type: "CANNOT_LOCK", passkeyCreated: false }],
  ])("maps %s", async (_label, fake, event) => {
    const { deps } = harness({ fake });
    expect(await pressExisting(deps)).toEqual({ ok: false, event });
  });
});

describe("a letter without a shelf entry", () => {
  it.each<[string, Options]>([
    ["the passkey gave no second output", { fake: { secondPrf: "none" } }],
    [
      "the shelf keys cannot be made",
      { crypto: { openShelf: async () => ({ ok: false, reason: "failed" }) } },
    ],
    [
      "encrypting the name throws",
      { crypto: { encryptShelfName: () => Promise.reject(new Error("no")) } },
    ],
  ])("is still sealed, with no third prompt, when %s", async (_label, options) => {
    const h = harness(options);
    const { outcome } = await sealOne(h);
    expect(outcome).toMatchObject({ ok: true, event: { type: "SEALED", onShelf: false } });
    expect(Object.keys(h.bodies[0]).sort()).toEqual(["envelope", "envelopeHash", "letterId"]);
    expect(h.fake.calls.map((call) => call.method)).toEqual(["create", "get"]);
  });

  it("gets none when create and get gave different shelf outputs", async () => {
    const h = harness();
    const created = await pressCreate(h.deps, "Test passkey");
    if (!created.ok || created.created.createdShelfPrf === null) throw new Error("no shelf output");
    created.created.createdShelfPrf[0] ^= 0xff;
    const confirmed = await pressConfirm(h.deps, created.created);
    expect(confirmed).toMatchObject({ ok: true, confirmed: { shelfPrf: null } });
  });

  it("is what a backup-key-only seal always makes", async () => {
    const h = harness();
    const backupKey = crypto.generateBackupKey();
    const outcome = await sealWithBackupKey(h.deps, { draft: draft(), backupKey });
    expect(outcome).toMatchObject({ ok: true, event: { factors: "backup", onShelf: false } });
    expect(h.bodies[0]).not.toHaveProperty("shelf");
    expect(h.bodies[0].envelope).toMatchObject({ formatVersion: 3, wax: "red" });
    expect(await openBody(h.bodies[0], backupKey)).toMatchObject({ name: "About the garden" });
    expect(h.fake.calls).toEqual([]);
    expect(h.secrets.serverSecret.every((byte) => byte === 0)).toBe(true);
  });
});

describe("the secrets are wiped on every way out", () => {
  const boom = () => Promise.reject(new Error("boom"));
  const PRF = ["prfOutput", "shelfPrf"];
  const SEAL = [...PRF, "serverSecret"];
  const ALL = [...SEAL, "token"];

  /** Seals, and keeps the server secret even when sealing itself fails. */
  const failingSeal = (error: () => Error): Options => {
    const options: Options = { crypto: {} };
    options.crypto!.sealLetter = async (input) => {
      kept.serverSecret = input.serverSecret;
      throw error();
    };
    return options;
  };
  const kept: Record<string, Uint8Array> = {};
  const lost = async (): Promise<SealPostResult> => ({ ok: false, kind: "network" });
  const stored = ({ envelopeHash }: SealBody): StatusResult => ({
    ok: true,
    opensAt: "2027-12-24T11:00:00.000Z",
    envelopeHash,
  });

  it.each<[string, Options, Partial<SealDraft>, string, string[]]>([
    ["a stored letter", {}, {}, "SEALED", ALL],
    ["a date that is too early", {}, { opensOn: "2026-12-30" }, "too_early", PRF],
    ["a failed prepare", { prepare: async () => ({ ok: false, kind: "busy" }) }, {}, "busy", PRF],
    ["a prepare that throws", { prepare: boom }, {}, "throws", PRF],
    ["a missing figure", {}, { metricIds: ["us-diesel"] }, "missing_then", PRF],
    ["a failed wrap check", failingSeal(() => crypto.SealError.wrapFailed()), {}, "CANNOT_LOCK", SEAL],
    ["a failed seal", failingSeal(() => new Error("boom")), {}, "server", SEAL],
    ["a failed name", { crypto: { encryptShelfName: boom } }, {}, "SEALED", ALL],
    ["a failed post", { seal: async () => ({ ok: false, kind: "server" }) }, {}, "server", ALL],
    ["a lost answer for a stored letter", { seal: lost, status: stored }, {}, "SEALED", ALL],
    ["a lost answer and no letter", { seal: lost }, {}, "network", ALL],
    ["a post that throws", { seal: boom }, {}, "throws", ALL],
  ])("%s", async (_label, options, patch, expected, names) => {
    // The same exits on both paths. Only a new passkey is reported as made.
    for (const [getOutputs, passkeyCreated] of [
      [confirmPasskey, true],
      [useExisting, false],
    ] as const) {
      await checkWiped(getOutputs, passkeyCreated, options, patch, expected, names);
    }
  });

  async function checkWiped(
    getOutputs: typeof useExisting,
    passkeyCreated: boolean,
    options: Options,
    patch: Partial<SealDraft>,
    expected: string,
    names: string[],
  ) {
    delete kept.serverSecret;
    const h = harness(options);
    const confirmed = await getOutputs(h);
    expect(h.secrets.prfOutput.some((byte) => byte !== 0)).toBe(true);
    expect(h.secrets.shelfPrf.some((byte) => byte !== 0)).toBe(true);

    const result = await sealWithPasskey(h.deps, { draft: draft(patch), confirmed }).then(
      ({ event }) => {
        if (event.type === "FAILED" || event.type === "CANNOT_LOCK") {
          expect(event.passkeyCreated).toBe(passkeyCreated);
        }
        return event.type === "FAILED" ? event.kind : event.type;
      },
      () => "throws",
    );
    expect(result).toBe(expected);

    const secrets = { ...h.secrets, ...kept };
    expect(Object.keys(secrets).sort()).toEqual([...names].sort());
    for (const [name, bytes] of Object.entries(secrets)) {
      expect(bytes.every((byte) => byte === 0), `${name} is zero`).toBe(true);
    }
  }

  it("wipes the server secret when a figure is missing", async () => {
    const decoded: Uint8Array[] = [];
    const fill = vi.spyOn(Uint8Array.prototype, "fill").mockImplementation(function (
      this: Uint8Array,
      value: number,
    ) {
      if (this.length === SECRET.length && this.every((byte, i) => byte === SECRET[i])) decoded.push(this);
      for (let i = 0; i < this.length; i += 1) this[i] = value;
      return this;
    });
    try {
      const outcome = await sealWithBackupKey(harness().deps, {
        draft: draft({ metricIds: ["us-diesel"] }),
        backupKey: crypto.generateBackupKey(),
      });
      expect(outcome).toMatchObject({ ok: false, event: { kind: "missing_then" } });
    } finally {
      fill.mockRestore();
    }
    expect(decoded).toHaveLength(1);
    expect(decoded[0].every((byte) => byte === 0)).toBe(true);
  });
});
