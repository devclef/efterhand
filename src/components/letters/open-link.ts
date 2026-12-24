// Open a letter: turn what the reader pasted or typed into a letter link.
//
// Accepts a full letter link on this site (`<origin>/l/<id>`), the same link
// with a backup key fragment (`#k=<key>`), or a bare letter ID. The letter ID
// format is the one the `/l/[id]` route checks (`isLetterId`).
//
// The only allowed host is the page's own origin, passed in by the caller
// (from `window.location.origin`), so no host name is written here. The key
// only ever goes after `#` in the returned href, which browsers never send to
// the server.
//
// Pure and browser-safe. Imports nothing from lib/letter-store or lib/crypto.

import { readKeyFragment } from "@/lib/cards/fragment";
import { isLetterId } from "@/lib/seal-format";

export type ParsedLetterInput =
  | { ok: true; href: string }
  | { ok: false; reason: "not-a-link" | "other-host" };

const LETTER_PATH = /^\/l\/([^/]+)$/;

function hrefFor(id: string, key: string | null): string {
  const path = `/l/${id}`;
  return key === null ? path : `${path}#k=${encodeURIComponent(key)}`;
}

/**
 * Read a letter link or bare letter ID. Returns the in-site href to open, or
 * why the input was refused.
 */
export function parseLetterInput(input: string, pageOrigin: string): ParsedLetterInput {
  const text = input.trim();
  if (text === "") return { ok: false, reason: "not-a-link" };

  if (isLetterId(text)) return { ok: true, href: hrefFor(text, null) };

  let url: URL;
  let page: URL;
  try {
    url = new URL(text);
    page = new URL(pageOrigin);
  } catch {
    return { ok: false, reason: "not-a-link" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "not-a-link" };
  }

  const match = LETTER_PATH.exec(url.pathname);
  if (match === null || !isLetterId(match[1])) {
    return { ok: false, reason: "not-a-link" };
  }
  if (url.origin !== page.origin) return { ok: false, reason: "other-host" };

  return { ok: true, href: hrefFor(match[1], readKeyFragment(url.hash)) };
}
