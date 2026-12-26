import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ALL_CHECKS,
  HOME_HTML_THRESHOLD,
  LOOK_SIZES,
  NOT_A_LETTER_PATH,
  PAGES,
  SEALED_READY,
  compareHomeHtml,
  countedErrors,
  evaluateScreen,
  journeyPages,
  readySelector,
} from "../../tools/qa/journey-check.mjs";

/**
 * Tests for tools/qa/journey-check.mjs after the move to the new look (issue
 * #142). It reads the new-look pages only, and it is read-only: no seal, no
 * POST to the app, nothing typed or pressed.
 */

const SOURCE = readFileSync(resolve(__dirname, "../../tools/qa/journey-check.mjs"), "utf8");
// Comments start a line (JSDoc) or follow whitespace, so a "**/*" glob in a string stays code.
const CODE = SOURCE.replace(/^\s*\/\*[\s\S]*?\*\//gm, "").replace(/(^|\s)\/\/.*$/gm, "$1");
// A call that would type, click or press in the page. `msg.type()` (no argument) is the console event's kind.
const PAGE_ACTION = /\.(click|fill|check|press|tap|dispatchEvent|selectOption|setInputFiles)\(|\.type\([^)]|\bmouse\b|\bkeyboard\b/;

/** The source of a top-level `function name(...) { ... }`, comments removed. */
function functionBody(name: string): string {
  const start = CODE.search(new RegExp(`function ${name}\\(`));
  if (start < 0) throw new Error(`function ${name} not found`);
  const open = CODE.indexOf("{", CODE.indexOf(")", start));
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

describe("journey-check page list", () => {
  it("reads the new-look pages, with /letters and /open", () => {
    expect(PAGES.map((p) => p.route)).toEqual(["/", "/seal", "/letters", "/open", "/how-it-is-sealed", NOT_A_LETTER_PATH]);
    expect(PAGES.map((p) => p.screens)).toEqual([["home"], ["letter"], ["letters-locked"], ["open"], ["how"], ["not-found"]]);
  });

  it("expects 404 from a letter link that is not a letter", () => {
    expect(PAGES.find((p) => p.route === NOT_A_LETTER_PATH)?.status).toBe(404);
    expect(PAGES.filter((p) => p.status !== undefined)).toHaveLength(1);
  });

  it("adds the still-sealed letter only when an id is given, waiting with its wax", () => {
    expect(journeyPages(null)).toEqual(PAGES);
    const pages = journeyPages("abc");
    expect(pages).toHaveLength(PAGES.length + 1);
    expect(pages.at(-1)).toEqual({ route: "/l/abc", label: "/l/<id>", screens: ["waiting"], ready: SEALED_READY });
    expect(SEALED_READY).toBe('[data-look="22"][data-screen="waiting"] [data-wax]');
  });

  it("waits for the new-look root with the page's screen", () => {
    expect(readySelector({ screens: ["home"] })).toBe('[data-look="22"][data-screen="home"]');
    expect(readySelector({ screens: ["a", "b"] })).toBe('[data-look="22"][data-screen="a"], [data-look="22"][data-screen="b"]');
    expect(readySelector({ screens: ["waiting"], ready: SEALED_READY })).toBe(SEALED_READY);
  });

  it("reads the look at the sizes design.md names", () => {
    expect(LOOK_SIZES).toEqual(["1440x900", "390x844"]);
    expect(ALL_CHECKS).toEqual(["J1", "J4", "J5", "J6", "J7", "J8", "J9", "J15", "J16"]);
  });
});

describe("journey-check names no removed page and no old-look hook", () => {
  it("no /demo path or persona anywhere in the file, comments included", () => {
    expect(SOURCE).not.toMatch(/\/demo\b/);
    expect(SOURCE).not.toMatch(/personas?\b/i);
    expect(CODE).not.toMatch(/simulate/i);
  });

  it.each([
    "data-ceremony",
    "data-live-step",
    "data-receipt-view",
    "data-figure-row",
    "data-landing-seal",
    "data-seal-mode",
    "data-ghost",
    "Motion_Control",
    "realSealing",
    "ghost",
    "ceremony",
  ])("has no %s", (old) => {
    expect(SOURCE.toLowerCase()).not.toContain(old.toLowerCase());
  });
});

describe("journey-check is read-only", () => {
  it("every app request goes through the guard that aborts anything but GET or HEAD", () => {
    const guard = functionBody("isWriteRequest");
    expect(guard).toContain('method !== "GET" && method !== "HEAD"');
    const body = functionBody("newPage");
    expect(body).toContain("isWriteRequest(request.method())");
    expect(body).toContain("ctx.blocked.push");
    expect(body.indexOf("isWriteRequest")).toBeLessThan(body.lastIndexOf("route.continue()"));
  });

  it("every browser page is made by newPage", () => {
    expect(CODE.match(/browser\.newContext\(/g)).toHaveLength(1);
    expect(CODE).not.toMatch(/browser\.newPage\(/);
  });

  it("an aborted request fails the run (NOPOST)", () => {
    expect(CODE).toContain('res("NOPOST", "every page opened", ctx.blocked.length ? "fail" : "pass"');
  });

  it("no fetch to the app sets a method; POST and PATCH go only to api.github.com", () => {
    for (const match of CODE.matchAll(/fetch\(`\$\{ctx\.origin\}[^)]*\)/g)) expect(match[0]).not.toMatch(/method/);
    const gh = functionBody("manageIssue");
    expect(gh).toContain("fetch(`https://api.github.com/repos/");
    const outside = CODE.replace(gh, "");
    expect(outside).not.toMatch(/"(POST|PUT|PATCH|DELETE)"/);
    expect(outside).not.toMatch(/method:/);
  });

  it("types, clicks and presses nothing, and calls no sealing route", () => {
    expect(CODE).not.toMatch(PAGE_ACTION);
    expect(CODE).not.toMatch(/data-press|data-primary|\/api\/openings|\/api\/letters\/(prepare|seal)|secret/);
    expect(CODE).not.toMatch(/Break the seal|Unlock with|backup-key/);
  });

  it("the still-sealed walk only reads its status and waits for the waiting screen", () => {
    const body = functionBody("checkStillSealed");
    expect(body).toContain("getJson(ctx, `/api/letters/${encodeURIComponent(id)}`)");
    expect(body).toContain("waitForReady(page, SEALED_READY)");
  });
});

describe("journey-check J9: evaluateScreen", () => {
  const clean = { expected: ["home"], httpStatus: 200, look: "22", screen: "home", consoleErrors: [] };

  it("passes a new-look page on its screen with no console error", () => {
    const r = evaluateScreen(clean);
    expect(r.status).toBe("pass");
    expect(r.measured).toBe('HTTP 200 data-look="22" data-screen="home" consoleErrors=0');
  });

  it("fails an old-look page or another screen", () => {
    expect(evaluateScreen({ ...clean, look: null }).measured).toContain('data-look="none", need "22"');
    expect(evaluateScreen({ ...clean, screen: "letter" }).measured).toContain('data-screen="letter", need "home"');
  });

  it("fails on the wrong HTTP status, and passes the not-found page at 404", () => {
    expect(evaluateScreen({ ...clean, httpStatus: 500 }).measured).toContain("HTTP 500, need 200");
    const nf = { expected: ["not-found"], expectedStatus: 404, httpStatus: 404, look: "22", screen: "not-found", consoleErrors: [] };
    expect(evaluateScreen(nf).status).toBe("pass");
    expect(evaluateScreen({ ...nf, httpStatus: 200 }).status).toBe("fail");
  });

  it("fails on any console error and names the first one", () => {
    const r = evaluateScreen({ ...clean, consoleErrors: ["Refused to load script\nat line 3", "second"] });
    expect(r.status).toBe("fail");
    expect(r.measured).toContain("2 console error(s), first: Refused to load script");
    expect(r.measured).not.toContain("second");
  });

  it("drops the 404 console error only on a page meant to answer 404", () => {
    const errors = ["Failed to load resource: the server responded with a status of 404 ()", "TypeError: x"];
    expect(countedErrors(errors, 404)).toEqual(["TypeError: x"]);
    expect(countedErrors(errors, 200)).toEqual(errors);
  });
});

describe("journey-check J16: compareHomeHtml", () => {
  const html = '<div class="page" data-look="22" data-screen="home"><main></main></div>';

  it("passes when / answers 200 with the new-look Home root in its raw HTML", () => {
    expect(compareHomeHtml({ httpStatus: 200, html })).toEqual({
      status: "pass",
      measured: 'data-look="22" data-screen="home" in server-rendered HTML',
      threshold: HOME_HTML_THRESHOLD,
    });
  });

  it("names the hooks that are missing", () => {
    expect(compareHomeHtml({ httpStatus: 200, html: "<main></main>" }).measured).toBe(
      'data-look="22" and data-screen="home" missing from the server-rendered HTML',
    );
    expect(compareHomeHtml({ httpStatus: 200, html: '<div data-look="22" data-screen="letter">' }).measured).toBe(
      'data-screen="home" missing from the server-rendered HTML',
    );
  });

  it("fails on a non-200 answer, a failed request and no body", () => {
    expect(compareHomeHtml({ httpStatus: 503, html }).measured).toBe("HTTP 503");
    expect(compareHomeHtml({ httpStatus: null, html: null }).measured).toBe("request failed");
    expect(compareHomeHtml({ httpStatus: 200, html: null }).measured).toBe("no HTML body");
  });
});
