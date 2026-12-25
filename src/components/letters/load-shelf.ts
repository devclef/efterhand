// Your letters, from the press to the list: one passkey prompt, one request,
// then each name decrypted in the browser (spec 22, Requirement 7).
//
// Kept apart from React, with everything it needs passed in. The token, the
// name key and the encrypted names stay inside this call. The result holds only
// what the page shows, and nothing is stored or logged.

import type { CryptoModule } from "@/components/live/crypto-module";
import type { WaxColour } from "@/lib/seal-format";

import { unnamedLetterText } from "./letter-words";
import type { ShelfEntry, ShelfResponse } from "./shelf-api";

/** A letter as Your letters shows it. */
export interface YourLetter {
  letterId: string;
  sealedAt: string;
  opensAt: string;
  wax: WaxColour;
  envelopeHash: string;
  /** The decrypted name, or "Letter of {sealing day}". */
  name: string;
}

export type LoadShelfResult =
  /** `now` is the server's time. It decides which letters are ready. */
  | { kind: "open"; now: string; letters: YourLetter[] }
  /** The passkey worked and has no letters. */
  | { kind: "empty" }
  | { kind: "failed" }
  | { kind: "cancelled" }
  /** The browser has no passkeys. No prompt was shown. */
  | { kind: "unsupported" }
  /** The passkey gave no PRF output, so it can't find a shelf. */
  | { kind: "no_prf" };

export interface LoadShelfDeps {
  crypto: Pick<CryptoModule, "openShelf" | "decryptShelfName">;
  port: Parameters<CryptoModule["openShelf"]>[0];
  requestShelf(token: Uint8Array): Promise<ShelfResponse>;
  rpId: string;
  browserTimeZone: string;
}

/**
 * Show one passkey prompt and return the letters on its shelf.
 *
 * `openShelf` is called before any `await`, so a click handler that calls this
 * function directly still counts as the user's press.
 */
export async function loadShelf(deps: LoadShelfDeps): Promise<LoadShelfResult> {
  const shelf = await deps.crypto.openShelf(deps.port, { rpId: deps.rpId });
  if (!shelf.ok) return { kind: shelf.reason };

  let response: ShelfResponse;
  try {
    response = await deps.requestShelf(shelf.shelfToken);
  } catch {
    return { kind: "failed" };
  } finally {
    shelf.shelfToken.fill(0);
  }
  if (!response.ok) return { kind: "failed" };
  if (response.letters.length === 0) return { kind: "empty" };

  const letters = await Promise.all(
    response.letters.map(async (entry): Promise<YourLetter> => ({
      letterId: entry.letterId,
      sealedAt: entry.sealedAt,
      opensAt: entry.opensAt,
      wax: entry.wax,
      envelopeHash: entry.envelopeHash,
      name: await nameOf(entry, shelf.shelfNameKey, deps),
    })),
  );
  return { kind: "open", now: response.now, letters };
}

/** The letter's name. One that can't be decrypted never fails the list. */
async function nameOf(
  entry: ShelfEntry,
  key: CryptoKey,
  deps: LoadShelfDeps,
): Promise<string> {
  try {
    return await deps.crypto.decryptShelfName(key, entry.letterId, {
      nonce: entry.nameNonce,
      ciphertext: entry.nameCiphertext,
    });
  } catch {
    return unnamedLetterText(entry, deps.browserTimeZone);
  }
}
