import { describe, expect, it, vi } from "vitest";

import {
  QA_DATABASE_RULE,
  QA_FAKE_FIGURE_VALUE,
  QA_FAKE_SOURCE_URL,
  QA_METRIC,
  QA_TEXT_MARKER,
  QaDatabaseError,
  assertQaDatabaseUrl,
  buildQaLetters,
  canonicalize as qaCanonicalize,
  writeQaLetters,
} from "../../tools/qa/qa-letters.mjs";
import { parseBackupKey } from "@/lib/crypto/backup-key";
import { openLetter } from "@/lib/crypto/open";
import { CATALOGUE } from "@/lib/figures/catalogue";
import {
  canonicalize,
  envelopeHash,
  meetsRealLock,
  parseEnvelope,
  parsePayload,
} from "@/lib/seal-format";

/**
 * Tests for the QA letter helper (issue #39). It writes three fake test
 * letters into the real `letters` table of a throwaway database. These tests
 * run without a database: the guard is pure, and the write path gets a fake
 * client in place of postgres-js.
 */

const NOW = Date.parse("2026-12-22T16:00:00.000Z");

/** A fake postgres-js client that records every insert. */
function fakeClient() {
  const inserts: unknown[][] = [];
  const tx = (strings: TemplateStringsArray, ...values: unknown[]) => {
    expect(strings.join("?")).toMatch(/INSERT INTO letters/);
    inserts.push(values);
    return Promise.resolve([]);
  };
  const sql = {
    begin: vi.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx)),
    end: vi.fn(async () => {}),
  };
  return { sql, inserts };
}

describe("qa-letters database-name guard", () => {
  it.each([
    "postgres://u:p@localhost:5432/efterhand",
    "postgres://u:p@localhost:5432/production",
    "postgres://u:p@localhost:5432/",
    "postgres://u:p@localhost:5432",
    "",
    undefined,
    "not a url",
  ])("refuses %s and names the rule", (url) => {
    expect(() => assertQaDatabaseUrl(url)).toThrow(QaDatabaseError);
    expect(() => assertQaDatabaseUrl(url)).toThrow(QA_DATABASE_RULE);
  });

  it.each([
    ["postgres://u:p@localhost:5432/efterhand_test", "efterhand_test"],
    ["postgres://u:p@localhost:5432/qa", "qa"],
    ["postgres://u:p@db:5432/Efterhand-QA?sslmode=disable", "Efterhand-QA"],
    ["postgresql://localhost/testdb", "testdb"],
  ])("accepts %s", (url, name) => {
    expect(assertQaDatabaseUrl(url)).toBe(name);
  });

  it("never prints the password in its error", () => {
    expect(() => assertQaDatabaseUrl("postgres://u:s3cret@localhost/prod")).toThrow(
      /^(?!.*s3cret).*$/s,
    );
  });

  it("refuses before any connection is opened", async () => {
    const connect = vi.fn();
    await expect(
      writeQaLetters({ databaseUrl: "postgres://u:p@localhost/efterhand", connect }),
    ).rejects.toThrow(QA_DATABASE_RULE);
    expect(connect).not.toHaveBeenCalled();
  });

  it("refuses an unset DATABASE_URL before any connection", async () => {
    const connect = vi.fn();
    await expect(writeQaLetters({ databaseUrl: "", connect })).rejects.toThrow(QaDatabaseError);
    expect(connect).not.toHaveBeenCalled();
  });
});

describe("qa-letters fixtures", () => {
  it("seals three letters with the right shape", async () => {
    const { letters } = await buildQaLetters({ now: NOW });
    expect(letters.map((l) => l.fixture)).toEqual(["questions", "figures", "still-sealed"]);
    const [questions, figures, stillSealed] = letters;

    for (const l of [questions, figures]) {
      expect(Date.parse(l.sealedAt)).toBeLessThan(NOW);
      expect(Date.parse(l.opensAt)).toBeLessThan(NOW);
    }
    expect(Date.parse(stillSealed.opensAt)).toBeGreaterThan(NOW);

    expect(questions.payload.figures).toHaveLength(0);
    expect(questions.payload.metrics).toHaveLength(0);
    expect(questions.payload.recall_questions.length).toBeGreaterThan(0);
    for (const q of questions.payload.recall_questions) {
      expect(q.answer_type).toBe("text");
      expect("sealed_answer" in q && q.sealed_answer.startsWith(QA_TEXT_MARKER)).toBe(true);
    }

    expect(figures.payload.figures).toHaveLength(1);
    expect(stillSealed.payload.figures).toHaveLength(0);
  });

  it("gives the figure full provenance and a clearly fake value", async () => {
    const { letters } = await buildQaLetters({ now: NOW });
    const figure = letters[1].payload.figures[0];
    expect(figure).toMatchObject({
      kind: "official",
      metric_id: QA_METRIC.id,
      value: QA_FAKE_FIGURE_VALUE,
      unit: QA_METRIC.unit,
      region: QA_METRIC.region,
      source: QA_METRIC.source,
      series_id: QA_METRIC.series_id,
      source_url: QA_FAKE_SOURCE_URL,
    });
    expect(figure.period <= letters[1].sealedAt.slice(0, 10)).toBe(true);
    expect(Date.parse(figure.retrieved_at)).not.toBeNaN();
  });

  it("uses a catalogue series exactly as the catalogue defines it", () => {
    const series = CATALOGUE.find((s) => s.metric.id === QA_METRIC.id);
    expect(series?.metric).toEqual(QA_METRIC);
  });

  it("marks every letter text as fake test text", async () => {
    const { letters } = await buildQaLetters({ now: NOW });
    for (const l of letters) {
      expect(l.payload.letter_text.startsWith(QA_TEXT_MARKER)).toBe(true);
      expect(l.payload.letter_text).toMatch(/fake/);
    }
  });

  it("builds payloads and envelopes the real schemas and lock rule accept", async () => {
    const { letters } = await buildQaLetters({ now: NOW });
    for (const l of letters) {
      expect(parsePayload(l.payload).ok).toBe(true);
      expect(parseEnvelope(l.envelope).ok).toBe(true);
      expect(l.envelope.formatVersion).toBe(2);
      expect(l.envelope.wrappedDeks.map((w) => w.factor)).toEqual(["backup"]);
      expect(l.serverSecret).toHaveLength(32);
      expect(meetsRealLock(Date.parse(l.opensAt), Date.parse(l.sealedAt))).toBe(true);
    }
  });

  it("uses a fresh backup key and fresh letter ids on each run", async () => {
    const a = await buildQaLetters({ now: NOW });
    const b = await buildQaLetters({ now: NOW });
    expect(a.backupKey).not.toBe(b.backupKey);
    expect(new Set([...a.letters, ...b.letters].map((l) => l.letterId)).size).toBe(6);
  });
});

describe("qa-letters crypto round trip", () => {
  it("hashes the envelope the way seal-format does", async () => {
    const { letters } = await buildQaLetters({ now: NOW });
    for (const l of letters) {
      expect(qaCanonicalize(l.envelope)).toBe(canonicalize(l.envelope));
      expect(l.envelopeHash).toBe(await envelopeHash(l.envelope));
    }
  });

  it("opens every letter with lib/crypto using the printed backup key", async () => {
    const { backupKey, backupKeyBytes, letters } = await buildQaLetters({ now: NOW });
    const parsed = parseBackupKey(backupKey);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Array.from(parsed.key)).toEqual(Array.from(backupKeyBytes));

    for (const l of letters) {
      const stored = JSON.parse(canonicalize(l.envelope));
      const result = await openLetter({
        envelope: stored,
        envelopeHash: l.envelopeHash,
        serverSecret: l.serverSecret,
        backupKey: parsed.key,
      });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.payload).toEqual(l.payload);
    }
  });

  it("fails to open with a different server secret", async () => {
    const { backupKey, letters } = await buildQaLetters({ now: NOW });
    const parsed = parseBackupKey(backupKey);
    if (!parsed.ok) throw new Error("backup key did not parse");
    const result = await openLetter({
      envelope: letters[0].envelope,
      envelopeHash: letters[0].envelopeHash,
      serverSecret: new Uint8Array(32),
      backupKey: parsed.key,
    });
    expect(result.ok).toBe(false);
  });
});

describe("qa-letters database write", () => {
  it("inserts three letter rows in one transaction and returns ids with the key", async () => {
    const { sql, inserts } = fakeClient();
    const connect = vi.fn(async () => sql);
    const result = await writeQaLetters({
      databaseUrl: "postgres://u:p@localhost/efterhand_qa",
      now: NOW,
      connect,
    });

    expect(connect).toHaveBeenCalledTimes(1);
    expect(sql.begin).toHaveBeenCalledTimes(1);
    expect(sql.end).toHaveBeenCalledTimes(1);
    expect(inserts).toHaveLength(3);
    expect(result.database).toBe("efterhand_qa");
    expect(result.letters.map((l) => l.fixture)).toEqual(["questions", "figures", "still-sealed"]);

    for (const [i, row] of inserts.entries()) {
      const [id, envelopeText, hash, sealedAt, opensAt, secret] = row as [
        string, string, string, string, string, Buffer,
      ];
      const letter = result.letters[i];
      expect(id).toBe(letter.id);
      expect(letter.link).toBe(`/l/${id}`);
      expect(letter.backupKey).toBe(result.backupKey);
      expect(sealedAt).toBe(letter.sealedAt);
      expect(opensAt).toBe(letter.opensAt);
      expect(secret).toHaveLength(32);
      const envelope = JSON.parse(envelopeText);
      expect(canonicalize(envelope)).toBe(envelopeText);
      expect(envelope.letterId).toBe(id);
      expect(hash).toBe(await envelopeHash(envelope));
    }
  });
});
