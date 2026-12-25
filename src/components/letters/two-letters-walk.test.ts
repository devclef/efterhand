// The walk of spec 22, Requirement 7: two letters sealed with one passkey show
// by name in Your letters after one prompt.
//
// The crypto is real. The passkey is the fake authenticator, and the routes are
// a small server in memory that keeps and looks up only the hash of the token.

import { createHash } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthenticatorPort } from "@/components/live/seal-runner";
import { encodeBase64url, type WaxColour } from "@/lib/seal-format";

import { loadShelf } from "./load-shelf";
import { SHELF_PATH, requestShelf } from "./shelf-api";

// src/components loads the crypto library only through import(), tests included.
const crypto = await import("@/lib/crypto");
const { INFO_SHELF_NAME, deriveShelfNameKey, deriveShelfToken } = await import("@/lib/crypto/shelf");
const { createFakeAuthenticator } = await import("@/lib/crypto/testing/fake-authenticator");

const RP_ID = "localhost";
const NOW = "2026-12-25T10:00:00.000Z";
const SEAL_PATH = "/api/letters/seal";

const random = (length: number) => globalThis.crypto.getRandomValues(new Uint8Array(length));
const sha256 = (text: string) =>
  createHash("sha256").update(Buffer.from(text, "base64url")).digest("hex");

// --- The passkey ----------------------------------------------------------------

/** The fake authenticator, keeping a copy of every PRF output it gives. */
function passkey(prfKey: Uint8Array) {
  const fake = createFakeAuthenticator({ prfKey });
  const outputs: Uint8Array[] = [];
  const keep = async (result: ReturnType<AuthenticatorPort["get"]>) => {
    const given = await result;
    for (const prf of [given.prfResult, given.secondPrfOutput]) if (prf) outputs.push(prf.slice());
    return given;
  };
  const port: AuthenticatorPort = {
    isAvailable: () => fake.isAvailable(),
    create: (options) => keep(fake.create(options)),
    get: (options) => keep(fake.get(options)),
  };
  return { port, outputs, prompts: () => fake.calls.map((call) => call.method) };
}

// --- The server -----------------------------------------------------------------

/** Every request, as the network sees it. */
let sent: Array<{ url: string; init: RequestInit }>;
/** What is stored, by the hash of the token. The token itself is not kept. */
let shelves: Map<string, object[]>;

async function server(url: string, init: RequestInit): Promise<Response> {
  sent.push({ url, init });
  const body = JSON.parse(String(init.body));
  if (url === SHELF_PATH) {
    return Response.json({ now: NOW, letters: shelves.get(sha256(body.token)) ?? [] });
  }
  if (url !== SEAL_PATH) return new Response(null, { status: 404 });
  const { token, nameNonce, nameCiphertext } = body.shelf;
  const { letterId, sealedAt, opensAt, wax } = body.envelope;
  const entry = { letterId, sealedAt, opensAt, wax, envelopeHash: body.envelopeHash, nameNonce, nameCiphertext };
  shelves.set(sha256(token), [entry, ...(shelves.get(sha256(token)) ?? [])]);
  return Response.json({ status: "sealed" });
}

beforeEach(() => {
  sent = [];
  shelves = new Map();
  vi.stubGlobal("fetch", vi.fn(server));
});
afterEach(() => vi.unstubAllGlobals());

// --- Sealing --------------------------------------------------------------------

interface Factor {
  credentialId: Uint8Array;
  prfSalt: Uint8Array;
  prfOutput: Uint8Array;
  shelfPrf: Uint8Array | null;
}

/** The first letter: a new passkey, then the prompt that confirms it. */
async function newPasskey(port: AuthenticatorPort): Promise<Factor> {
  const created = await crypto.createPasskey(port, { rpId: RP_ID, userName: "Test passkey" });
  if (!created.ok) throw new Error(created.reason);
  const confirmed = await crypto.confirmPasskey(port, { rpId: RP_ID, ...created });
  if (!confirmed.ok) throw new Error(confirmed.reason);
  return confirmed;
}

/** Any later letter: the passkey the writer already has, in one prompt. */
async function existingPasskey(port: AuthenticatorPort): Promise<Factor> {
  const found = await crypto.getSealingPasskey(port, { rpId: RP_ID });
  if (!found.ok) throw new Error(found.reason);
  return found;
}

interface Letter {
  name: string;
  wax: WaxColour;
  sealedAt: string;
  opensAt: string;
}

const DAD: Letter = {
  name: "About Dad",
  wax: "red",
  sealedAt: "2025-12-25T09:00:00.000Z",
  opensAt: "2026-12-25T00:00:00.000Z",
};
const FORTY: Letter = {
  name: "Turning 40 – 誕生日",
  wax: "blue",
  sealedAt: "2026-01-08T09:00:00.000Z",
  opensAt: "2028-01-08T00:00:00.000Z",
};

async function seal({ name, wax, sealedAt, opensAt }: Letter, { shelfPrf, ...factor }: Factor) {
  if (shelfPrf === null) throw new Error("no shelf output");
  const { envelope, envelopeHash } = await crypto.sealLetter({
    payload: { format_version: 2, letter_text: "Test letter.", metrics: [], figures: [], recall_questions: [] },
    format3: { wax, name },
    letterId: random(16),
    serverSecret: random(32),
    passkey: { ...factor, rpId: RP_ID },
    sealedAt,
    opensAt,
  });
  const sealedName = await crypto.encryptShelfName(await deriveShelfNameKey(shelfPrf), envelope.letterId, name);
  const shelf = {
    token: encodeBase64url(await deriveShelfToken(shelfPrf)),
    nameNonce: encodeBase64url(sealedName.nonce),
    nameCiphertext: encodeBase64url(sealedName.ciphertext),
  };
  const body = JSON.stringify({ letterId: envelope.letterId, envelope, envelopeHash, shelf });
  await fetch(SEAL_PATH, { method: "POST", body });
  return envelope.letterId;
}

const showLetters = (port: AuthenticatorPort) =>
  loadShelf({ crypto, port, requestShelf, rpId: RP_ID, browserTimeZone: "UTC" });

/** Two letters by one passkey: made for the first, used again for the second. */
async function sealTwo() {
  const mine = passkey(new Uint8Array(32).fill(1));
  const ids = [
    await seal(DAD, await newPasskey(mine.port)),
    await seal(FORTY, await existingPasskey(mine.port)),
  ];
  return { mine, ids };
}

// --- What a request could give away ---------------------------------------------

/** The bytes of the name key. The key itself cannot be exported. */
async function nameKeyBytes(shelfPrf: Uint8Array): Promise<Uint8Array> {
  const base = await globalThis.crypto.subtle.importKey("raw", shelfPrf.slice(), "HKDF", false, ["deriveBits"]);
  const info = new TextEncoder().encode(INFO_SHELF_NAME);
  const params = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info };
  return new Uint8Array(await globalThis.crypto.subtle.deriveBits(params, base, 256));
}

const stringsIn = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : value !== null && typeof value === "object"
      ? Object.entries(value).flatMap(([key, inner]) => [key, ...stringsIn(inner)])
      : [];

/** Whether any request holds `secret`: as text, as a list of bytes, or encoded. */
function isSent(secret: Uint8Array): boolean {
  const bytes = Buffer.from(secret);
  return sent.some(({ url, init }) => {
    const headers = JSON.stringify([...new Headers(init.headers)]);
    const texts = [url, headers, String(init.body), ...stringsIn(JSON.parse(String(init.body)))];
    return texts.some(
      (text) =>
        text.includes([...bytes].join(",")) ||
        [Buffer.from(text), Buffer.from(text, "base64url"), Buffer.from(text, "hex")].some((decoded) =>
          decoded.includes(bytes),
        ),
    );
  });
}

// --- The walk -------------------------------------------------------------------

describe("two letters sealed with one passkey", () => {
  it("both show by name after one prompt", async () => {
    const { mine, ids } = await sealTwo();
    expect(mine.prompts()).toEqual(["create", "get", "get"]);
    expect(shelves.size).toBe(1);

    const result = await showLetters(mine.port);

    expect(mine.prompts()).toEqual(["create", "get", "get", "get"]);
    expect(sent.filter(({ url }) => url === SHELF_PATH)).toHaveLength(1);
    expect(result).toEqual({
      kind: "open",
      now: NOW,
      letters: [
        { letterId: ids[1], envelopeHash: expect.stringMatching(/^[0-9a-f]{64}$/), ...FORTY },
        { letterId: ids[0], envelopeHash: expect.stringMatching(/^[0-9a-f]{64}$/), ...DAD },
      ],
    });
  });

  it("another passkey has no letters", async () => {
    await sealTwo();
    const other = passkey(new Uint8Array(32).fill(2));
    expect(await showLetters(other.port)).toEqual({ kind: "empty" });
    expect(other.prompts()).toEqual(["get"]);
  });

  it("no request holds a name, the name key or a raw PRF output", async () => {
    const { mine } = await sealTwo();
    await showLetters(mine.port);
    expect(sent.map(({ url }) => url)).toEqual([SEAL_PATH, SEAL_PATH, SHELF_PATH]);

    // Each prompt while sealing gives two outputs. Your letters asks for one.
    expect(mine.outputs).toHaveLength(7);
    const shelfPrf = mine.outputs[6];
    // The search can find something: the token is in the requests by design.
    expect(isSent(await deriveShelfToken(shelfPrf))).toBe(true);

    for (const output of mine.outputs) expect(isSent(output)).toBe(false);
    expect(isSent(await nameKeyBytes(shelfPrf))).toBe(false);
    for (const { name } of [DAD, FORTY]) expect(isSent(new TextEncoder().encode(name))).toBe(false);
  });

  it("the server keeps the hash of the token, never the token", async () => {
    const { mine } = await sealTwo();
    await showLetters(mine.port);
    const { token } = JSON.parse(String(sent[2].init.body));
    expect([...shelves.keys()]).toEqual([sha256(token)]);
    expect(JSON.stringify([...shelves])).not.toContain(token);
  });
});
