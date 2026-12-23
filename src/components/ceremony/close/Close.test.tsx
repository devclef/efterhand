// Feature: 07-judge-journey, spec 07 task 6 (design.md "Close")
//
// Close renders the R18.6 note for a live letter and nothing for a real one. Tests use
// renderToStaticMarkup, the house style for component tests in this repo.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CEREMONY_COPY } from "@/components/ceremony/copy";
import { LIVE_COPY } from "@/components/live/copy";
import { Close } from "./Close";

describe("Close, live kind", () => {
  it("renders the R18.6 note alone, with no link", () => {
    const html = renderToStaticMarkup(createElement(Close, { kind: "live" }));
    expect(html).toContain(LIVE_COPY.lockNote);
    expect(html).not.toContain("<a");
  });
});

describe("Close, real kind", () => {
  it("renders nothing: no LiveLockNote and no demo link", () => {
    const html = renderToStaticMarkup(createElement(Close, { kind: "real" }));
    expect(html).toBe("");
    expect(html).not.toContain(LIVE_COPY.lockNote);
    expect(html).not.toContain("/demo/live");
  });
});

describe("Skip_Link copy for a letter with no figures (spec 11 L5.4)", () => {
  it("uses the exact skipToLetter text", () => {
    expect(CEREMONY_COPY.skipToLetter).toBe("Skip to the letter");
    expect(CEREMONY_COPY.skipToReceipts).toBe("Skip to the receipts");
  });
});
