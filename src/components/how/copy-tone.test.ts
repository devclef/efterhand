// Every string in how/copy.ts passes the tone.md and neutrality.md checks.

import { describe, expect, it } from "vitest";

import { collectStrings, toneProblems } from "@/components/copy-tone";

import { HOW_COPY } from "./copy";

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

  it("has no test-letter wording and no host name", () => {
    for (const text of strings) {
      expect(text, text).not.toMatch(/test letters?/i);
      expect(text, text).not.toMatch(/\.(com|org|net|se|io|app|dev)\b|localhost/i);
    }
  });

  it("states the domain rule for passkeys and the backup key", () => {
    const body = HOW_COPY.sections.find((s) => s.id === "one-site")?.body ?? "";
    expect(body).toContain("A passkey works only on the site it was made on");
    expect(body).toContain("The backup key opens the letter anywhere the letter is served");
  });
});
