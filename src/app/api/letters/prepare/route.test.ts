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
import {
  MARKS,
  expectNoLines,
  expectOneFailureLine,
  markedDriverError,
  markedHeaders,
  spyOnConsole,
} from "@/lib/letter-store/failure-log.test-data";

const createDraftSpy = vi.fn<(...args: unknown[]) => Promise<Draft>>();

// `takeDraftShare` runs the real per-client draft share unless a test sets
// `shareOff`. The Client_Limit tests set it so they measure the prepare limit
// alone.
const share = vi.hoisted(() => ({
  shareOff: false,
  real: undefined as undefined | ((key: string, now: number) => boolean),
}));

vi.mock("@/lib/letter-store/drafts", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/letter-store/drafts")>();
  share.real = original.takeDraftShare;
  return {
    ...original,
    createDraft: (...args: unknown[]) => createDraftSpy(...args),
    takeDraftShare: (key: string, now: number) =>
      share.shareOff || share.real!(key, now),
  };
});

import {
  DRAFT_CAP_PER_CLIENT,
  resetDraftSharesForTests,
} from "@/lib/letter-store/drafts";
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
  resetDraftSharesForTests();
  share.shareOff = false;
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

  beforeEach(() => {
    share.shareOff = true;
  });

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

describe("POST /api/letters/prepare: per-client share of the draft cap", () => {
  function fromClient(address: string): Request {
    return new Request(URL_UNDER_TEST, {
      method: "POST",
      headers: { "x-forwarded-for": address },
    });
  }

  it("client A fills its share and gets 429 busy with Retry-After; client B still prepares", async () => {
    for (let i = 0; i < DRAFT_CAP_PER_CLIENT; i++) {
      expect((await POST(fromClient("203.0.113.7"))).status).toBe(201);
    }
    createDraftSpy.mockClear();

    const refused = await POST(fromClient("203.0.113.7"));
    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBe("600");
    expect(await refused.json()).toEqual({ error: "busy" });
    expect(createDraftSpy).not.toHaveBeenCalled();

    const other = await POST(fromClient("198.51.100.9"));
    expect(other.status).toBe(201);
    expect(createDraftSpy).toHaveBeenCalledTimes(1);
  });

  it("the global draft cap still holds for a client with share left", async () => {
    createDraftSpy.mockRejectedValueOnce(new LetterStoreError("busy"));
    const res = await POST(fromClient("198.51.100.9"));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "busy" });
  });

  it("the share is not counted when RP_ID is unset", async () => {
    delete process.env.RP_ID;
    for (let i = 0; i < DRAFT_CAP_PER_CLIENT; i++) {
      expect((await POST(fromClient("203.0.113.7"))).status).toBe(503);
    }
    process.env.RP_ID = "localhost";
    expect((await POST(fromClient("203.0.113.7"))).status).toBe(201);
  });
});

describe("POST /api/letters/prepare: failure line", () => {
  /** A request with a mark in the body, the headers and the forwarded address. */
  function markedRequest(): Request {
    return new Request(URL_UNDER_TEST, {
      method: "POST",
      headers: markedHeaders(),
      body: JSON.stringify({ note: MARKS.body }),
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("RP_ID unset (503) logs one config line with no marks", async () => {
    delete process.env.RP_ID;
    const spies = spyOnConsole();
    expect((await POST(markedRequest())).status).toBe(503);
    expectOneFailureLine(spies, "letters.prepare", "config");
  });

  it("a driver failure (500) logs one insert line with the SQLSTATE and no marks", async () => {
    createDraftSpy.mockRejectedValueOnce(markedDriverError());
    const spies = spyOnConsole();
    expect((await POST(markedRequest())).status).toBe(500);
    expectOneFailureLine(spies, "letters.prepare", "insert", "23505");
  });

  it("a failure building the answer (500) logs one respond line with no marks", async () => {
    createDraftSpy.mockResolvedValueOnce({
      ...draftFixture(),
      serverNow: new Date(Number.NaN),
    });
    const spies = spyOnConsole();
    expect((await POST(markedRequest())).status).toBe(500);
    expectOneFailureLine(spies, "letters.prepare", "respond");
  });

  it("4xx refusals (rate limit, draft cap) log nothing", async () => {
    const spies = spyOnConsole();
    createDraftSpy.mockRejectedValueOnce(new LetterStoreError("busy"));
    expect((await POST(markedRequest())).status).toBe(429);
    share.shareOff = true;
    for (let i = 0; i < 19; i++) {
      await POST(markedRequest());
    }
    expect((await POST(markedRequest())).status).toBe(429);
    expectNoLines(spies);
  });
});
