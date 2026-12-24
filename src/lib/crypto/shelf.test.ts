import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decryptShelfName,
  deriveShelfNameKey,
  deriveShelfToken,
  encryptShelfName,
  SHELF_SALT,
  SHELF_SALT_HEX,
  SHELF_SALT_LABEL,
  ShelfError,
} from "./shelf";

// Known-answer vectors for the shelf (design.md, "The Efterhand passkey and
// the shelf"). The expected values were computed once with node:crypto
// (createHash, hkdfSync, aes-256-gcm) and are committed here, so a change to
// a label, the HKDF salt, the padding or the AAD fails this test.

const hex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)));
const seq = (length: number, start: number): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(Array.from({ length }, (_, i) => start + i));

/** Fixed, non-secret test inputs. */
const SHELF_PRF = seq(32, 0x40); // 40 41 ... 5f
const NONCE = seq(12, 0x70); // 70 71 ... 7b
const LETTER_ID = "AAECAwQFBgcICQoLDA0ODw"; // base64url of 00 01 ... 0f
const NAME = "Winter, 2027";

const EXPECTED_TOKEN =
  "3f453468ede40ff10b10d5c52fe8030eaa39b8c6ca35803db398572acbdbb759";
const EXPECTED_NAME_CIPHERTEXT =
  "bc36e3a8b1763ea0956e57799ad769400755e5a1560b2a19b18cf14ab7edbab9" +
  "81b582ae439c9b7591938ca11426f9418f642c6b9bb1abe140e8628e14dbaa9b" +
  "f0b99807f67f947299ff092fd3e3ced99a915494c25e339680555f3dbe304362" +
  "8c76177278794d5ab5c5f5cb6d992cbaed37888fe6789732e32621910cd764ba" +
  "28ee2db147f78291e50cd18302c8bbb752f7764e5c85477a2fcba6c3396eaf4c" +
  "498e3b5b4f688a22fe3165bacc023a5ab1f9c69881b1e5e6ae46bf240aa588f6" +
  "00f7435bf2dae1dad13d5198327625618e605884d5f7765da6b308c227340fcf" +
  "6facc3d9dcab74759f481b93c490f69ce01d8938b0c78df57381a26df783c2ea" +
  "7e2211ba2532a73301f789fb5dc787c2";

/** Make the next getRandomValues call fill in `nonce`. */
function fixNextNonce(nonce: Uint8Array): void {
  const real = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementationOnce(
    <T extends ArrayBufferView | null>(array: T): T => {
      if (array instanceof Uint8Array && array.length === nonce.length) {
        array.set(nonce);
        return array;
      }
      return real(array as never) as T;
    },
  );
}

/** Encrypt with AES-GCM under raw key bytes, for hand-built plaintexts. */
async function rawEncrypt(
  nameKey: CryptoKey,
  plaintext: Uint8Array<ArrayBuffer>,
): Promise<{ nonce: Uint8Array<ArrayBuffer>; ciphertext: Uint8Array<ArrayBuffer> }> {
  const nonce = seq(12, 1);
  const ct = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(LETTER_ID) },
    nameKey,
    plaintext,
  );
  return { nonce, ciphertext: new Uint8Array(ct) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SHELF_SALT", () => {
  it("is SHA-256 of UTF-8 'efterhand-shelf-salt-v1'", async () => {
    const digest = new Uint8Array(
      await globalThis.crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode("efterhand-shelf-salt-v1"),
      ),
    );
    expect(SHELF_SALT_LABEL).toBe("efterhand-shelf-salt-v1");
    expect(hex(digest)).toBe(SHELF_SALT_HEX);
    expect(SHELF_SALT.length).toBe(32);
    expect(hex(SHELF_SALT)).toBe(
      "a0ba0ee1e7dc6e8b9a7e6a8dc4e2929e8982b6d7e3315ab144b6c098f71d4bda",
    );
  });
});

describe("deriveShelfToken", () => {
  it("matches the known-answer token", async () => {
    const token = await deriveShelfToken(SHELF_PRF);
    expect(token.length).toBe(32);
    expect(hex(token)).toBe(EXPECTED_TOKEN);
  });

  it("gives another token for another passkey's shelf PRF", async () => {
    const other = await deriveShelfToken(seq(32, 0x41));
    expect(hex(other)).not.toBe(EXPECTED_TOKEN);
  });

  it("refuses a PRF output that is not 32 bytes, without its bytes", async () => {
    const short = seq(31, 0x40);
    await expect(deriveShelfToken(short)).rejects.toThrow(ShelfError);
    await deriveShelfToken(short).catch((e: Error) => {
      expect(e.message).toBe("shelf PRF output must be 32 bytes");
      expect(e.message).not.toContain(hex(short).slice(0, 8));
    });
  });
});

describe("deriveShelfNameKey", () => {
  it("is a non-extractable AES-256-GCM key", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    expect(key.extractable).toBe(false);
    expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
    await expect(globalThis.crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });
});

describe("encryptShelfName", () => {
  it("matches the known-answer ciphertext with a fixed nonce", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    fixNextNonce(NONCE);
    const sealed = await encryptShelfName(key, LETTER_ID, NAME);
    expect(hex(sealed.nonce)).toBe(hex(NONCE));
    expect(sealed.ciphertext.length).toBe(272);
    expect(hex(sealed.ciphertext)).toBe(EXPECTED_NAME_CIPHERTEXT);
    expect(await decryptShelfName(key, LETTER_ID, sealed)).toBe(NAME);
  });

  it("decrypts the committed vector", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const name = await decryptShelfName(key, LETTER_ID, {
      nonce: NONCE,
      ciphertext: fromHex(EXPECTED_NAME_CIPHERTEXT),
    });
    expect(name).toBe(NAME);
  });

  it.each([
    ["1 code point", "a"],
    ["60 code points", "x".repeat(60)],
    ["60 four-byte characters", "\u{1F33F}".repeat(60)],
    ["mixed four-byte characters", "Spring \u{1F338}\u{1F30A} 2028"],
  ])("%s gives 272 bytes and round-trips", async (_label, name) => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const sealed = await encryptShelfName(key, LETTER_ID, name);
    expect(sealed.nonce.length).toBe(12);
    expect(sealed.ciphertext.length).toBe(272);
    expect(await decryptShelfName(key, LETTER_ID, sealed)).toBe(name);
  });

  it("uses a fresh nonce each time", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const a = await encryptShelfName(key, LETTER_ID, NAME);
    const b = await encryptShelfName(key, LETTER_ID, NAME);
    expect(hex(a.nonce)).not.toBe(hex(b.nonce));
    expect(hex(a.ciphertext)).not.toBe(hex(b.ciphertext));
  });

  it.each([
    ["empty", ""],
    ["255 bytes", "x".repeat(255)],
    ["a lone surrogate", "a\uD800b"],
  ])("refuses a name that does not fit: %s", async (_label, name) => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    await expect(encryptShelfName(key, LETTER_ID, name)).rejects.toMatchObject({
      kind: "invalid_name",
      message: "name does not fit on the shelf",
    });
  });

  it("accepts exactly 254 bytes", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const name = "y".repeat(254);
    const sealed = await encryptShelfName(key, LETTER_ID, name);
    expect(await decryptShelfName(key, LETTER_ID, sealed)).toBe(name);
  });
});

describe("decryptShelfName failures", () => {
  it("fails for a wrong letter ID", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const sealed = await encryptShelfName(key, LETTER_ID, NAME);
    await expect(
      decryptShelfName(key, "AAECAwQFBgcICQoLDA0OEA", sealed),
    ).rejects.toMatchObject({ kind: "tampered" });
  });

  it("fails for another passkey's name key", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const other = await deriveShelfNameKey(seq(32, 0x41));
    const sealed = await encryptShelfName(key, LETTER_ID, NAME);
    await expect(decryptShelfName(other, LETTER_ID, sealed)).rejects.toMatchObject({
      kind: "tampered",
    });
  });

  it.each([0, 100, 255, 271])("fails when ciphertext byte %i is flipped", async (i) => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const sealed = await encryptShelfName(key, LETTER_ID, NAME);
    const ciphertext = sealed.ciphertext.slice();
    ciphertext[i] ^= 0x01;
    await expect(
      decryptShelfName(key, LETTER_ID, { nonce: sealed.nonce, ciphertext }),
    ).rejects.toMatchObject({ kind: "tampered" });
  });

  it("fails when a nonce byte is flipped", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const sealed = await encryptShelfName(key, LETTER_ID, NAME);
    const nonce = sealed.nonce.slice();
    nonce[0] ^= 0x80;
    await expect(
      decryptShelfName(key, LETTER_ID, { nonce, ciphertext: sealed.ciphertext }),
    ).rejects.toMatchObject({ kind: "tampered" });
  });

  it("refuses wrong lengths before decrypting", async () => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const sealed = await encryptShelfName(key, LETTER_ID, NAME);
    await expect(
      decryptShelfName(key, LETTER_ID, {
        nonce: sealed.nonce,
        ciphertext: sealed.ciphertext.slice(0, 271),
      }),
    ).rejects.toMatchObject({ kind: "invalid_input" });
    await expect(
      decryptShelfName(key, LETTER_ID, {
        nonce: sealed.nonce.slice(0, 11),
        ciphertext: sealed.ciphertext,
      }),
    ).rejects.toMatchObject({ kind: "invalid_input" });
  });

  function plaintext(len: number, body: number[], tail: number[] = []) {
    const p = new Uint8Array(256);
    p[0] = len >> 8;
    p[1] = len & 0xff;
    p.set(body, 2);
    p.set(tail, 2 + body.length);
    return p;
  }

  it.each([
    ["a zero length", plaintext(0, [])],
    ["a length of 255", plaintext(255, [0x61])],
    ["a length of 65535", plaintext(0xffff, [0x61])],
    ["non-zero padding", plaintext(1, [0x61], [0, 0, 1])],
    ["a last padding byte set", (() => { const p = plaintext(1, [0x61]); p[255] = 1; return p; })()],
    ["invalid UTF-8", plaintext(2, [0xc3, 0x28])],
  ])("refuses %s", async (_label, p) => {
    const key = await deriveShelfNameKey(SHELF_PRF);
    const sealed = await rawEncrypt(key, p);
    await expect(decryptShelfName(key, LETTER_ID, sealed)).rejects.toMatchObject({
      kind: "invalid_plaintext",
      message: "shelf name plaintext is malformed",
    });
  });
});
