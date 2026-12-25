// Every string in how/copy.ts passes the tone.md and neutrality.md checks,
// and the page says what spec 22 asks it to say (design.md "How it is sealed",
// Requirements 2.5 and 12.2).

import { describe, expect, it } from "vitest";

import { collectStrings, toneProblems } from "@/components/copy-tone";

import { HOW_COPY } from "./copy";

const statement = (id: string): string =>
  HOW_COPY.statements.find((s) => s.id === id)?.body ?? "";
const section = (id: string): string =>
  HOW_COPY.sections.find((s) => s.id === id)?.body ?? "";

describe("HOW_COPY tone and neutrality", () => {
  const strings = collectStrings(HOW_COPY);

  it("has strings to check", () => {
    expect(strings.length).toBeGreaterThan(0);
  });

  it("passes the tone and neutrality checks", () => {
    for (const text of strings) {
      expect(toneProblems(text), text).toEqual([]);
    }
  });

  it("has no test-letter or demo wording and no host name", () => {
    for (const text of strings) {
      expect(text, text).not.toMatch(/test letters?/i);
      expect(text, text).not.toMatch(/\bdemo\b|real letter|dear future me/i);
      expect(text, text).not.toMatch(/\.(com|org|net|se|io|app|dev)\b|localhost/i);
    }
  });

  it("never says the seal, its picture or its pattern proves or verifies anything", () => {
    for (const text of strings) {
      expect(text, text).not.toMatch(/\bprov(e|es|ed|en|ing)\b|\bproof\b/i);
      expect(text, text).not.toMatch(/\bverif(y|ies|ied)\b/i);
    }
  });

  it("promises nothing about Efterhand closing", () => {
    for (const text of strings) {
      expect(text, text).not.toMatch(/shut(s|ting)? down|clos(e|es|ing) down|publish/i);
    }
  });
});

describe("HOW_COPY content", () => {
  it("has the heading from the design", () => {
    expect(HOW_COPY.heading).toBe("We keep your letter. We cannot read it.");
  });

  it("has five numbered statements in order", () => {
    expect(HOW_COPY.statements.map((s) => s.title)).toEqual([
      "Your browser locks the letter",
      "Your passkey is the key",
      "The date is the second lock",
      "The letter cannot change",
      "What we can see",
    ]);
  });

  it("says the browser encrypts before anything is sent", () => {
    expect(statement("browser-locks")).toContain(
      "encrypted on your device before anything is sent",
    );
  });

  it("says one passkey locks many letters, each with its own key", () => {
    expect(statement("passkey-key")).toContain(
      "One Efterhand passkey locks all your letters, and each letter still has its own key",
    );
  });

  it("says plainly that losing the passkey locks every letter with no backup key", () => {
    expect(statement("passkey-key")).toContain(
      "If you lose the passkey, every letter that has no backup key stays locked",
    );
  });

  it("says the server's clock and the opening date decide", () => {
    expect(statement("date-lock")).toContain(
      "hands it over only on the opening date, by its own clock",
    );
  });

  it("says only that the wax pattern is drawn from the sealed letter", () => {
    expect(statement("no-change")).toContain(
      "The pattern in the wax is drawn from the sealed letter",
    );
  });

  it("lists what Efterhand can see: dates, wax colour, envelope hash, shared passkey", () => {
    const body = statement("what-we-see");
    expect(body).toContain("When each letter was sealed and when it opens");
    expect(body).toContain("its wax colour");
    expect(body).toContain("its envelope hash");
    expect(body).toContain("which letters share a passkey");
    expect(body).toContain("Not whose they are, not their names");
  });

  it("keeps the four sections in order", () => {
    expect(HOW_COPY.sections.map((s) => s.title)).toEqual([
      "Tied to one site",
      "Opening needs Efterhand",
      "The Fingerprint",
      "What your browser runs",
    ]);
  });

  it("states the domain rule for the passkey and the backup key", () => {
    expect(section("one-site")).toContain(
      "Your Efterhand passkey works only on the site it was made on",
    );
    expect(section("one-site")).toContain(
      "A backup key opens its letter anywhere the letter is served",
    );
  });

  it("says opening needs this server", () => {
    expect(section("needs-server")).toContain(
      "If the service or its database is gone, sealed letters cannot be opened",
    );
  });

  it("names the browser risk", () => {
    expect(section("browser-risk")).toContain(
      "a letter is only as safe as the code this site sends",
    );
  });
});
