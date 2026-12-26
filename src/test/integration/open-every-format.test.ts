// Stored letters of every format still open (issue #143, spec 22 R13.2).
//
// New letters are sealed in format 3 only, but letters sealed in formats 1 and
// 2 are still stored and must keep opening, with the passkey and with the
// backup key. This suite seals one letter per format with BOTH factors (a
// passkey from the fake authenticator and a backup key), stores it, reads it
// back through GET /api/letters/[id] and GET /api/letters/[id]/secret, and
// opens it with `openLetter` once per factor. It checks the hash verifies and
// the payload deep-equals what was sealed, and that a wrong backup key is
// refused for each format.
//
// Every format and factor pair exists: the format 1, 2 and 3 headers all allow
// a passkey wrap beside the backup wrap, so no pair is skipped.
//
// Formats 1 and 2 are sealed with the test-only `sealLegacyLetter` and stored
// with the test-only `insertLegacyLetter`. Format 3 is sealed with
// `sealLetter` and stored two ways:
//   - through `storeRealLetter`, which takes a fresh draft and sets
//     `sealed_at` from the database clock, so its `opens_at` is at least three
//     months away. The routes then report it still sealed and refuse the
//     secret; the stored row is opened with the draft's secret.
//   - through a direct test-only insert with `opens_at` in the past, so the
//     secret route releases the secret and the whole route path is covered.
//
// Sealed rows are immutable, so every test uses fresh random IDs and asserts
// only on rows it created.

import { randomBytes } from "node:crypto";

import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import postgres from "postgres";
import type { Sql } from "postgres";

import { generateBackupKey, openLetter, sealLetter } from "@/lib/crypto";
import type { BackupKeyBytes, PasskeyFactor, SealResult } from "@/lib/crypto";
import { assertPasskey, confirmPasskey, createPasskey } from "@/lib/crypto/passkey";
import { createFakeAuthenticator } from "@/lib/crypto/testing/fake-authenticator";
import { sealLegacyLetter } from "@/lib/crypto/testing/seal-legacy";
import { getSql } from "@/lib/db/client";
import { storeRealLetter } from "@/lib/letter-store/real";
import { resetLimiterForTests } from "@/lib/letter-store/rate-limit";
import {
  addCalendarMonthsUtc,
  canonicalize,
  decodeBase64url,
  encodeBase64url,
  envelopeHash,
} from "@/lib/seal-format";

import { GET as getLetter } from "@/app/api/letters/[id]/route";
import { GET as getSecret } from "@/app/api/letters/[id]/secret/route";
import { POST as preparePost } from "@/app/api/letters/prepare/route";

import { insertLegacyLetter } from "./legacy-letters";
import { describeDb } from "./setup";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const RP_ID = "localhost";
const DAY_MS = 86_400_000;
// Past dates, three months and a day apart, so the letters lock CHECK holds
// and the secret route releases the secret.
const SEALED_AT = "2023-10-31T12:00:00.000Z";
const OPENS_AT = "2024-02-01T00:00:00.000Z";

type Format = 1 | 2 | 3;
const FORMATS: readonly Format[] = [1, 2, 3];

/** A clearly fake payload body for each format (data-integrity.md). */
function bodyFor(format: Format): Record<string, unknown> {
  if (format === 1) {
    return {
      format_version: 1,
      letter_text: "Format 1 fixture letter.",
      metrics: [],
      figures: [],
      recall_questions: [],
    };
  }
  // Format 3 is sealed from a format 2 body; sealLetter adds the name.
  return {
    format_version: 2,
    letter_text: `Format ${format} fixture letter.`,
    metrics: [],
    figures: [],
    recall_questions: [
      {
        id: "q0",
        answer_type: "text",
        text: "What worries me most right now?",
        sealed_answer: "A fixture answer.",
      },
    ],
  };
}

/** What `openLetter` must return as the payload for `format`. */
function expectedPayload(format: Format): Record<string, unknown> {
  const body = bodyFor(format);
  return format === 3 ? { ...body, format_version: 3, name: "A fixture letter" } : body;
}

interface Enrolment {
  fake: ReturnType<typeof createFakeAuthenticator>;
  credentialId: Uint8Array;
  prfSalt: Uint8Array;
  prfOutput: Uint8Array;
}

/** Enrol a fake passkey and return what sealing needs. */
async function enrol(): Promise<Enrolment> {
  const fake = createFakeAuthenticator();
  const created = await createPasskey(fake, { rpId: RP_ID, userName: "Fixture" });
  if (!created.ok) throw new Error("test setup: create failed");
  const confirmed = await confirmPasskey(fake, {
    rpId: RP_ID,
    credentialId: created.credentialId,
    prfSalt: created.prfSalt,
    createdPrf: created.createdPrf,
  });
  if (!confirmed.ok) throw new Error("test setup: confirm failed");
  return {
    fake,
    credentialId: created.credentialId,
    prfSalt: created.prfSalt,
    prfOutput: confirmed.prfOutput,
  };
}

/** The PRF output the opening page would get from the passkey. */
async function prfAtOpen(e: Enrolment): Promise<Uint8Array> {
  const asserted = await assertPasskey(e.fake, {
    rpId: RP_ID,
    credentialId: e.credentialId,
    prfSalt: e.prfSalt,
    pageHostname: RP_ID,
  });
  if (!asserted.ok) throw new Error("test setup: assert failed");
  return asserted.prfOutput;
}

interface Sealed {
  letterId: string;
  serverSecret: Uint8Array;
  backupKey: BackupKeyBytes;
  enrolment: Enrolment;
  result: SealResult;
}

/** Seal a letter of `format` with both a passkey and a backup key. */
async function sealBoth(
  format: Format,
  dates: { sealedAt: string; opensAt: string } = { sealedAt: SEALED_AT, opensAt: OPENS_AT },
  ids: { letterId?: string; serverSecret?: Uint8Array } = {},
): Promise<Sealed> {
  const letterIdBytes =
    ids.letterId !== undefined
      ? decodeBase64url(ids.letterId)
      : new Uint8Array(randomBytes(16));
  const serverSecret = ids.serverSecret ?? new Uint8Array(randomBytes(32));
  const backupKey = generateBackupKey();
  const enrolment = await enrol();
  const passkey: PasskeyFactor = {
    prfOutput: enrolment.prfOutput.slice(),
    credentialId: enrolment.credentialId,
    prfSalt: enrolment.prfSalt,
    rpId: RP_ID,
  };
  const input = {
    payload: bodyFor(format),
    letterId: letterIdBytes,
    serverSecret,
    backupKey,
    passkey,
    ...dates,
  };
  const result =
    format === 3
      ? await sealLetter({ ...input, format3: { wax: "green", name: "A fixture letter" } })
      : await sealLegacyLetter(input);
  expect(result.envelope.formatVersion).toBe(format);
  expect(result.envelope.wrappedDeks.map((w) => w.factor)).toEqual(["backup", "passkey"]);
  return {
    letterId: encodeBase64url(letterIdBytes),
    serverSecret,
    backupKey,
    enrolment,
    result,
  };
}

function ctx(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

/** Read the letter and its secret back through the route handlers. */
async function fetchOpenable(
  letterId: string,
): Promise<{ envelope: unknown; envelopeHash: string; serverSecret: Uint8Array }> {
  const letterRes = await getLetter(new Request(`http://x/api/letters/${letterId}`), ctx(letterId));
  expect(letterRes.status).toBe(200);
  const letter = (await letterRes.json()) as {
    status: string;
    envelope: unknown;
    envelopeHash: string;
  };
  expect(letter.status).toBe("openable");

  const secretRes = await getSecret(
    new Request(`http://x/api/letters/${letterId}/secret`),
    ctx(letterId),
  );
  expect(secretRes.status).toBe(200);
  const { serverSecret } = (await secretRes.json()) as { serverSecret: string };
  return {
    envelope: letter.envelope,
    envelopeHash: letter.envelopeHash,
    serverSecret: decodeBase64url(serverSecret),
  };
}

/** Open with the passkey, then the backup key, then a wrong backup key. */
async function expectOpensBothWays(
  sealed: Sealed,
  stored: { envelope: unknown; envelopeHash: string; serverSecret: Uint8Array },
  format: Format,
): Promise<void> {
  expect(stored.envelopeHash).toBe(sealed.result.envelopeHash);
  expect(await envelopeHash(stored.envelope as never)).toBe(stored.envelopeHash);

  const byPasskey = await openLetter({
    envelope: stored.envelope,
    envelopeHash: stored.envelopeHash,
    serverSecret: stored.serverSecret,
    passkey: { prfOutput: await prfAtOpen(sealed.enrolment) },
  });
  expect(byPasskey.ok).toBe(true);
  if (byPasskey.ok) expect(byPasskey.payload).toEqual(expectedPayload(format));

  const byBackup = await openLetter({
    envelope: stored.envelope,
    envelopeHash: stored.envelopeHash,
    serverSecret: stored.serverSecret,
    backupKey: sealed.backupKey,
  });
  expect(byBackup.ok).toBe(true);
  if (byBackup.ok) expect(byBackup.payload).toEqual(expectedPayload(format));

  const wrong = await openLetter({
    envelope: stored.envelope,
    envelopeHash: stored.envelopeHash,
    serverSecret: stored.serverSecret,
    backupKey: generateBackupKey(),
  });
  expect(wrong).toEqual({ ok: false, error: { kind: "wrong_key" } });
}

describeDb("open stored letters of every format (integration)", () => {
  let sql: Sql;

  beforeAll(() => {
    sql = postgres(process.env.DATABASE_URL as string, { max: 1 });
  });

  beforeEach(() => {
    // CI leaves RP_ID unset, and the prepare route answers 503 without it.
    vi.stubEnv("RP_ID", RP_ID);
    resetLimiterForTests();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await sql.end({ timeout: 5 });
    await getSql().end({ timeout: 5 });
  });

  /**
   * Test-only: store a format 3 letter with past dates. `insertLegacyLetter`
   * takes formats 1 and 2 only, and `storeRealLetter` sets `sealed_at` from
   * the clock, so this is the only way to get an openable format 3 row.
   */
  async function insertPastFormat3(sealed: Sealed): Promise<void> {
    const envelope = sealed.result.envelope;
    if (envelope.formatVersion !== 3) throw new Error("format 3 only");
    await sql`
      INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret, wax)
      VALUES (
        ${envelope.letterId},
        ${canonicalize(envelope)},
        ${await envelopeHash(envelope)},
        ${envelope.sealedAt},
        ${envelope.opensAt},
        ${Buffer.from(sealed.serverSecret)},
        ${envelope.wax}
      )
    `;
  }

  for (const format of FORMATS) {
    it(`opens a stored format ${format} letter with the passkey and with the backup key`, async () => {
      const sealed = await sealBoth(format);
      if (format === 3) {
        await insertPastFormat3(sealed);
      } else {
        const hash = await insertLegacyLetter(sql, {
          envelope: sealed.result.envelope,
          serverSecret: sealed.serverSecret,
        });
        expect(hash).toBe(sealed.result.envelopeHash);
      }
      await expectOpensBothWays(sealed, await fetchOpenable(sealed.letterId), format);
    });
  }

  it("opens a format 3 letter stored by storeRealLetter, which the routes keep sealed", async () => {
    const res = await preparePost(new Request("http://x/api/letters/prepare", { method: "POST" }));
    expect(res.status).toBe(201);
    const draft = (await res.json()) as {
      letterId: string;
      serverSecret: string;
      serverNow: string;
    };
    const clock = new Date(draft.serverNow).getTime();
    const sealed = await sealBoth(
      3,
      {
        sealedAt: new Date(clock).toISOString(),
        opensAt: new Date(addCalendarMonthsUtc(clock, 3) + DAY_MS).toISOString(),
      },
      { letterId: draft.letterId, serverSecret: decodeBase64url(draft.serverSecret) },
    );
    await storeRealLetter({
      envelope: sealed.result.envelope,
      envelopeHash: sealed.result.envelopeHash,
    });

    // Before opens_at the routes give only the seal and refuse the secret.
    const letterRes = await getLetter(
      new Request(`http://x/api/letters/${sealed.letterId}`),
      ctx(sealed.letterId),
    );
    const letter = (await letterRes.json()) as Record<string, unknown>;
    expect(letter.status).toBe("sealed");
    expect(letter.envelopeHash).toBe(sealed.result.envelopeHash);
    expect(letter).not.toHaveProperty("envelope");
    const secretRes = await getSecret(
      new Request(`http://x/api/letters/${sealed.letterId}/secret`),
      ctx(sealed.letterId),
    );
    expect(secretRes.status).toBe(403);

    // The stored row still opens both ways with the draft's secret.
    const rows = await sql<{ envelope: string; envelope_hash: string; server_secret: Buffer }[]>`
      SELECT envelope, envelope_hash, server_secret FROM letters WHERE id = ${sealed.letterId}
    `;
    expect(rows).toHaveLength(1);
    await expectOpensBothWays(
      sealed,
      {
        envelope: JSON.parse(rows[0].envelope),
        envelopeHash: rows[0].envelope_hash,
        serverSecret: new Uint8Array(rows[0].server_secret),
      },
      3,
    );
  });
});
