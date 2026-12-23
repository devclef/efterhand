// Tests for the download helper (04-real-figures, R2).
//
// `download` is the one place that applies the allowed-host rule and maps every
// HTTP and transport outcome onto a SourceError with a fixed, neutral message.
// Every case here uses a stub Fetcher, so no test touches the network. The real
// `defaultFetcher` is inspected structurally (it must set no credential or
// cookie, and only the User-Agent header). Its timeout, User-Agent, size-cap and
// abort tests call it with the global `fetch` replaced by a stub, so still no
// request leaves the process. The bodies are filler bytes, not figures.

import { afterEach, describe, expect, it, vi } from "vitest";

import { SourceError } from "./errors";
import {
  ALLOWED_HOSTS,
  FETCH_TIMEOUT_MS,
  MAX_BODY_BYTES,
  RETRY_ATTEMPTS,
  createFetcher,
  defaultFetcher,
  download,
  downloadWithRetry,
  userAgent,
} from "./fetcher";
import type { FetchResult, Fetcher } from "./types";

const PUBLISHER = "eia" as const;
const OK_HOST = "www.eia.gov";
const OK_URL = `https://${OK_HOST}/petroleum/series.xlsx`;
const OTHER_OK_HOST = "energy.ec.europa.eu";
const OTHER_OK_URL = `https://${OTHER_OK_HOST}/bulletin.xlsx`;

/** A body of `size` bytes (non-zero fill so byteLength alone decides). */
function bytes(size: number): Uint8Array {
  return new Uint8Array(size).fill(1);
}

/**
 * A stub Fetcher that returns a fixed result (status, final url, body) and
 * records the URL it was asked for. It never touches the network.
 */
function stubFetcher(result: FetchResult): { fetcher: Fetcher; calledWith: string[] } {
  const calledWith: string[] = [];
  const fetcher: Fetcher = async (url: string) => {
    calledWith.push(url);
    return result;
  };
  return { fetcher, calledWith };
}

/** A stub Fetcher that throws, to exercise the `network` mapping. */
function throwingFetcher(message: string): { fetcher: Fetcher; calledWith: string[] } {
  const calledWith: string[] = [];
  const fetcher: Fetcher = async (url: string) => {
    calledWith.push(url);
    throw new Error(message);
  };
  return { fetcher, calledWith };
}

describe("download (R2)", () => {
  it("returns the result unchanged on 200 with a non-empty body", async () => {
    const result: FetchResult = { status: 200, url: OK_URL, body: bytes(1024) };
    const { fetcher, calledWith } = stubFetcher(result);

    const got = await download(fetcher, OK_URL, PUBLISHER);

    expect(got.status).toBe(200);
    expect(got.url).toBe(OK_URL);
    expect(got.body.byteLength).toBe(1024);
    expect(calledWith).toEqual([OK_URL]);
  });

  describe("auth statuses map to auth_required", () => {
    for (const status of [401, 403, 407]) {
      it(`maps ${status} to auth_required`, async () => {
        const { fetcher } = stubFetcher({ status, url: OK_URL, body: bytes(10) });
        try {
          await download(fetcher, OK_URL, PUBLISHER);
          expect.unreachable("download should have thrown");
        } catch (error) {
          expect(error).toBeInstanceOf(SourceError);
          const e = error as SourceError;
          expect(e.kind).toBe("auth_required");
          expect(e.publisher).toBe(PUBLISHER);
          expect(e.message).toContain(String(status));
        }
      });
    }
  });

  describe("other non-2xx statuses map to http_status", () => {
    for (const status of [404, 500, 301, 199]) {
      it(`maps ${status} to http_status`, async () => {
        const { fetcher } = stubFetcher({ status, url: OK_URL, body: bytes(10) });
        try {
          await download(fetcher, OK_URL, PUBLISHER);
          expect.unreachable("download should have thrown");
        } catch (error) {
          expect(error).toBeInstanceOf(SourceError);
          const e = error as SourceError;
          expect(e.kind).toBe("http_status");
          expect(e.message).toContain(String(status));
        }
      });
    }
  });

  it("maps a thrown fetcher to network, naming publisher and URL but NOT the underlying message", async () => {
    const underlying = "ECONNREFUSED 10.0.0.1:443 secret-internal-host";
    const { fetcher } = throwingFetcher(underlying);

    try {
      await download(fetcher, OK_URL, PUBLISHER);
      expect.unreachable("download should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(SourceError);
      const e = error as SourceError;
      expect(e.kind).toBe("network");
      expect(e.publisher).toBe(PUBLISHER);
      expect(e.message).toContain(OK_URL);
      // The library's own message must never leak into the neutral error.
      expect(e.message).not.toContain("ECONNREFUSED");
      expect(e.message).not.toContain("10.0.0.1");
      expect(e.message).not.toContain("secret-internal-host");
      expect(e.message).not.toContain(underlying);
    }
  });

  it("maps a zero-byte body to empty_body", async () => {
    const { fetcher } = stubFetcher({ status: 200, url: OK_URL, body: bytes(0) });
    try {
      await download(fetcher, OK_URL, PUBLISHER);
      expect.unreachable("download should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(SourceError);
      expect((error as SourceError).kind).toBe("empty_body");
    }
  });

  it("maps a body over 20 MB to unreadable_file", async () => {
    const tooBig = 20 * 1024 * 1024 + 1;
    const { fetcher } = stubFetcher({ status: 200, url: OK_URL, body: bytes(tooBig) });
    try {
      await download(fetcher, OK_URL, PUBLISHER);
      expect.unreachable("download should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(SourceError);
      expect((error as SourceError).kind).toBe("unreadable_file");
    }
  });

  it("accepts a body at exactly 20 MB", async () => {
    const exactly = 20 * 1024 * 1024;
    const { fetcher } = stubFetcher({ status: 200, url: OK_URL, body: bytes(exactly) });
    const got = await download(fetcher, OK_URL, PUBLISHER);
    expect(got.body.byteLength).toBe(exactly);
  });

  describe("wrong host (R2.5)", () => {
    it("refuses a disallowed initial request host before calling the fetcher", async () => {
      const badUrl = "https://evil.example.com/petroleum/series.xlsx";
      // A stub that would otherwise succeed; it must never be called.
      const { fetcher, calledWith } = stubFetcher({
        status: 200,
        url: badUrl,
        body: bytes(10),
      });

      try {
        await download(fetcher, badUrl, PUBLISHER);
        expect.unreachable("download should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(SourceError);
        const e = error as SourceError;
        expect(e.kind).toBe("wrong_host");
        expect(e.message).toContain(badUrl);
      }
      expect(calledWith).toEqual([]);
    });

    it("refuses an unparseable initial request URL", async () => {
      const { fetcher, calledWith } = stubFetcher({
        status: 200,
        url: OK_URL,
        body: bytes(10),
      });
      try {
        await download(fetcher, "not a url", PUBLISHER);
        expect.unreachable("download should have thrown");
      } catch (error) {
        expect((error as SourceError).kind).toBe("wrong_host");
      }
      expect(calledWith).toEqual([]);
    });

    it("refuses when a redirect lands the final URL on another host", async () => {
      const redirectedUrl = "https://evil.example.com/landing";
      // Initial URL is allowed; the fetcher reports a final URL on a bad host.
      const { fetcher, calledWith } = stubFetcher({
        status: 200,
        url: redirectedUrl,
        body: bytes(10),
      });

      try {
        await download(fetcher, OK_URL, PUBLISHER);
        expect.unreachable("download should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(SourceError);
        const e = error as SourceError;
        expect(e.kind).toBe("wrong_host");
        // The message names the final (redirected) URL, not the request URL.
        expect(e.message).toContain(redirectedUrl);
      }
      // The fetcher was still called with the (allowed) initial URL.
      expect(calledWith).toEqual([OK_URL]);
    });

    it("allows a redirect between two allowed hosts", async () => {
      const { fetcher } = stubFetcher({
        status: 200,
        url: OTHER_OK_URL,
        body: bytes(10),
      });
      const got = await download(fetcher, OK_URL, PUBLISHER);
      expect(got.url).toBe(OTHER_OK_URL);
    });

    it("checks the host before the status, so a disallowed host never reaches status mapping", async () => {
      const badUrl = "https://evil.example.com/x";
      const { fetcher } = stubFetcher({ status: 404, url: badUrl, body: bytes(10) });
      try {
        await download(fetcher, badUrl, PUBLISHER);
        expect.unreachable("download should have thrown");
      } catch (error) {
        expect((error as SourceError).kind).toBe("wrong_host");
      }
    });
  });

  it("exposes the allowed hosts and keeps them to the two publishers", () => {
    expect([...ALLOWED_HOSTS]).toEqual([OK_HOST, OTHER_OK_HOST]);
  });
});

describe("defaultFetcher (structural, no network)", () => {
  // We must not hit the network here. Instead we read the function's source to
  // assert it sets no credential or cookie, sends only the User-Agent header and
  // reads no environment variable. This is a coarse but deterministic check
  // that the real downloader stays credential-free (R2.6).
  const source = defaultFetcher.toString();

  it("is a function", () => {
    expect(typeof defaultFetcher).toBe("function");
  });

  it("sends no credentials (credentials: 'omit')", () => {
    expect(source).toContain('credentials: "omit"');
    expect(source).not.toMatch(/credentials:\s*["']include["']/);
  });

  it("sets only the User-Agent request header", () => {
    expect(source).toMatch(/headers:\s*\{\s*"User-Agent":\s*\w+\s*\}/);
    expect(source).not.toMatch(/authorization/i);
  });

  it("sets no cookie", () => {
    expect(source.toLowerCase()).not.toContain("cookie");
  });

  it("reads no environment variable", () => {
    expect(source).not.toContain("process.env");
  });

  it("follows redirects", () => {
    expect(source).toContain('redirect: "follow"');
  });
});

describe("defaultFetcher timeout (no network)", () => {
  // The global fetch is replaced with a stub that never answers on its own. It
  // only settles when the AbortSignal fires, so the timeout is what ends it.
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function hangingFetch(): { calls: number } {
    const state = { calls: 0 };
    vi.stubGlobal(
      "fetch",
      (_url: string, init: { signal: AbortSignal }) => {
        state.calls += 1;
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        });
      },
    );
    return state;
  }

  it("aborts after FETCH_TIMEOUT_MS (30 000 ms) when no timeout is given", async () => {
    vi.useFakeTimers();
    const state = hangingFetch();

    let settled = false;
    const pending = defaultFetcher(OK_URL).then(
      () => (settled = true),
      () => (settled = true),
    );

    await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS - 1);
    expect(state.calls).toBe(1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toBe(true);
  });

  it("aborts after a custom timeoutMs when one is given", async () => {
    vi.useFakeTimers();
    hangingFetch();

    let settled = false;
    const pending = createFetcher({ timeoutMs: 5_000 })(OK_URL).then(
      () => (settled = true),
      () => (settled = true),
    );

    await vi.advanceTimersByTimeAsync(4_999);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toBe(true);
  });
});

// --- The real downloader over a stubbed global fetch --------------------------

interface StubCall {
  url: string;
  init: RequestInit;
}

/** A fake Response: status, final url, headers and a body stream. */
function fakeResponse(options: {
  status?: number;
  url?: string;
  headers?: Record<string, string>;
  body: ReadableStream<Uint8Array> | null;
}) {
  return {
    status: options.status ?? 200,
    url: options.url ?? OK_URL,
    headers: new Headers(options.headers ?? {}),
    body: options.body,
  };
}

/** A stream of the given chunks, then the end. */
function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++]);
      else controller.close();
    },
  });
}

/** Replace global fetch with one that answers `respond` and records each call. */
function stubFetch(
  respond: (call: StubCall) => unknown,
): { calls: StubCall[] } {
  const state = { calls: [] as StubCall[] };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const call = { url, init };
    state.calls.push(call);
    return respond(call);
  });
  return state;
}

function headerOf(call: StubCall, name: string): string | undefined {
  const headers = call.init.headers as Record<string, string> | undefined;
  return headers?.[name];
}

describe("createFetcher: User-Agent", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("builds the User-Agent from the brand name", () => {
    expect(userAgent()).toBe("Efterhand figures fetch");
    expect(userAgent("")).toBe("Efterhand figures fetch");
    expect(userAgent("  ")).toBe("Efterhand figures fetch");
  });

  it("appends a contact as (+contact)", () => {
    expect(userAgent("data@example.test")).toBe(
      "Efterhand figures fetch (+data@example.test)",
    );
  });

  it("drops a contact with a line break or other control character", () => {
    expect(userAgent("a@example.test\r\nX-Evil: 1")).toBe("Efterhand figures fetch");
    expect(userAgent("a\u0000b")).toBe("Efterhand figures fetch");
  });

  it("sends the User-Agent without a contact", async () => {
    const state = stubFetch(() => fakeResponse({ body: streamOf([bytes(4)]) }));
    await createFetcher()(OK_URL);
    expect(headerOf(state.calls[0], "User-Agent")).toBe("Efterhand figures fetch");
    expect(state.calls[0].init.credentials).toBe("omit");
  });

  it("sends the User-Agent with a contact", async () => {
    const state = stubFetch(() => fakeResponse({ body: streamOf([bytes(4)]) }));
    await createFetcher({ contact: "https://example.test/contact" })(OK_URL);
    expect(headerOf(state.calls[0], "User-Agent")).toBe(
      "Efterhand figures fetch (+https://example.test/contact)",
    );
  });
});

describe("createFetcher: body size cap", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("joins streamed chunks into one body", async () => {
    stubFetch(() =>
      fakeResponse({ body: streamOf([bytes(3), bytes(5), bytes(2)]) }),
    );
    const got = await createFetcher()(OK_URL);
    expect(got.body.byteLength).toBe(10);
    expect(got.status).toBe(200);
    expect(got.url).toBe(OK_URL);
  });

  it("returns an empty body when the response has none", async () => {
    stubFetch(() => fakeResponse({ body: null }));
    const got = await createFetcher()(OK_URL);
    expect(got.body.byteLength).toBe(0);
  });

  it("cancels an endless stream once it passes the cap, before reading it all", async () => {
    const chunk = 1024 * 1024;
    let pulls = 0;
    let cancelled = false;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(bytes(chunk));
      },
      cancel() {
        cancelled = true;
      },
    });
    const state = stubFetch(() => fakeResponse({ body: endless }));

    try {
      await download(createFetcher(), OK_URL, PUBLISHER);
      expect.unreachable("download should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(SourceError);
      expect((error as SourceError).kind).toBe("unreadable_file");
    }
    expect(cancelled).toBe(true);
    // 20 chunks reach the cap; one more passes it. A little read-ahead is fine.
    expect(pulls).toBeLessThan(MAX_BODY_BYTES / chunk + 4);
    expect((state.calls[0].init.signal as AbortSignal).aborted).toBe(true);
  });

  it("refuses early when Content-Length is over the cap, reading nothing", async () => {
    let pulls = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(bytes(1));
      },
      cancel() {
        cancelled = true;
      },
    });
    const state = stubFetch(() =>
      fakeResponse({
        headers: { "content-length": String(MAX_BODY_BYTES + 1) },
        body,
      }),
    );

    try {
      await download(createFetcher(), OK_URL, PUBLISHER);
      expect.unreachable("download should have thrown");
    } catch (error) {
      expect((error as SourceError).kind).toBe("unreadable_file");
    }
    expect(cancelled).toBe(true);
    // A stream may pull once to fill its queue on creation; nothing is read past that.
    expect(pulls).toBeLessThanOrEqual(1);
    expect((state.calls[0].init.signal as AbortSignal).aborted).toBe(true);
  });

  it("reports wrong_host, not unreadable_file, when an oversized body came from another host", async () => {
    stubFetch(() =>
      fakeResponse({
        url: "https://evil.example.com/big",
        headers: { "content-length": String(MAX_BODY_BYTES + 1) },
        body: streamOf([bytes(1)]),
      }),
    );
    try {
      await download(createFetcher(), OK_URL, PUBLISHER);
      expect.unreachable("download should have thrown");
    } catch (error) {
      expect((error as SourceError).kind).toBe("wrong_host");
    }
  });
});

describe("createFetcher: outside abort signal", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function hanging(): { calls: StubCall[] } {
    const state = { calls: [] as StubCall[] };
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      state.calls.push({ url, init });
      return new Promise((_resolve, reject) => {
        // Like the real fetch: an already-aborted signal rejects at once.
        if (init.signal?.aborted) reject(new Error("aborted"));
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    });
    return state;
  }

  it("aborts the request in flight when the outside signal fires", async () => {
    vi.useFakeTimers();
    const state = hanging();
    const deadline = new AbortController();

    const pending = download(createFetcher(), OK_URL, PUBLISHER, {
      signal: deadline.signal,
    }).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(10);
    expect(state.calls).toHaveLength(1);
    deadline.abort();

    const error = await pending;
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).kind).toBe("network");
    expect((state.calls[0].init.signal as AbortSignal).aborted).toBe(true);
  });

  it("aborts at once when the outside signal has already fired", async () => {
    const state = hanging();
    const deadline = new AbortController();
    deadline.abort();
    await expect(createFetcher()(OK_URL, { signal: deadline.signal })).rejects.toThrow();
    expect((state.calls[0].init.signal as AbortSignal).aborted).toBe(true);
  });
});

describe("downloadWithRetry", () => {
  /** A stub Fetcher that plays back `outcomes`, one per call. */
  function scripted(outcomes: Array<FetchResult | Error>): {
    fetcher: Fetcher;
    calls: number;
  } {
    const state = { calls: 0, fetcher: undefined as unknown as Fetcher };
    state.fetcher = async () => {
      const outcome = outcomes[Math.min(state.calls, outcomes.length - 1)];
      state.calls += 1;
      if (outcome instanceof Error) throw outcome;
      return outcome;
    };
    return state;
  }

  const ok: FetchResult = { status: 200, url: OK_URL, body: bytes(8) };
  const status = (s: number, url = OK_URL): FetchResult => ({
    status: s,
    url,
    body: bytes(8),
  });

  function recordingSleep(): { sleep: (ms: number) => Promise<void>; waits: number[] } {
    const waits: number[] = [];
    return { waits, sleep: async (ms: number) => void waits.push(ms) };
  }

  it("retries a 503 and returns the later success", async () => {
    const s = scripted([status(503), ok]);
    const { sleep, waits } = recordingSleep();
    const got = await downloadWithRetry(s.fetcher, OK_URL, PUBLISHER, { sleep });
    expect(got).toBe(ok);
    expect(s.calls).toBe(2);
    expect(waits).toEqual([1_000]);
  });

  it("retries 503 up to the limit with doubling waits, then throws the last error", async () => {
    const s = scripted([status(503)]);
    const { sleep, waits } = recordingSleep();
    try {
      await downloadWithRetry(s.fetcher, OK_URL, PUBLISHER, { sleep });
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as SourceError).kind).toBe("http_status");
      expect((error as SourceError).detail.status).toBe(503);
    }
    expect(s.calls).toBe(RETRY_ATTEMPTS);
    expect(waits).toEqual([1_000, 2_000]);
  });

  it("retries transport errors up to the limit", async () => {
    const s = scripted([new Error("ECONNRESET")]);
    const { sleep, waits } = recordingSleep();
    await expect(
      downloadWithRetry(s.fetcher, OK_URL, PUBLISHER, {
        sleep,
        attempts: 4,
        baseDelayMs: 100,
      }),
    ).rejects.toMatchObject({ kind: "network" });
    expect(s.calls).toBe(4);
    expect(waits).toEqual([100, 200, 400]);
  });

  it("retries 429", async () => {
    const s = scripted([status(429), ok]);
    const { sleep } = recordingSleep();
    await downloadWithRetry(s.fetcher, OK_URL, PUBLISHER, { sleep });
    expect(s.calls).toBe(2);
  });

  for (const s of [404, 400, 403, 401]) {
    it(`does not retry ${s}`, async () => {
      const f = scripted([status(s), ok]);
      const { sleep, waits } = recordingSleep();
      await expect(
        downloadWithRetry(f.fetcher, OK_URL, PUBLISHER, { sleep }),
      ).rejects.toBeInstanceOf(SourceError);
      expect(f.calls).toBe(1);
      expect(waits).toEqual([]);
    });
  }

  it("does not retry a redirect to a wrong host", async () => {
    const f = scripted([status(200, "https://evil.example.com/x"), ok]);
    const { sleep } = recordingSleep();
    await expect(
      downloadWithRetry(f.fetcher, OK_URL, PUBLISHER, { sleep }),
    ).rejects.toMatchObject({ kind: "wrong_host" });
    expect(f.calls).toBe(1);
  });

  it("does not retry an empty body", async () => {
    const f = scripted([{ status: 200, url: OK_URL, body: bytes(0) }, ok]);
    const { sleep } = recordingSleep();
    await expect(
      downloadWithRetry(f.fetcher, OK_URL, PUBLISHER, { sleep }),
    ).rejects.toMatchObject({ kind: "empty_body" });
    expect(f.calls).toBe(1);
  });

  it("stops when the next wait would pass the deadline", async () => {
    const f = scripted([status(503), ok]);
    const { sleep, waits } = recordingSleep();
    await expect(
      downloadWithRetry(f.fetcher, OK_URL, PUBLISHER, {
        sleep,
        now: () => 10_000,
        deadline: 10_500,
      }),
    ).rejects.toMatchObject({ kind: "http_status" });
    expect(f.calls).toBe(1);
    expect(waits).toEqual([]);
  });

  it("stops when the deadline signal fires during the wait", async () => {
    const f = scripted([status(503), ok]);
    const deadline = new AbortController();
    await expect(
      downloadWithRetry(f.fetcher, OK_URL, PUBLISHER, {
        signal: deadline.signal,
        sleep: async () => deadline.abort(),
      }),
    ).rejects.toMatchObject({ kind: "http_status" });
    expect(f.calls).toBe(1);
  });

  it("makes no request when the deadline signal has already fired", async () => {
    const f = scripted([ok]);
    const deadline = new AbortController();
    deadline.abort();
    await expect(
      downloadWithRetry(f.fetcher, OK_URL, PUBLISHER, { signal: deadline.signal }),
    ).rejects.toMatchObject({ kind: "network" });
    expect(f.calls).toBe(0);
  });

  it("passes the deadline signal to the fetcher", async () => {
    const seen: Array<AbortSignal | undefined> = [];
    const fetcher: Fetcher = async (_url, init) => {
      seen.push(init?.signal);
      return ok;
    };
    const deadline = new AbortController();
    await downloadWithRetry(fetcher, OK_URL, PUBLISHER, { signal: deadline.signal });
    expect(seen).toEqual([deadline.signal]);
  });

  it("waits on a real timer by default and ends the wait early on abort", async () => {
    vi.useFakeTimers();
    try {
      const f = scripted([status(503), ok]);
      const deadline = new AbortController();
      const pending = downloadWithRetry(f.fetcher, OK_URL, PUBLISHER, {
        signal: deadline.signal,
      }).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(500);
      expect(f.calls).toBe(1);
      deadline.abort();
      const error = await pending;
      expect((error as SourceError).kind).toBe("http_status");
      expect(f.calls).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
