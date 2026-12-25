import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { encodeBase64url } from "@/lib/seal-format";

import { parseLetterInput } from "./open-link";

// Made-up origins only. The letter ID is made up, in the real shape.
const ORIGIN = "http://localhost:3000";
const HOST = "localhost:3000";
const ID = "AAECAwQFBgcICQoLDA0ODw";
const KEY = "3ABCDEFGHJKMNPQRSTVWXYZ012A";

const PADS: Array<[string, string]> = [
  ["", ""],
  ["  ", "  "],
  ["\n", "\n"],
  [" \n\t", "\t\n "],
];

describe("parseLetterInput accepts", () => {
  for (const [before, after] of PADS) {
    const label = JSON.stringify(before + "…" + after);

    it(`a full link with padding ${label}`, () => {
      expect(
        parseLetterInput(`${before}${ORIGIN}/l/${ID}${after}`, ORIGIN),
      ).toEqual({
        ok: true,
        href: `/l/${ID}`,
      });
    });

    it(`a link with a #k= key with padding ${label}`, () => {
      expect(
        parseLetterInput(`${before}${ORIGIN}/l/${ID}#k=${KEY}${after}`, ORIGIN),
      ).toEqual({
        ok: true,
        href: `/l/${ID}#k=${KEY}`,
      });
    });

    it(`a link without a scheme with padding ${label}`, () => {
      expect(
        parseLetterInput(`${before}${HOST}/l/${ID}${after}`, ORIGIN),
      ).toEqual({
        ok: true,
        href: `/l/${ID}`,
      });
    });

    it(`a link without a scheme with a #k= key with padding ${label}`, () => {
      expect(
        parseLetterInput(`${before}${HOST}/l/${ID}#k=${KEY}${after}`, ORIGIN),
      ).toEqual({
        ok: true,
        href: `/l/${ID}#k=${KEY}`,
      });
    });

    it(`a link with a trailing slash with padding ${label}`, () => {
      expect(
        parseLetterInput(`${before}${ORIGIN}/l/${ID}/${after}`, ORIGIN),
      ).toEqual({
        ok: true,
        href: `/l/${ID}`,
      });
    });

    it(`a link without a scheme with a trailing slash and key with padding ${label}`, () => {
      expect(
        parseLetterInput(`${before}${HOST}/l/${ID}/#k=${KEY}${after}`, ORIGIN),
      ).toEqual({
        ok: true,
        href: `/l/${ID}#k=${KEY}`,
      });
    });

    it(`a bare letter ID with padding ${label}`, () => {
      expect(parseLetterInput(`${before}${ID}${after}`, ORIGIN)).toEqual({
        ok: true,
        href: `/l/${ID}`,
      });
    });
  }

  it("a link with a fragment that holds no key, without a fragment", () => {
    expect(parseLetterInput(`${ORIGIN}/l/${ID}#x=1`, ORIGIN)).toEqual({
      ok: true,
      href: `/l/${ID}`,
    });
  });

  it("a link on an https origin when the page is on the same origin", () => {
    const origin = "https://letters.example.test";
    expect(parseLetterInput(`${origin}/l/${ID}#k=${KEY}`, origin)).toEqual({
      ok: true,
      href: `/l/${ID}#k=${KEY}`,
    });
  });
});

describe("parseLetterInput refuses as other-host", () => {
  it.each([
    ["another host", `http://other.example.test:3000/l/${ID}`],
    ["another port", `http://localhost:4000/l/${ID}`],
    ["https when the page is http", `https://localhost:3000/l/${ID}`],
    ["another host with a key", `http://other.example.test/l/${ID}#k=${KEY}`],
  ])("%s", (_label, input) => {
    expect(parseLetterInput(input, ORIGIN)).toEqual({
      ok: false,
      reason: "other-host",
    });
  });

  it.each([
    ["another host", `other.example.test:3000/l/${ID}`],
    ["another port", `localhost:4000/l/${ID}`],
    ["another host with a key", `  other.example.test/l/${ID}#k=${KEY}\n`],
    ["another host with a trailing slash", `other.example.test/l/${ID}/`],
  ])("%s, without a scheme", (_label, input) => {
    expect(parseLetterInput(input, ORIGIN)).toEqual({
      ok: false,
      reason: "other-host",
    });
  });

  it("a link without a scheme to the same host name on another port of an https page", () => {
    expect(
      parseLetterInput(
        `letters.example.test:8443/l/${ID}`,
        "https://letters.example.test",
      ),
    ).toEqual({
      ok: false,
      reason: "other-host",
    });
  });

  it("http when the page is https", () => {
    expect(
      parseLetterInput(
        `http://localhost:3000/l/${ID}`,
        "https://localhost:3000",
      ),
    ).toEqual({
      ok: false,
      reason: "other-host",
    });
  });
});

describe("parseLetterInput refuses as not-a-link", () => {
  it.each([
    ["empty input", ""],
    ["only spaces and newlines", "  \n\t "],
    ["junk text", "my letter from last autumn"],
    ["a path other than /l/<id>", `${ORIGIN}/seal`],
    ["a nested path", `${ORIGIN}/l/${ID}/more`],
    ["a nested path without a scheme", `${HOST}/l/${ID}/more`],
    ["two trailing slashes", `${ORIGIN}/l/${ID}//`],
    ["a scheme-less path other than /l/<id>", `${HOST}/seal`],
    ["the letters list", `${ORIGIN}/letters`],
    ["an ID that is too short", `${ORIGIN}/l/AAECAwQFBgcICQoLDA0OD`],
    ["an ID with a bad last character", `${ORIGIN}/l/AAECAwQFBgcICQoLDA0ODx`],
    ["a bare ID that fails the pattern", "AAECAwQFBgcICQoLDA0ODx"],
    ["a bare ID with a bad character", "AAECAwQFBgcICQoLDA0O+w"],
    ["a non-web scheme", `ftp://localhost:3000/l/${ID}`],
    ["a javascript: link", "javascript:alert(1)"],
  ])("%s", (_label, input) => {
    expect(parseLetterInput(input, ORIGIN)).toEqual({
      ok: false,
      reason: "not-a-link",
    });
  });
});

describe("parseLetterInput keeps the key in the fragment", () => {
  const letterId = fc
    .uint8Array({ minLength: 16, maxLength: 16 })
    .map((bytes) => encodeBase64url(bytes));
  const key = fc.stringMatching(/^[0-9A-Za-z]{8,40}$/);
  const pad = fc.constantFrom("", " ", "\n", " \n\t");

  it("never puts the key in the path or query", () => {
    fc.assert(
      fc.property(letterId, key, pad, pad, (id, k, before, after) => {
        for (const link of [
          `${ORIGIN}/l/${id}`,
          `${ORIGIN}/l/${id}/`,
          `${HOST}/l/${id}`,
          `${HOST}/l/${id}/`,
        ]) {
          const result = parseLetterInput(
            `${before}${link}#k=${k}${after}`,
            ORIGIN,
          );
          expect(result.ok).toBe(true);
          if (!result.ok) return;
          const hashAt = result.href.indexOf("#");
          expect(hashAt).toBeGreaterThan(0);
          expect(result.href.slice(0, hashAt)).toBe(`/l/${id}`);
          expect(result.href.slice(hashAt)).toBe(`#k=${k}`);
        }
      }),
    );
  });

  it("never returns a key fragment when no key was given", () => {
    fc.assert(
      fc.property(letterId, pad, (id, before) => {
        for (const input of [`${before}${id}`, `${before}${ORIGIN}/l/${id}`]) {
          const result = parseLetterInput(input, ORIGIN);
          expect(result).toEqual({ ok: true, href: `/l/${id}` });
        }
      }),
    );
  });
});
