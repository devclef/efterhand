import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { lettersOpenedThisVisit, markLettersOpened, resetVisitForTests } from "./visit";

afterEach(() => {
  resetVisitForTests();
  vi.unstubAllGlobals();
});

describe("in the browser", () => {
  it("is false until Your letters is opened, then true until it is reset", () => {
    vi.stubGlobal("window", {});
    expect(lettersOpenedThisVisit()).toBe(false);
    markLettersOpened();
    expect(lettersOpenedThisVisit()).toBe(true);
    resetVisitForTests();
    expect(lettersOpenedThisVisit()).toBe(false);
  });
});

describe("on the server", () => {
  it("never sets the flag, so no visitor sees another's", () => {
    expect(typeof window).toBe("undefined");
    markLettersOpened();
    expect(lettersOpenedThisVisit()).toBe(false);
    // Nor was it kept for later.
    vi.stubGlobal("window", {});
    expect(lettersOpenedThisVisit()).toBe(false);
  });

  it("reads false even if the flag was set", () => {
    vi.stubGlobal("window", {});
    markLettersOpened();
    vi.unstubAllGlobals();
    expect(lettersOpenedThisVisit()).toBe(false);
  });
});

describe("nothing on this page is stored or logged", () => {
  it.each(["visit.ts", "load-shelf.ts", "shelf-api.ts"])("%s", (name) => {
    const code = readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8").replace(
      /\/\/.*$|\/\*[\s\S]*?\*\//gm,
      "",
    );
    expect(code).not.toMatch(
      /localStorage|sessionStorage|indexedDB|cookie|URLSearchParams|history\.|location|console\./,
    );
  });
});
