import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { noSealingFlowNote, PHONE_ROUTES, PLAIN_ROUTES, SEALING_ROUTES } from "../../tools/qa/journey-check.mjs";

/**
 * Source guards for tools/qa/journey-check.mjs (issue #39). The journey check
 * runs against production, so it must walk only /, /seal and a still-sealed
 * /l/<id>: no demo page, no seal pressed and no request that seals a letter or
 * records an opening.
 */

const SOURCE = readFileSync(resolve(__dirname, "../../tools/qa/journey-check.mjs"), "utf8");
// Comments start a line (JSDoc) or follow whitespace, so a "**/*" glob in a string stays code.
const CODE = SOURCE.replace(/^\s*\/\*[\s\S]*?\*\//gm, "").replace(/(^|\s)\/\/.*$/gm, "$1");
// A call that would type, click or press in the page. `msg.type()` (no argument) is the console event's kind.
const PAGE_ACTION = /\.(click|fill|check|press|tap|dispatchEvent)\(|\.type\([^)]/;

/** The source of a top-level `async function name(...) { ... }`, comments removed. */
function functionBody(name: string): string {
  const start = CODE.indexOf(`async function ${name}(`);
  if (start < 0) throw new Error(`function ${name} not found`);
  const open = CODE.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < CODE.length; i += 1) {
    if (CODE[i] === "{") depth += 1;
    if (CODE[i] === "}") {
      depth -= 1;
      if (depth === 0) return CODE.slice(start, i + 1);
    }
  }
  throw new Error(`function ${name} has no closing brace`);
}

describe("journey-check names no demo path", () => {
  it("no /demo path anywhere in the file, comments included", () => {
    expect(SOURCE).not.toMatch(/\/demo\b/);
  });

  it("no persona page, persona file or simulated passkey", () => {
    expect(CODE).not.toMatch(/personas?\b/i);
    expect(CODE).not.toMatch(/simulate/i);
  });

  it("walks only / and /seal, plus /l/<id>", () => {
    expect(PLAIN_ROUTES).toEqual(["/", "/seal"]);
    expect(PHONE_ROUTES).toEqual(["/", "/seal"]);
  });

  it("names no /how-it-is-sealed walk, in code or in the header", () => {
    expect(SOURCE).not.toContain("/how-it-is-sealed");
    expect(SOURCE).toContain("only these: /, /seal and a still-sealed /l/<id>");
  });
});

describe("journey-check when /seal shows no sealing flow", () => {
  it("is a note for a 404 or a page with no [data-seal-mode]", () => {
    expect(noSealingFlowNote({ httpStatus: 404, sealMode: null })).toMatch(/HTTP 404.*no sealing flow \(realSealing is off\)/);
    expect(noSealingFlowNote({ httpStatus: 200, sealMode: null })).toMatch(/no sealing flow.*realSealing is off/);
  });

  it("is null when the sealing flow is there, and for other answers", () => {
    expect(noSealingFlowNote({ httpStatus: 200, sealMode: "real" })).toBeNull();
    expect(noSealingFlowNote({ httpStatus: 500, sealMode: null })).toBeNull();
    expect(noSealingFlowNote({ httpStatus: null, sealMode: null })).toBeNull();
  });

  it("J9 and J3 record it as a note, not a FAIL", () => {
    expect(functionBody("checkSealWrite")).toMatch(/res\("J9", `\$\{SEAL_PATH\} \$\{size\}`, "note", off/);
    expect(functionBody("sweep")).toContain('res("J3", SEAL_PATH, "note", off');
    expect(functionBody("sweep")).toMatch(/route === SEAL_PATH && r\?\.status\(\) === 404/);
  });
});

describe("journey-check makes no POST to a sealing route", () => {
  it("guards both sealing routes", () => {
    expect(SEALING_ROUTES).toEqual(["/api/letters", "/api/openings"]);
  });

  it("every app request goes through the guard that aborts sealing requests", () => {
    const body = functionBody("newPage");
    expect(body).toContain("isSealingRequest(request.method(), url)");
    expect(body).toContain("ctx.blocked.push");
    expect(body.indexOf("isSealingRequest")).toBeLessThan(body.lastIndexOf("route.continue()"));
  });

  it("every browser page is made by newPage", () => {
    expect(CODE.match(/browser\.newContext\(/g)).toHaveLength(1);
    expect(CODE).not.toMatch(/browser\.newPage\(/);
  });

  it("an aborted sealing request fails the run (NOPOST)", () => {
    expect(CODE).toContain('res("NOPOST", "every page opened", ctx.blocked.length ? "fail" : "pass"');
  });

  it("the only fetch with a method is the GitHub issue update, never the app", () => {
    for (const match of CODE.matchAll(/fetch\(([^,]+),/g)) {
      const target = match[1];
      if (/method/.test(CODE.slice(match.index, match.index + 200))) expect(target).toContain("api.github.com");
    }
    expect(CODE).not.toMatch(/method:\s*"POST"/);
  });

  it("the /seal walk only loads the Write step: it types, clicks and presses nothing", () => {
    const body = functionBody("checkSealWrite");
    expect(body).toContain('[data-live-step="write"]');
    expect(body).not.toMatch(PAGE_ACTION);
    expect(body).not.toMatch(/mouse/);
    expect(body).not.toMatch(/data-seal-button|data-fold-button/);
  });

  it("the still-sealed walk only reads", () => {
    const body = functionBody("checkStillSealed");
    expect(body).toContain('waitForStage(page, "sealed")');
    expect(body).not.toMatch(PAGE_ACTION);
  });

  it("no walk presses a seal control or opens a letter", () => {
    expect(CODE).not.toMatch(/data-seal-button|data-fold-button|unlock-backup-key|Break the seal|Record my answers/);
  });
});
