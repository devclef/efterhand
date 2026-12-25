import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { LETTERS_PAGE_BUILT, OPEN_LETTER_HREF } from "./routes";

const LETTERS_PAGE = fileURLToPath(new URL("../../app/letters/page.tsx", import.meta.url));
const OPEN_PAGE = fileURLToPath(new URL("../../app/open/page.tsx", import.meta.url));

describe("LETTERS_PAGE_BUILT", () => {
  it("says whether src/app/letters/page.tsx exists", () => {
    expect(LETTERS_PAGE_BUILT).toBe(existsSync(LETTERS_PAGE));
  });
});

describe("OPEN_LETTER_HREF", () => {
  it("is /open and its page exists", () => {
    expect(OPEN_LETTER_HREF).toBe("/open");
    expect(existsSync(OPEN_PAGE)).toBe(true);
  });
});
