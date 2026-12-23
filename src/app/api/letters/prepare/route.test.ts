// Unit tests for POST /api/letters/prepare with `createDraft` mocked.
//
// Covers that the route serves with REAL_SEALING unset (there is no switch),
// that real drafts go to `letter_drafts`, the RP_ID check, the 429 busy and
// 500 mappings, and the 201 shape.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LetterStoreError } from "@/lib/letter-store/errors";
import type { Draft } from "@/lib/letter-store/drafts";
import { encodeBase64url } from "@/lib/seal-format";
import { resetLimiterForTests } from "@/lib/letter-store/rate-limit";

const createDraftSpy = vi.fn<(...args: unknown[]) => Promise<Draft>>();

vi.mock("@/lib/letter-store/drafts", () => ({
  createDraft: (...args: unknown[]) => createDraftSpy(...args),
}));

import { POST } from "./route";

const URL_UNDER_TEST = "http://x/api/letters/prepare";

function draftFixture(): Draft {
  return {
    letterId: encodeBase64url(new Uint8Array(16).fill(3)),
    serverSecret: new Uint8Array(32).fill(7),
    serverNow: new Date("2026-11-06T14:00:00.123Z"),
  };
}

let previousRpId: string | undefined;
let previousFlag: string | undefined;

beforeEach(() => {
  previousRpId = process.env.RP_ID;
  previousFlag = process.env.REAL_SEALING;
  process.env.RP_ID = "localhost";
  delete process.env.REAL_SEALING;
  resetLimiterForTests();
  createDraftSpy.mockReset();
  createDraftSpy.mockResolvedValue(draftFixture());
});

afterEach(() => {
  if (previousRpId === undefined) {
    delete process.env.RP_ID;
  } else {
    process.env.RP_ID = previousRpId;
  }
  if (previousFlag === undefined) {
    delete process.env.REAL_SEALING;
  } else {
    process.env.REAL_SEALING = previousFlag;
  }
});

describe("POST /api/letters/prepare", () => {
  it.each([
    ["unset", undefined],
    ["off", "off"],
    ["on", "on"],
  ])("serves with REAL_SEALING %s: 201 and one draft", async (_label, value) => {
    if (value === undefined) {
      delete process.env.REAL_SEALING;
    } else {
      process.env.REAL_SEALING = value;
    }
    const res = await POST(new Request(URL_UNDER_TEST, { method: "POST" }));
    expect(res.status).toBe(201);
    expect(createDraftSpy).toHaveBeenCalledTimes(1);
  });

  it("creates the draft and returns 201 with the draft shape", async () => {
    const res = await POST(new Request(URL_UNDER_TEST, { method: "POST" }));
    expect(res.status).toBe(201);
    expect(createDraftSpy).toHaveBeenCalledTimes(1);
    expect(createDraftSpy.mock.calls[0]).toEqual([]);
    const body = await res.json();
    expect(body).toEqual({
      letterId: draftFixture().letterId,
      serverSecret: encodeBase64url(new Uint8Array(32).fill(7)),
      serverNow: "2026-11-06T14:00:00.123Z",
    });
  });

  it("RP_ID unset gives 503 not_configured without touching the database", async () => {
    delete process.env.RP_ID;
    const res = await POST(new Request(URL_UNDER_TEST, { method: "POST" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    expect(createDraftSpy).not.toHaveBeenCalled();
  });

  it("the draft cap gives 429 busy", async () => {
    createDraftSpy.mockRejectedValueOnce(new LetterStoreError("busy"));
    const res = await POST(new Request(URL_UNDER_TEST, { method: "POST" }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "busy" });
  });

  it("any other failure gives the fixed 500 body without the driver detail", async () => {
    createDraftSpy.mockRejectedValueOnce(new Error("driver detail MARKER-4412"));
    const res = await POST(new Request(URL_UNDER_TEST, { method: "POST" }));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "internal" });
    expect(text).not.toContain("MARKER-4412");
  });
});

describe("POST /api/letters/prepare: Client_Limit", () => {
  /** A request that carries the proxy's forwarded address. */
  function fromClient(address: string): Request {
    return new Request(URL_UNDER_TEST, {
      method: "POST",
      headers: { "x-forwarded-for": address },
    });
  }

  it("the 21st prepare from one key in 10 minutes gets 429 with Retry-After and writes no draft", async () => {
    for (let i = 0; i < 20; i++) {
      expect((await POST(fromClient("203.0.113.7"))).status).toBe(201);
    }
    createDraftSpy.mockClear();

    const res = await POST(fromClient("203.0.113.7"));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("600");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "busy" });
    expect(createDraftSpy).not.toHaveBeenCalled();
  });

  it("requests without the forwarding header share one key and are limited", async () => {
    for (let i = 0; i < 20; i++) {
      expect((await POST(new Request(URL_UNDER_TEST, { method: "POST" }))).status).toBe(201);
    }
    expect((await POST(new Request(URL_UNDER_TEST, { method: "POST" }))).status).toBe(429);
  });

  it("a different key still prepares after one key is limited", async () => {
    for (let i = 0; i < 20; i++) {
      await POST(fromClient("203.0.113.7"));
    }
    expect((await POST(fromClient("203.0.113.7"))).status).toBe(429);
    expect((await POST(fromClient("198.51.100.9"))).status).toBe(201);
  });

  it("failed prepares count against the limit", async () => {
    for (let i = 0; i < 20; i++) {
      createDraftSpy.mockRejectedValueOnce(new Error("driver failure"));
      expect((await POST(fromClient("203.0.113.7"))).status).toBe(500);
    }
    createDraftSpy.mockClear();
    const res = await POST(fromClient("203.0.113.7"));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("600");
    expect(await res.json()).toEqual({ error: "busy" });
    expect(createDraftSpy).not.toHaveBeenCalled();
  });

  it("the global draft cap still answers 429 busy without Retry-After", async () => {
    createDraftSpy.mockRejectedValueOnce(new LetterStoreError("busy"));
    const res = await POST(fromClient("203.0.113.7"));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeNull();
    expect(await res.json()).toEqual({ error: "busy" });
  });
});
