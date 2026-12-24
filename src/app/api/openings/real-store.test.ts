// POST /api/openings over the real letter store, with only `getDb` mocked.
//
// The route tests in `route.test.ts` mock `findLetter` and `insertOpening`, so
// they hand the route a driver error directly. Here the real `queries` module
// runs, the mocked database rejects with a marked driver error carrying a
// SQLSTATE, and the store's `StoreFailure` must carry that code to the one
// failure line. The line must be exact: route, step and `sqlstate=`, nothing
// else and none of the marks.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeBase64url } from "@/lib/seal-format";

const executeSpy = vi.fn<() => Promise<Record<string, unknown>[]>>();
const returningSpy = vi.fn<() => Promise<Record<string, unknown>[]>>();

vi.mock("@/lib/db/client", () => ({
  getDb: vi.fn(() => ({
    execute: executeSpy,
    insert: () => ({ values: () => ({ returning: returningSpy }) }),
  })),
}));

import { POST } from "./route";
import { resetOpeningsLimitsForTests } from "@/lib/letter-store/rate-limit";
import {
  MARKS,
  expectOneFailureLine,
  markedDriverError,
  markedHeaders,
  markedWrappedDriverError,
  spyOnConsole,
} from "@/lib/letter-store/failure-log.test-data";

/** A marked opening request for the marked letter ID. */
function markedPost(): Request {
  return new Request("http://x/api/openings", {
    method: "POST",
    headers: markedHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      letterId: MARKS.letterId,
      ciphertext: encodeBase64url(new Uint8Array(16).fill(5)),
      nonce: encodeBase64url(new Uint8Array(12).fill(9)),
      note: MARKS.body,
    }),
  });
}

/** A marked driver error with the given SQLSTATE. */
function driverError(code: string): Error {
  const err = markedDriverError() as Error & Record<string, unknown>;
  err.code = code;
  return err;
}

beforeEach(() => {
  executeSpy.mockReset();
  returningSpy.mockReset();
  resetOpeningsLimitsForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/openings over the real store: the SQLSTATE reaches the line", () => {
  it("a read the database rejects logs the exact read line with its SQLSTATE", async () => {
    executeSpy.mockRejectedValueOnce(driverError("57014"));
    const spies = spyOnConsole();
    const res = await POST(markedPost());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal" });
    expectOneFailureLine(spies, "openings", "read", "57014");
  });

  it("a code on the driver error's cause still reaches the line", async () => {
    executeSpy.mockRejectedValueOnce(markedWrappedDriverError("08006"));
    const spies = spyOnConsole();
    expect((await POST(markedPost())).status).toBe(500);
    expectOneFailureLine(spies, "openings", "read", "08006");
  });

  it("an insert the database rejects logs the exact insert line with its SQLSTATE", async () => {
    executeSpy.mockResolvedValueOnce([
      {
        id: MARKS.letterId,
        envelope: "{}",
        envelope_hash: "a".repeat(64),
        opens_at: new Date("2024-11-05T00:00:00.000Z"),
        server_secret: Buffer.alloc(32, 7),
        db_now: new Date("2026-11-15T09:30:00.000Z"),
      },
    ]);
    returningSpy.mockRejectedValueOnce(driverError("23503"));
    const spies = spyOnConsole();
    expect((await POST(markedPost())).status).toBe(500);
    expectOneFailureLine(spies, "openings", "insert", "23503");
  });
});
