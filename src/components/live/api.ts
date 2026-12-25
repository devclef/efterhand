// Client wrapper over the routes sealing uses (spec 06-lock-and-unlock,
// design.md "Seal_Page" and R15.4): the Prepare_Route, the Seal_Route and the
// letter's public status, which is read only when the seal answer was lost
// (spec 22, design.md "When the answer is lost").
//
// Every request:
// - uses a relative path, so the browser talks only to the app's own origin.
//   Two paths are fixed. The status path ends in the URL-encoded letter ID;
// - sends `cache: "no-store"`, `credentials: "same-origin"` and
//   `referrerPolicy: "no-referrer"`;
// - carries only the fields the route defines.
//
// Response bodies are checked with small Zod schemas. A body that does not
// match is `server`. No function throws: a thrown fetch (offline, DNS, abort)
// is `network`, and so is a connection that drops while the seal answer is being
// read. The status read has one plain "not known" result for everything but a
// sealed letter. No logging and no storage (R19, R15.4).

import { z } from "zod";

export const PREPARE_PATH = "/api/letters/prepare";
export const SEAL_PATH = "/api/letters/seal";

/** The public status of one letter. */
export function statusPath(letterId: string): string {
  return `/api/letters/${encodeURIComponent(letterId)}`;
}

const BASE_INIT = {
  cache: "no-store",
  credentials: "same-origin",
  referrerPolicy: "no-referrer",
} as const satisfies RequestInit;

export type PrepareResult =
  | { ok: true; letterId: string; serverSecret: string; serverNow: string }
  | { ok: false; kind: "busy" | "not_configured" | "server" | "network" };

export type SealPostResult =
  | { ok: true; letterId: string; sealedAt: string; opensAt: string; envelopeHash: string }
  | { ok: false; kind: "busy" | "clock" | "not_found" | "invalid" | "server" | "network" };

/** What the server says about a stored letter, or `ok: false` when that is not known. */
export type StatusResult = { ok: true; opensAt: string; envelopeHash: string } | { ok: false };

/** A letter's entry on Your letters (spec 22), as base64url of 32, 12 and 272 bytes. */
export interface ShelfEntry {
  token: string;
  nameNonce: string;
  nameCiphertext: string;
}

export interface SealBody {
  letterId: string;
  envelope: unknown;
  envelopeHash: string;
  /** Only for a letter whose passkey can give a shelf entry. */
  shelf?: ShelfEntry;
}

export interface SealApi {
  prepare(): Promise<PrepareResult>;
  seal(body: SealBody): Promise<SealPostResult>;
  status(letterId: string): Promise<StatusResult>;
}

const prepareBodySchema = z.object({
  letterId: z.string(),
  serverSecret: z.string(),
  serverNow: z.string(),
});

/** A fingerprint: 64 lowercase hex characters. */
const hashSchema = z.string().regex(/^[0-9a-f]{64}$/);

const sealBodySchema = z.object({
  letterId: z.string(),
  sealedAt: z.string(),
  opensAt: z.string(),
  // The fingerprint the server stored. It equals the hash the browser sent, so
  // the card and the Reveal show the same value.
  envelopeHash: hashSchema,
});

const statusBodySchema = z.object({
  status: z.literal("sealed"),
  opensAt: z.iso.datetime(),
  envelopeHash: hashSchema,
});

/** Parses JSON, or gives `undefined` when the text is not JSON at all. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Reads the whole body, or `null` when the connection drops before its end. */
async function readText(response: Response): Promise<string | null> {
  try {
    return await response.text();
  } catch {
    return null;
  }
}

/** Reads the JSON body, or `undefined` when it cannot be read or is not JSON. */
async function readJson(response: Response): Promise<unknown> {
  const text = await readText(response);
  return text === null ? undefined : parseJson(text);
}

/** POST the Prepare_Route. Never throws. */
export async function prepareLetter(): Promise<PrepareResult> {
  let response: Response;
  try {
    response = await fetch(PREPARE_PATH, { ...BASE_INIT, method: "POST" });
  } catch {
    return { ok: false, kind: "network" };
  }

  if (response.status === 429) return { ok: false, kind: "busy" };
  if (response.status === 503) return { ok: false, kind: "not_configured" };
  if (response.status !== 201) return { ok: false, kind: "server" };

  const parsed = prepareBodySchema.safeParse(await readJson(response));
  if (!parsed.success) return { ok: false, kind: "server" };
  return { ok: true, ...parsed.data };
}

/**
 * POST the Seal_Route with exactly `{ letterId, envelope, envelopeHash }`, plus
 * `shelf` when one is given. Never throws.
 */
export async function postSeal(body: SealBody): Promise<SealPostResult> {
  let response: Response;
  try {
    response = await fetch(SEAL_PATH, {
      ...BASE_INIT,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        letterId: body.letterId,
        envelope: body.envelope,
        envelopeHash: body.envelopeHash,
        ...(body.shelf !== undefined ? { shelf: body.shelf } : {}),
      }),
    });
  } catch {
    return { ok: false, kind: "network" };
  }

  if (response.status === 201) {
    // A dropped connection loses the answer here just as it does before the
    // headers. A complete body that makes no sense is the server's fault.
    const text = await readText(response);
    if (text === null) return { ok: false, kind: "network" };
    const parsed = sealBodySchema.safeParse(parseJson(text));
    if (!parsed.success) return { ok: false, kind: "server" };
    return { ok: true, ...parsed.data };
  }
  if (response.status === 429) return { ok: false, kind: "busy" };
  if (response.status === 422) return { ok: false, kind: "clock" };
  if (response.status === 404) return { ok: false, kind: "not_found" };
  if (response.status === 400) return { ok: false, kind: "invalid" };
  return { ok: false, kind: "server" };
}

/**
 * GET a letter's public status. Sends the letter ID and nothing else. Never
 * throws: anything but a well-formed `sealed` answer is "not known".
 */
export async function readStatus(letterId: string): Promise<StatusResult> {
  let response: Response;
  try {
    response = await fetch(statusPath(letterId), { ...BASE_INIT, method: "GET" });
  } catch {
    return { ok: false };
  }
  if (response.status !== 200) return { ok: false };
  const parsed = statusBodySchema.safeParse(await readJson(response));
  if (!parsed.success) return { ok: false };
  return { ok: true, opensAt: parsed.data.opensAt, envelopeHash: parsed.data.envelopeHash };
}

/**
 * The one seal API. The fetch global is read on every call, not captured at
 * load, so a replacement installed after import (the QA stub) is the one used.
 */
export const sealApi: SealApi = {
  prepare: () => prepareLetter(),
  seal: (body) => postSeal(body),
  status: (letterId) => readStatus(letterId),
};
