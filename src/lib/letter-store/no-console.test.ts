// Source-scan guard: the only `console.*` call in the letter-store routes and
// helpers is the single `console.error` in `failure-log.ts`.
//
// The letter, secret and openings routes handle ciphertext, the time-lock
// `serverSecret` and encrypted recall answers. `crypto.md` and `tech.md` forbid
// logging any of it (R8.1): the server must never write a figure, a secret or a
// recall answer to a log. A failed route logs only through `logLetterFailure`
// in `failure-log.ts`, which builds a value-free line from a closed route name,
// a closed step name and a SQLSTATE. That file may hold exactly one
// `console.error` and no other console call. Every other scanned file may hold
// none, since a stray `console.log` in a route is the simplest way the
// invariant is broken. This is a text scan of the SOURCE TEXT, not a runtime
// check, so it catches the call even on a code path the other tests never
// exercise.
//
// The scanned set is asserted non-empty so the guard cannot pass vacuously if a
// path is renamed or a glob stops matching.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
// src/lib/letter-store -> src
const srcRoot = resolve(here, "..", "..");

// Every route file plus every non-test letter-store module. Listed explicitly
// so a new file that forgets its guard is a visible omission here, not a silent
// gap behind a glob.
const scannedFiles = [
  "app/api/letters/[id]/route.ts",
  "app/api/letters/[id]/secret/route.ts",
  "app/api/openings/route.ts",
  "app/api/letters/prepare/route.ts",
  "app/api/letters/seal/route.ts",
  "app/api/letters/shelf/route.ts",
  "lib/letter-store/shelf-list.ts",
  "lib/letter-store/clock.ts",
  "lib/letter-store/http.ts",
  "lib/letter-store/rate-limit.ts",
  "lib/letter-store/queries.ts",
  "lib/letter-store/drafts.ts",
  "lib/letter-store/real.ts",
  "lib/letter-store/errors.ts",
].map((rel) => resolve(srcRoot, rel));

// The one file allowed a console call: exactly one `console.error`.
const failureLogFile = resolve(srcRoot, "lib/letter-store/failure-log.ts");

// Matches console.log, console.error, console.warn, console["log"], etc.
const consoleCall = /console\s*(?:\.\s*\w+|\[)/;
const consoleCallGlobal = new RegExp(consoleCall.source, "g");

describe("no console.* in letter-store routes and helpers (R8.1)", () => {
  it("scans a non-empty set of files", () => {
    expect(scannedFiles.length).toBeGreaterThan(0);
    expect(scannedFiles).not.toContain(failureLogFile);
  });

  it.each(scannedFiles)("contains no console.* call: %s", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).not.toMatch(consoleCall);
  });

  it("failure-log.ts holds exactly one console call, a console.error", () => {
    const source = readFileSync(failureLogFile, "utf8");
    const calls = source.match(consoleCallGlobal) ?? [];
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/^console\s*\.\s*error$/);
  });
});
