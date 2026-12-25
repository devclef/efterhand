import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type * as ReactModule from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// The repo has no DOM test environment. To see the page as it is once the
// client has mounted, `mountEffects` lets the next effect run during the server
// render, as mounting would. Only OpenLetter's own tree calls useEffect.
const fake = vi.hoisted(() => ({ mountEffects: false }));
vi.mock("react", async (original) => {
  const actual = await original<typeof ReactModule>();
  return {
    ...actual,
    useEffect: ((effect, deps) => {
      if (fake.mountEffects) {
        fake.mountEffects = false;
        effect();
        return;
      }
      actual.useEffect(effect, deps);
    }) as typeof actual.useEffect,
  };
});

import { collectStrings, toneProblems } from "@/components/copy-tone";

import { LETTERS_COPY } from "./copy";
import { submitLetterInput } from "./open-letter-control";
import { OpenLetter } from "./OpenLetter";
import { LETTERS_PAGE_BUILT } from "./routes";

// Made-up origins only. The letter ID is made up, in the real shape.
const ORIGIN = "http://localhost:3000";
const ID = "AAECAwQFBgcICQoLDA0ODw";
const KEY = "3ABCDEFGHJKMNPQRSTVWXYZ012A";

function submit(input: string) {
  const navigate = vi.fn<(href: string) => void>();
  const onProblem = vi.fn<() => void>();
  submitLetterInput(input, ORIGIN, { navigate, onProblem });
  return { navigate, onProblem };
}

const source = (name: string) =>
  readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");

describe("submitLetterInput", () => {
  const accepted: Array<[string, string]> = [
    [`${ORIGIN}/l/${ID}`, `/l/${ID}`],
    [`  ${ORIGIN}/l/${ID}\n`, `/l/${ID}`],
    [`${ORIGIN}/l/${ID}#k=${KEY}`, `/l/${ID}#k=${KEY}`],
    [ID, `/l/${ID}`],
    [` ${ID} `, `/l/${ID}`],
  ];

  for (const [input, href] of accepted) {
    it(`goes to ${href} for ${JSON.stringify(input)}`, () => {
      const { navigate, onProblem } = submit(input);
      expect(navigate).toHaveBeenCalledExactlyOnceWith(href);
      expect(onProblem).not.toHaveBeenCalled();
    });
  }

  const refused = [
    `https://elsewhere.example/l/${ID}`,
    `https://elsewhere.example/l/${ID}#k=${KEY}`,
    "",
    "   ",
    "hello",
    `${ORIGIN}/seal`,
    `${ORIGIN}/l/`,
    `javascript:alert(1)`,
  ];

  for (const input of refused) {
    it(`reports a problem and stays for ${JSON.stringify(input)}`, () => {
      const { navigate, onProblem } = submit(input);
      expect(navigate).not.toHaveBeenCalled();
      expect(onProblem).toHaveBeenCalledOnce();
    });
  }
});

describe("a link with a backup key", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends no request and keeps the key after '#'", () => {
    const fetchSpy = vi.fn();
    const xhrSpy = vi.fn();
    const beaconSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("XMLHttpRequest", xhrSpy);
    vi.stubGlobal("navigator", { sendBeacon: beaconSpy });

    const { navigate } = submit(`${ORIGIN}/l/${ID}#k=${KEY}`);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();

    const href = navigate.mock.calls[0][0];
    const hash = href.indexOf("#");
    expect(hash).toBeGreaterThan(0);
    expect(href.slice(0, hash)).toBe(`/l/${ID}`);
    expect(href.slice(0, hash)).not.toContain(KEY);
    expect(href.slice(hash)).toBe(`#k=${KEY}`);
  });

  it("is never fetched, and the page opens no camera", () => {
    for (const name of ["OpenLetter.tsx", "open-letter-control.ts", "open-link.ts"]) {
      const code = source(name).replace(/\/\/.*$/gm, "");
      expect(code).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|getUserMedia|mediaDevices/);
    }
    expect(source("OpenLetter.tsx")).toContain("window.location.assign(href)");
  });
});

describe("OpenLetter", () => {
  const html = renderToStaticMarkup(<OpenLetter />);

  it("is one screen of the new look with one heading and one filled button", () => {
    expect(html.match(/data-look="22"/g)).toHaveLength(1);
    expect(html).toContain('data-screen="open"');
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html.match(/data-primary/g)).toHaveLength(1);
  });

  it("shows the words design.md quotes, and a labelled field", () => {
    expect(html).toContain(LETTERS_COPY.openHeading);
    expect(html).toContain(LETTERS_COPY.openIntro);
    expect(html).toContain(LETTERS_COPY.openButton);
    const id = /<label for="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}"`);
  });

  it("shows no problem before a press", () => {
    expect(html).not.toContain(LETTERS_COPY.notALink);
    expect(html).not.toContain("aria-invalid");
  });

  it("links to Your letters only when that page is built", () => {
    const built = renderToStaticMarkup(<OpenLetter lettersPage />);
    const notBuilt = renderToStaticMarkup(<OpenLetter lettersPage={false} />);
    expect(built).toContain(LETTERS_COPY.showLetters);
    expect(built).toContain('href="/letters"');
    expect(notBuilt).not.toContain(LETTERS_COPY.showLetters);
    expect(notBuilt).not.toContain('href="/letters"');
    expect(html.includes(LETTERS_COPY.showLetters)).toBe(LETTERS_PAGE_BUILT);
  });
});

// Requirement 8.2: before the page hydrates, a native GET submit must never put
// the pasted link, or its `#k=` backup key, in a query string.
describe("the server-rendered form", () => {
  const html = renderToString(<OpenLetter />);
  const tags = (name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
  const submitButton = (markup: string) => {
    const found = markup.match(/<button\b[^>]*type="submit"[^>]*>/g) ?? [];
    expect(found).toHaveLength(1);
    return found[0];
  };

  it("has fields with no name, so a native submit sends none of them", () => {
    const fields = [...tags("input"), ...tags("textarea")];
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) {
      expect(field).not.toMatch(/\sname=/);
    }
  });

  it("has no action that would send its fields", () => {
    const forms = tags("form");
    expect(forms).toHaveLength(1);
    expect(forms[0]).not.toMatch(/\saction=/);
    expect(html).not.toMatch(/\sformaction=/i);
  });

  it("keeps the submit button disabled until the client has mounted", () => {
    expect(submitButton(html)).toMatch(/\sdisabled(=""|\s|>)/);
  });

  it("enables the submit button once the client has mounted", () => {
    fake.mountEffects = true;
    const mounted = renderToString(<OpenLetter />);
    expect(fake.mountEffects).toBe(false);
    expect(submitButton(mounted)).not.toMatch(/\sdisabled/);
  });
});

describe("LETTERS_COPY", () => {
  it("has the words design.md quotes", () => {
    expect(LETTERS_COPY.openIntro).toBe(
      "Scan the code on the letter card with your camera, or paste the letter link here.",
    );
    expect(LETTERS_COPY.notALink).toBe("That is not a letter link. Copy all of it and try again.");
  });

  it("passes the tone checks", () => {
    for (const text of collectStrings(LETTERS_COPY)) {
      expect(toneProblems(text)).toEqual([]);
    }
  });

  it("never says Continue, Submit or OK on a button", () => {
    expect(LETTERS_COPY.openButton).not.toMatch(/^(Continue|Submit|OK)$/);
  });
});
