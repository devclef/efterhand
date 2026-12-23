// Download for the data-source adapters (04-real-figures).
//
// This is the one place that applies R2: it refuses a host outside the allowed
// set before sending, re-checks the final URL's host after redirects, and maps
// every HTTP and transport outcome onto a SourceError with a fixed, neutral
// message.
//
// The real downloader sends one header, `User-Agent: <brand> figures fetch`,
// with an optional ` (+<contact>)` that the caller passes in (the Fetch_Job
// entry reads FIGURES_CONTACT; this module reads no environment variable). It
// sends no credential or cookie and never logs. It reads the body as a stream
// and stops at MAX_BODY_BYTES (20 MB), refusing early when Content-Length is
// already over. It takes an outside AbortSignal (a series deadline) on top of
// its own per-download timeout. `downloadWithRetry` retries transport errors,
// timeouts, 5xx and 429 a fixed number of times with exponential backoff, and
// never past the deadline.
//
// Nothing outside src/lib/sources imports this folder (enforced by
// boundary.test.ts, R6.7).

import { BRAND } from "@/lib/brand";

import { SourceError, type SourcePublisher } from "./errors";
import type { FetchInit, FetchResult, Fetcher } from "./types";

// Re-exported so callers can take the download types from this module too.
export type { FetchInit, FetchResult, Fetcher } from "./types";

/** The only hosts a download may reach, before and after redirects (R2.5). */
export const ALLOWED_HOSTS = ["www.eia.gov", "energy.ec.europa.eu"] as const;

/**
 * How long a single download may run before it is abandoned. The Fetch_Job
 * (spec 08, R20.6) uses this same 30 s limit, and it is the default here.
 * `fetch-job.ts` re-exports it.
 */
export const FETCH_TIMEOUT_MS = 30_000;

/** The largest body we will read. Anything larger is treated as unreadable. */
export const MAX_BODY_BYTES = 20 * 1024 * 1024;

/** How many times `downloadWithRetry` tries one URL, the first try included. */
export const RETRY_ATTEMPTS = 3;

/** The wait before the second try. Each later wait doubles. */
export const RETRY_BASE_DELAY_MS = 1_000;

/** True when `host` is one of the allowed publisher hosts. */
function isAllowedHost(host: string): boolean {
  return (ALLOWED_HOSTS as readonly string[]).includes(host);
}

/**
 * The User-Agent the real downloader sends. A contact is appended as
 * ` (+<contact>)` only when it is a non-empty single line; anything with a
 * control character (a header-injection attempt) is dropped.
 */
export function userAgent(contact?: string): string {
  const base = `${BRAND.name} figures fetch`;
  const trimmed = contact?.trim() ?? "";
  if (trimmed === "" || /[\u0000-\u001f\u007f]/.test(trimmed)) return base;
  return `${base} (+${trimmed})`;
}

/**
 * Thrown by the real downloader when a body passes MAX_BODY_BYTES. `download`
 * maps it to `unreadable_file`. It carries the final URL so the host check
 * still runs first.
 */
export class BodyTooLargeError extends Error {
  constructor(readonly url: string) {
    super("body too large");
    this.name = "BodyTooLargeError";
  }
}

/** Options for {@link createFetcher}. */
export interface FetcherOptions {
  /** A contact (an address or URL) to name in the User-Agent. */
  contact?: string;
  /** The per-download timeout. Defaults to FETCH_TIMEOUT_MS. */
  timeoutMs?: number;
}

/**
 * Build the real downloader: global `fetch`, following redirects, with a
 * per-download timeout that also covers reading the body. An outside signal in
 * `init.signal` aborts the request too. Tests pass their own `Fetcher` instead
 * (R2.6); the suite only drives this one with a stubbed global `fetch`.
 */
export function createFetcher(options: FetcherOptions = {}): Fetcher {
  const ua = userAgent(options.contact);
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  return async (url: string, init?: FetchInit): Promise<FetchResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const outside = init?.signal;
    const onOutsideAbort = () => controller.abort();
    if (outside?.aborted) controller.abort();
    else outside?.addEventListener("abort", onOutsideAbort, { once: true });
    try {
      const response = await fetch(url, {
        redirect: "follow",
        credentials: "omit",
        headers: { "User-Agent": ua },
        signal: controller.signal,
      });

      const declared = response.headers.get("content-length");
      if (
        declared !== null &&
        /^\d+$/.test(declared.trim()) &&
        Number(declared.trim()) > MAX_BODY_BYTES
      ) {
        await response.body?.cancel().catch(() => undefined);
        controller.abort();
        throw new BodyTooLargeError(response.url);
      }

      const chunks: Uint8Array[] = [];
      let total = 0;
      const reader = response.body?.getReader();
      if (reader !== undefined) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_BODY_BYTES) {
            await reader.cancel().catch(() => undefined);
            controller.abort();
            throw new BodyTooLargeError(response.url);
          }
          chunks.push(value);
        }
      }

      const body = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { status: response.status, url: response.url, body };
    } finally {
      clearTimeout(timer);
      outside?.removeEventListener("abort", onOutsideAbort);
    }
  };
}

/** The real downloader with no contact and the default 30 s timeout. */
export const defaultFetcher: Fetcher = createFetcher();

/** The host of a URL, or null if it cannot be parsed. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/**
 * Download one URL for a publisher, applying R2 exactly.
 *
 * - The requested URL's host must be in `ALLOWED_HOSTS`, checked before the
 *   fetcher is called; otherwise `wrong_host`.
 * - After the fetcher returns, the final URL's host must also be allowed
 *   (redirects can move it); otherwise `wrong_host`.
 * - `401`, `403`, `407` -> `auth_required` (message names publisher and status).
 * - Any other non-2xx -> `http_status`.
 * - The fetcher throwing (network error, timeout, outside abort) -> `network`
 *   (message names publisher and URL, never the underlying library's message).
 * - A zero-byte body -> `empty_body`.
 * - A body over 20 MB, whether counted while streaming or announced by
 *   Content-Length -> `unreadable_file`.
 *
 * `init.signal` is handed to the fetcher. On success it returns the raw bytes
 * with the final URL and status.
 */
export async function download(
  fetcher: Fetcher,
  url: string,
  publisher: SourcePublisher,
  init?: FetchInit,
): Promise<FetchResult> {
  const requestHost = hostOf(url);
  if (requestHost === null || !isAllowedHost(requestHost)) {
    throw new SourceError(publisher, "wrong_host", { url });
  }

  let result: FetchResult;
  try {
    result = await fetcher(url, init);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      const tooLargeHost = hostOf(error.url);
      if (tooLargeHost === null || !isAllowedHost(tooLargeHost)) {
        throw new SourceError(publisher, "wrong_host", { url: error.url });
      }
      throw new SourceError(publisher, "unreadable_file", { url: error.url });
    }
    // The underlying message may carry a host, path or library detail we do not
    // want in a neutral error, so it is deliberately discarded.
    throw new SourceError(publisher, "network", { url });
  }

  const finalHost = hostOf(result.url);
  if (finalHost === null || !isAllowedHost(finalHost)) {
    throw new SourceError(publisher, "wrong_host", { url: result.url });
  }

  if (
    result.status === 401 ||
    result.status === 403 ||
    result.status === 407
  ) {
    throw new SourceError(publisher, "auth_required", {
      url: result.url,
      status: result.status,
    });
  }

  if (result.status < 200 || result.status >= 300) {
    throw new SourceError(publisher, "http_status", {
      url: result.url,
      status: result.status,
    });
  }

  if (result.body.byteLength === 0) {
    throw new SourceError(publisher, "empty_body", { url: result.url });
  }

  if (result.body.byteLength > MAX_BODY_BYTES) {
    throw new SourceError(publisher, "unreadable_file", { url: result.url });
  }

  return result;
}

/**
 * True for a failure worth another try: a transport error or timeout
 * (`network`), a 5xx, or 429. Never `wrong_host`, `auth_required`, another
 * 4xx, or anything about the body.
 */
export function isRetryable(error: unknown): boolean {
  if (!(error instanceof SourceError)) return false;
  if (error.kind === "network") return true;
  if (error.kind !== "http_status") return false;
  const status = error.detail.status;
  return status !== undefined && (status === 429 || status >= 500);
}

/** Options for {@link downloadWithRetry}. */
export interface RetryOptions {
  /** The series deadline. Once it fires, no new try starts. */
  signal?: AbortSignal;
  /** The deadline as epoch ms. No wait is started that would end past it. */
  deadline?: number;
  /** Tries in total, the first included. Defaults to RETRY_ATTEMPTS. */
  attempts?: number;
  /** The first wait. Defaults to RETRY_BASE_DELAY_MS; each later wait doubles. */
  baseDelayMs?: number;
  /** Waits `ms`. Injected by tests. Defaults to a timer that ends early on abort. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** The clock, epoch ms. Injected by tests. Defaults to Date.now. */
  now?: () => number;
}

/** A timer wait that resolves early when `signal` fires. */
function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

/**
 * {@link download} with retries. It tries up to `attempts` times, waiting
 * `baseDelayMs`, then twice that, and so on between tries. Only failures that
 * {@link isRetryable} accepts are tried again. It stops, throwing the last
 * error, once the deadline signal has fired or when the next wait would end at
 * or past `deadline`.
 */
export async function downloadWithRetry(
  fetcher: Fetcher,
  url: string,
  publisher: SourcePublisher,
  options: RetryOptions = {},
): Promise<FetchResult> {
  const attempts = Math.max(1, options.attempts ?? RETRY_ATTEMPTS);
  const baseDelayMs = options.baseDelayMs ?? RETRY_BASE_DELAY_MS;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const { signal, deadline } = options;

  for (let attempt = 1; ; attempt += 1) {
    if (signal?.aborted) throw new SourceError(publisher, "network", { url });
    try {
      return await download(fetcher, url, publisher, { signal });
    } catch (error) {
      if (attempt >= attempts || !isRetryable(error)) throw error;
      if (signal?.aborted) throw error;
      const delay = baseDelayMs * 2 ** (attempt - 1);
      if (deadline !== undefined && now() + delay >= deadline) throw error;
      await sleep(delay, signal);
      if (signal?.aborted) throw error;
    }
  }
}

/**
 * How an adapter downloads when the Fetch_Job runs it: the series deadline
 * signal and time, and optional retry settings (tests inject `sleep`). The same
 * fields as {@link RetryOptions}.
 */
export type DownloadContext = RetryOptions;

/**
 * One download for an adapter. With a context (the Fetch_Job passes one) it is
 * {@link downloadWithRetry} under the series deadline. Without one (runPrefetch)
 * it is a single {@link download}, as before. Only the download is retried;
 * whatever the caller does with the bytes afterwards is not.
 */
export function downloadFor(
  fetcher: Fetcher,
  url: string,
  publisher: SourcePublisher,
  context?: DownloadContext,
): Promise<FetchResult> {
  if (context === undefined) return download(fetcher, url, publisher);
  return downloadWithRetry(fetcher, url, publisher, context);
}
