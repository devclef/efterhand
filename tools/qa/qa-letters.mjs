#!/usr/bin/env node
// QA letters (issue #39): seal three plainly fake test letters straight into
// the real `letters` table of a throwaway database, so the QA walks can open
// real letters on /l/<id> without the demo tables, the persona letters or the
// published demo key.
//
// Usage (from the worktree root):
//   DATABASE_URL=postgres://user:pass@host:5432/efterhand_qa node tools/qa/qa-letters.mjs
//
// Guard: before it connects or writes anything, the helper reads the database
// name from DATABASE_URL and refuses to run unless that name contains "test" or
// "qa" (any case). The error names the rule and never prints the URL.
//
// Each run makes one fresh backup key and seals three letters with it:
//   (a) "questions": author questions only, each with its sealed answer, no
//       figures. sealed_at and opens_at are in the past, so it opens now.
//   (b) "figures": one author question, one catalogue series
//       (us-gasoline-regular) with a clearly fake value and full provenance,
//       and the number question for it. sealed_at and opens_at in the past.
//   (c) "still-sealed": one author question, opens_at in the future.
// It prints, as JSON, each letter's id, link and the backup key, so a walk can
// unlock the letters. The key is fake test material for a throwaway database.
//
// The rows match what /seal stores (src/lib/letter-store/real.ts): the
// envelope is format version 2 (src/lib/seal-format), stored as canonical JSON
// (RFC 8785) with its SHA-256 hash, a 32-byte server_secret, and opens_at at
// least 3 calendar months after sealed_at (the `letters_opens_at_min_lock`
// CHECK). The crypto follows src/lib/crypto/seal.ts and kdf.ts exactly, using
// Node's WebCrypto (globalThis.crypto.subtle). This file is a QA tool: no app
// route, server module or script imports it, and it imports nothing from
// src/lib/crypto. The tests in src/lib/qa-letters.test.ts open its envelopes
// with src/lib/crypto/open.ts to prove the formats match.

import process from "node:process";
import { fileURLToPath } from "node:url";

// --- Constants ---------------------------------------------------------------

/** Marker at the start of every QA letter text, question and answer. */
export const QA_TEXT_MARKER = "[QA test]";

/** The rule the database-name guard enforces, as printed in its error. */
export const QA_DATABASE_RULE =
  'the database name in DATABASE_URL must contain "test" or "qa"';

/** Frozen HKDF info string for KEK_backup (crypto.md "Frozen identifiers"). */
const INFO_KEK_BACKUP = "revenant-kek-backup-v1";

/** A clearly fake figure value: no gallon of gasoline costs this. */
export const QA_FAKE_FIGURE_VALUE = "1234.5678";

/** A reserved `.invalid` URL, so the fake figure can never pass for a real one. */
export const QA_FAKE_SOURCE_URL = "https://example.invalid/efterhand-qa-test-figure";

/**
 * The catalogue series the figures letter uses, copied field for field from
 * src/lib/figures/catalogue.ts (a test keeps the copy equal). Only the six
 * MetricDefinitionV1 keys, as build-payload.ts seals them.
 */
export const QA_METRIC = Object.freeze({
  id: "us-gasoline-regular",
  display_name: "Regular gasoline (all formulations), retail price",
  unit: "USD per gallon",
  region: "U.S.",
  source:
    "U.S. Energy Information Administration (EIA), Weekly Retail Gasoline and Diesel Prices",
  series_id: "EMM_EPMR_PTE_NUS_DPG",
});

/** The recall subject for QA_METRIC, as in src/components/live/recall-subjects.ts. */
const QA_METRIC_SUBJECT = "a gallon of regular gasoline";

const DAY_MS = 24 * 60 * 60 * 1000;
const utf8 = new TextEncoder();

// --- Database-name guard -----------------------------------------------------

/** Thrown when DATABASE_URL is missing, unreadable or names a database without test/qa. */
export class QaDatabaseError extends Error {
  constructor(message) {
    super(message);
    this.name = "QaDatabaseError";
  }
}

/**
 * Read the database name from a Postgres URL and check it contains "test" or
 * "qa" (any case). Returns the name. Throws QaDatabaseError otherwise. Pure: it
 * opens no connection. The URL itself never appears in an error, since it may
 * hold a password.
 *
 * @param {string | undefined} databaseUrl
 * @returns {string}
 */
export function assertQaDatabaseUrl(databaseUrl) {
  if (typeof databaseUrl !== "string" || databaseUrl.trim() === "") {
    throw new QaDatabaseError(
      `qa-letters refused to run: DATABASE_URL is not set, and ${QA_DATABASE_RULE}.`,
    );
  }
  let name;
  try {
    name = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\/+/, ""));
  } catch {
    throw new QaDatabaseError(
      `qa-letters refused to run: DATABASE_URL is not a readable URL, and ${QA_DATABASE_RULE}.`,
    );
  }
  if (name === "") {
    throw new QaDatabaseError(
      `qa-letters refused to run: DATABASE_URL names no database, and ${QA_DATABASE_RULE}.`,
    );
  }
  if (!/test|qa/i.test(name)) {
    throw new QaDatabaseError(
      `qa-letters refused to run on database "${name}": ${QA_DATABASE_RULE}. ` +
        "It writes test letters and must only touch a throwaway database.",
    );
  }
  return name;
}

// --- Encoding helpers (copies of src/lib/seal-format) ------------------------

const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Unpadded base64url, as src/lib/seal-format/base64url.ts encodes. */
export function encodeBase64url(bytes) {
  let out = "";
  let i = 0;
  for (; i + 3 <= bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64URL[(n >>> 18) & 63] + B64URL[(n >>> 12) & 63] + B64URL[(n >>> 6) & 63] + B64URL[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64URL[(n >>> 18) & 63] + B64URL[(n >>> 12) & 63];
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64URL[(n >>> 18) & 63] + B64URL[(n >>> 12) & 63] + B64URL[(n >>> 6) & 63];
  }
  return out;
}

/** Canonical JSON (RFC 8785), as src/lib/seal-format/canonical-json.ts writes it. */
export function canonicalize(value) {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("value is not representable in JSON");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(",")}}`;
  }
  throw new TypeError("value is not representable in JSON");
}

/** SHA-256 of UTF-8(canonical JSON), 64 lowercase hex chars (seal-format/hash.ts). */
export async function envelopeHash(envelope) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", utf8.encode(canonicalize(envelope)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// --- Backup key card form (copy of src/lib/crypto/backup-key.ts) -------------

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Multiply in GF(2^5) with x^5 + x^2 + 1. */
function gfMul(a, b) {
  let result = 0;
  let x = a;
  let y = b;
  for (let bit = 0; bit < 5; bit++) {
    if (y & 1) result ^= x;
    y >>= 1;
    const overflow = x & 0x10;
    x = (x << 1) & 0x1f;
    if (overflow) x ^= 0b00101;
  }
  return result;
}

/**
 * Format 16 key bytes as the card string: 26 Crockford Base32 digits plus one
 * GF(32) check digit, in groups of four ("XXXX-...-XXC").
 */
export function formatBackupKey(bytes) {
  if (bytes.length !== 16) throw new Error("backup key must be 16 bytes");
  let acc = 0n;
  for (const b of bytes) acc = (acc << 8n) | BigInt(b);
  const digits = new Array(26).fill(0);
  for (let i = 25; i >= 0; i--) {
    digits[i] = Number(acc & 0x1fn);
    acc >>= 5n;
  }
  let alpha = 1;
  let check = 0;
  for (let i = 0; i < 26; i++) {
    alpha = gfMul(alpha, 2);
    check ^= gfMul(digits[i], alpha);
  }
  const chars = digits.map((d) => CROCKFORD[d]).join("") + CROCKFORD[check];
  return chars.match(/.{1,4}/g).join("-");
}

// --- Sealing (follows src/lib/crypto/seal.ts and kdf.ts) ---------------------

function randomBytes(n) {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function concatBytes(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/** KEK_backup = HKDF-SHA256(backupKey ‖ serverSecret, salt letterId, info revenant-kek-backup-v1). */
async function deriveBackupKek(backupKey, serverSecret, letterId) {
  const subtle = globalThis.crypto.subtle;
  const base = await subtle.importKey("raw", concatBytes(backupKey, serverSecret), "HKDF", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: letterId, info: utf8.encode(INFO_KEK_BACKUP) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Seal one payload with a backup key only (no passkey wrap, as a
 * backup-key-only seal on /seal). Returns the envelope, its hash and the row
 * values the `letters` table holds.
 *
 * @param {{ payload: object, backupKey: Uint8Array, sealedAt: string, opensAt: string }} input
 */
export async function sealQaLetter({ payload, backupKey, sealedAt, opensAt }) {
  const subtle = globalThis.crypto.subtle;
  const letterIdBytes = randomBytes(16);
  const serverSecret = randomBytes(32);
  const dek = randomBytes(32);
  try {
    const kek = await deriveBackupKek(backupKey, serverSecret, letterIdBytes);
    const wrapNonce = randomBytes(12);
    const wrapped = await subtle.encrypt(
      { name: "AES-GCM", iv: wrapNonce, additionalData: concatBytes(letterIdBytes, utf8.encode("backup")) },
      kek,
      dek,
    );
    const payloadNonce = randomBytes(12);
    const header = {
      letterId: encodeBase64url(letterIdBytes),
      formatVersion: 2,
      sealedAt,
      opensAt,
      payloadNonce: encodeBase64url(payloadNonce),
      wrappedDeks: [
        { factor: "backup", nonce: encodeBase64url(wrapNonce), wrappedKey: encodeBase64url(new Uint8Array(wrapped)) },
      ],
    };
    const dekKey = await subtle.importKey("raw", dek, { name: "AES-GCM" }, false, ["encrypt"]);
    const ciphertext = await subtle.encrypt(
      { name: "AES-GCM", iv: payloadNonce, additionalData: utf8.encode(canonicalize(header)) },
      dekKey,
      utf8.encode(canonicalize(payload)),
    );
    const envelope = { ...header, payloadCiphertext: encodeBase64url(new Uint8Array(ciphertext)) };
    return {
      letterId: header.letterId,
      envelope,
      envelopeHash: await envelopeHash(envelope),
      serverSecret,
      sealedAt,
      opensAt,
    };
  } finally {
    dek.fill(0);
  }
}

// --- Fixtures ----------------------------------------------------------------

/** Midnight UTC of the day `ms` falls on, `days` days later (negative for earlier). */
function utcMidnight(ms, days = 0) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days);
}

/** The same UTC instant `months` calendar months later (negative for earlier). */
function addUtcMonths(ms, months) {
  const d = new Date(ms);
  return Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth() + months,
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds(),
    d.getUTCMilliseconds(),
  );
}

const iso = (ms) => new Date(ms).toISOString();

function textQuestion(id, text, answer) {
  return {
    id,
    answer_type: "text",
    text: `${QA_TEXT_MARKER} ${text}`,
    sealed_answer: `${QA_TEXT_MARKER} ${answer}`,
  };
}

/**
 * The three QA letters' payloads and dates, relative to `now`. Past letters
 * were sealed at 10:00 UTC four calendar months before an opening at midnight
 * UTC seven days ago. The still-sealed letter is sealed at `now` and opens at
 * midnight UTC four calendar months and one day later. Every gap is at least
 * 3 calendar months, so each row passes `letters_opens_at_min_lock`.
 *
 * @param {number} now milliseconds since the epoch
 */
export function qaFixtures(now) {
  const pastOpens = utcMidnight(now, -7);
  const pastSealed = addUtcMonths(pastOpens, -4) + 10 * 60 * 60 * 1000;
  const futureSealed = Math.floor(now);
  const futureOpens = utcMidnight(addUtcMonths(futureSealed, 4), 1);
  const pastSealedDay = utcMidnight(pastSealed);

  return [
    {
      fixture: "questions",
      sealedAt: iso(pastSealed),
      opensAt: iso(pastOpens),
      payload: {
        format_version: 2,
        letter_text: `${QA_TEXT_MARKER} This is a fake letter written by the QA helper. It holds two questions and no figures.`,
        metrics: [],
        figures: [],
        recall_questions: [
          textQuestion("a1", "What is the QA helper checking right now?", "That a letter with questions only opens."),
          textQuestion("a2", "What should the reader write first?", "What they remember, before anything sealed shows."),
        ],
      },
    },
    {
      fixture: "figures",
      sealedAt: iso(pastSealed),
      opensAt: iso(pastOpens),
      payload: {
        format_version: 2,
        letter_text: `${QA_TEXT_MARKER} This is a fake letter written by the QA helper. Its figure is a fake test value, not a published price.`,
        metrics: [{ ...QA_METRIC }],
        figures: [
          {
            kind: "official",
            metric_id: QA_METRIC.id,
            value: QA_FAKE_FIGURE_VALUE,
            unit: QA_METRIC.unit,
            region: QA_METRIC.region,
            period: iso(pastSealedDay - DAY_MS).slice(0, 10),
            source: QA_METRIC.source,
            series_id: QA_METRIC.series_id,
            retrieved_at: iso(pastSealed),
            source_url: QA_FAKE_SOURCE_URL,
          },
        ],
        recall_questions: [
          textQuestion("a1", "What is the QA helper checking right now?", "That a letter with a figure opens."),
          {
            id: "q1",
            answer_type: "number",
            metric_id: QA_METRIC.id,
            text: `What do you think ${QA_METRIC_SUBJECT} cost then?`,
          },
        ],
      },
    },
    {
      fixture: "still-sealed",
      sealedAt: iso(futureSealed),
      opensAt: iso(futureOpens),
      payload: {
        format_version: 2,
        letter_text: `${QA_TEXT_MARKER} This is a fake letter written by the QA helper. It stays sealed until its opening date.`,
        metrics: [],
        figures: [],
        recall_questions: [
          textQuestion("a1", "What is the QA helper checking right now?", "That a still-sealed letter shows only its countdown."),
        ],
      },
    },
  ];
}

/**
 * Seal the three QA letters with one fresh backup key. Pure crypto, no
 * database. Returns the backup key (bytes and card form) and the sealed rows.
 *
 * @param {{ now?: number }} [options]
 */
export async function buildQaLetters({ now = Date.now() } = {}) {
  const backupKeyBytes = randomBytes(16);
  const letters = [];
  for (const f of qaFixtures(now)) {
    const sealed = await sealQaLetter({
      payload: f.payload,
      backupKey: backupKeyBytes,
      sealedAt: f.sealedAt,
      opensAt: f.opensAt,
    });
    letters.push({ fixture: f.fixture, payload: f.payload, ...sealed });
  }
  return { backupKeyBytes, backupKey: formatBackupKey(backupKeyBytes), letters };
}

// --- Database write ----------------------------------------------------------

/** Open a postgres-js client. Loaded lazily, so the guard runs first. */
async function defaultConnect(databaseUrl) {
  const { default: postgres } = await import("postgres");
  return postgres(databaseUrl, { max: 1, onnotice: () => {} });
}

/**
 * Check the database name, seal the three QA letters, and insert them into
 * `letters` in one transaction. The guard runs before `connect` is called.
 * Returns what a walk needs: each letter's fixture, id, link and dates, and the
 * one backup key that opens all three.
 *
 * @param {{ databaseUrl?: string, now?: number, connect?: (url: string) => Promise<any> }} [options]
 */
export async function writeQaLetters({
  databaseUrl = process.env.DATABASE_URL,
  now = Date.now(),
  connect = defaultConnect,
} = {}) {
  const database = assertQaDatabaseUrl(databaseUrl);
  const built = await buildQaLetters({ now });
  const sql = await connect(databaseUrl);
  try {
    await sql.begin(async (tx) => {
      for (const l of built.letters) {
        await tx`
          INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret)
          VALUES (${l.letterId}, ${canonicalize(l.envelope)}, ${l.envelopeHash},
                  ${l.sealedAt}, ${l.opensAt}, ${Buffer.from(l.serverSecret)})
        `;
      }
    });
  } finally {
    await sql.end();
  }
  return {
    database,
    backupKey: built.backupKey,
    letters: built.letters.map((l) => ({
      fixture: l.fixture,
      id: l.letterId,
      link: `/l/${l.letterId}`,
      sealedAt: l.sealedAt,
      opensAt: l.opensAt,
      backupKey: built.backupKey,
    })),
  };
}

// --- CLI ---------------------------------------------------------------------

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeQaLetters()
    .then((result) => {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    })
    .catch((error) => {
      process.stderr.write(`${error instanceof QaDatabaseError ? error.message : `qa-letters failed: ${error?.message ?? error}`}\n`);
      process.exitCode = 1;
    });
}
