import { describe, expect, it, vi } from "vitest";

import { loadShelf, type LoadShelfDeps } from "./load-shelf";
import type { ShelfEntry, ShelfResponse } from "./shelf-api";

// src/components loads the crypto library only through import() (see
// reveal/import-boundary.test.ts), tests included.
const { decryptShelfName, encryptShelfName, openShelf } = await import("@/lib/crypto");
const { createFakeAuthenticator } = await import(
  "@/lib/crypto/testing/fake-authenticator"
);

const RP_ID = "localhost";
const NOW = "2026-12-26T10:00:00.000Z";
const IDS = ["AAECAwQFBgcICQoLDA0ODw", "AQECAwQFBgcICQoLDA0ODw"];

const crypto = { openShelf, decryptShelfName };

/** An entry whose name is encrypted by the passkey the fake stands for. */
async function entry(letterId: string, name: string): Promise<ShelfEntry> {
  const shelf = await openShelf(createFakeAuthenticator(), { rpId: RP_ID });
  if (!shelf.ok) throw new Error("setup");
  const sealed = await encryptShelfName(shelf.shelfNameKey, letterId, name);
  return {
    letterId,
    sealedAt: "2026-12-25T10:00:00.000Z",
    opensAt: "2027-12-25T00:00:00.000Z",
    wax: "blue",
    envelopeHash: "b".repeat(64),
    nameNonce: sealed.nonce,
    nameCiphertext: sealed.ciphertext,
  };
}

function setup(response: ShelfResponse, patch: Partial<LoadShelfDeps> = {}) {
  const requestShelf = vi.fn<LoadShelfDeps["requestShelf"]>(async () => response);
  const port = createFakeAuthenticator();
  const deps: LoadShelfDeps = {
    crypto,
    port,
    requestShelf,
    rpId: RP_ID,
    browserTimeZone: "UTC",
    ...patch,
  };
  return { deps, port, requestShelf };
}

const isZeroed = (token: Uint8Array) => token.every((byte) => byte === 0);

describe("loadShelf", () => {
  it("returns the letters with their names, in the server's order", async () => {
    const letters = [await entry(IDS[0], "About Dad"), await entry(IDS[1], "Turning 40")];
    const { deps, port } = setup({ ok: true, now: NOW, letters });
    const result = await loadShelf(deps);
    expect(result).toEqual({
      kind: "open",
      now: NOW,
      letters: [
        expect.objectContaining({ letterId: IDS[0], name: "About Dad" }),
        expect.objectContaining({ letterId: IDS[1], name: "Turning 40" }),
      ],
    });
    expect(port.calls).toHaveLength(1);
  });

  it("returns nothing but what the page shows", async () => {
    const { deps } = setup({ ok: true, now: NOW, letters: [await entry(IDS[0], "About Dad")] });
    const result = await loadShelf(deps);
    if (result.kind !== "open") throw new Error("not open");
    expect(Object.keys(result).sort()).toEqual(["kind", "letters", "now"]);
    expect(Object.keys(result.letters[0]).sort()).toEqual([
      "envelopeHash",
      "letterId",
      "name",
      "opensAt",
      "sealedAt",
      "wax",
    ]);
  });

  it("starts the prompt in the same tick as the press", async () => {
    const { deps, port } = setup({ ok: true, now: NOW, letters: [] });
    const pending = loadShelf(deps);
    expect(port.calls).toHaveLength(1);
    await pending;
  });

  it("gives a name that can't be decrypted its sealing day, and keeps the rest", async () => {
    const broken = await entry(IDS[0], "About Dad");
    broken.nameCiphertext[0] ^= 1;
    const letters = [broken, await entry(IDS[1], "Turning 40")];
    const { deps } = setup({ ok: true, now: NOW, letters });
    const result = await loadShelf(deps);
    if (result.kind !== "open") throw new Error("not open");
    expect(result.letters.map((letter) => letter.name)).toEqual([
      "Letter of 25 December 2026",
      "Turning 40",
    ]);
  });

  it("says empty for a passkey with no letters", async () => {
    const { deps } = setup({ ok: true, now: NOW, letters: [] });
    expect(await loadShelf(deps)).toEqual({ kind: "empty" });
  });

  it("sends the real token once, then clears it, whatever the answer", async () => {
    const answers: Array<() => Promise<ShelfResponse>> = [
      async () => ({ ok: true, now: NOW, letters: [] }),
      async () => ({ ok: false }),
      async () => {
        throw new Error("offline");
      },
    ];
    const kinds: string[] = [];
    for (const answer of answers) {
      const seen: Array<{ token: Uint8Array; wasZero: boolean }> = [];
      const { deps } = setup(
        { ok: false },
        {
          requestShelf: (token) => {
            seen.push({ token, wasZero: isZeroed(token) });
            return answer();
          },
        },
      );
      kinds.push((await loadShelf(deps)).kind);
      expect(seen).toHaveLength(1);
      expect(seen[0].token).toHaveLength(32);
      expect(seen[0].wasZero).toBe(false);
      expect(isZeroed(seen[0].token)).toBe(true);
    }
    expect(kinds).toEqual(["empty", "failed", "failed"]);
  });

  it.each([
    ["cancelled", createFakeAuthenticator({ failure: "cancel_get" })],
    ["failed", createFakeAuthenticator({ failure: "error_get" })],
    ["unsupported", createFakeAuthenticator({ available: false })],
    ["no_prf", createFakeAuthenticator({ getPrf: "none" })],
  ])("returns %s without a request", async (kind, port) => {
    const { deps, requestShelf } = setup({ ok: false }, { port });
    expect(await loadShelf(deps)).toEqual({ kind });
    expect(requestShelf).not.toHaveBeenCalled();
  });
});
