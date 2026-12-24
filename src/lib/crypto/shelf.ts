// The shelf: finding a passkey's letters and showing their names
// (design.md, "The Efterhand passkey and the shelf").
//
//   passkey ── eval.second = SHELF_SALT ──► shelfPrf (32 bytes)
//     ├─ HKDF info "efterhand-shelf-token-v1" ─► shelfToken   (32 raw bytes)
//     └─ HKDF info "efterhand-shelf-name-v1"  ─► shelfNameKey (AES-256-GCM)
//
// Both HKDFs are SHA-256 with a salt of 32 zero bytes and give 32 bytes.
// The browser sends `shelfToken`; the server stores only SHA-256 of it.
// `shelfPrf` and `shelfNameKey` never leave the browser.
//
// The name on the shelf:
//
//   plaintext  = uint16be(len) ‖ UTF-8(name) ‖ zero padding, 256 bytes in all
//   ciphertext = AES-256-GCM(key = shelfNameKey, iv = random 12 bytes,
//                            aad = UTF-8(letterId), pt = plaintext)
//
// The ciphertext (256 bytes plus the 16-byte tag) is always 272 bytes. The
// nonce is NOT prepended: it is returned and stored on its own, as the
// `letter_shelf` table keeps `name_nonce` (12 bytes) and `name_ciphertext`
// (272 bytes) in separate columns (design.md, "Migration").
//
// Every error here carries a fixed string. None ever includes key, PRF,
// token or name bytes.
//
// WebCrypto only, browser-safe: no `node:` import, nothing from src/lib/db.

import { toArrayBufferView } from "./bytes";

/**
 * Frozen from the first release (design.md). Changing one loses every shelf.
 * Exported so frozen-labels.test.ts can check the bytes.
 */
export const SHELF_SALT_LABEL = "efterhand-shelf-salt-v1";
export const INFO_SHELF_TOKEN = "efterhand-shelf-token-v1";
export const INFO_SHELF_NAME = "efterhand-shelf-name-v1";

/** SHA-256 of UTF-8 `SHELF_SALT_LABEL`, as hex. shelf.test.ts recomputes it. */
export const SHELF_SALT_HEX =
  "a0ba0ee1e7dc6e8b9a7e6a8dc4e2929e8982b6d7e3315ab144b6c098f71d4bda";

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** The PRF salt that finds the shelf: SHA-256("efterhand-shelf-salt-v1"). */
export const SHELF_SALT: Uint8Array<ArrayBuffer> = fromHex(SHELF_SALT_HEX);

const SHELF_PRF_BYTES = 32;
const HKDF_SALT = new Uint8Array(32); // 32 zero bytes
const NAME_PLAINTEXT_BYTES = 256;
const NAME_LENGTH_FIELD_BYTES = 2;
/** The most UTF-8 bytes a name can have and still fit. */
export const SHELF_NAME_MAX_BYTES = NAME_PLAINTEXT_BYTES - NAME_LENGTH_FIELD_BYTES;
export const SHELF_NAME_NONCE_BYTES = 12;
export const SHELF_NAME_CIPHERTEXT_BYTES = NAME_PLAINTEXT_BYTES + 16;

const utf8Encode = new TextEncoder();
const utf8Decode = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Why a shelf operation was refused. Only the kind, never a value. */
export type ShelfErrorKind =
  | "invalid_prf"
  | "invalid_name"
  | "invalid_input"
  | "tampered"
  | "invalid_plaintext";

const MESSAGES: Record<ShelfErrorKind, string> = {
  invalid_prf: "shelf PRF output must be 32 bytes",
  invalid_name: "name does not fit on the shelf",
  invalid_input: "shelf name nonce or ciphertext has the wrong length",
  tampered: "shelf name failed authentication",
  invalid_plaintext: "shelf name plaintext is malformed",
};

/** A shelf failure. `message` is a fixed string for its `kind`. */
export class ShelfError extends Error {
  readonly kind: ShelfErrorKind;
  constructor(kind: ShelfErrorKind) {
    super(MESSAGES[kind]);
    this.name = "ShelfError";
    this.kind = kind;
  }
}

/** One encrypted shelf name, as stored in `letter_shelf`. */
export interface ShelfName {
  /** The 12-byte AES-GCM nonce (`name_nonce`). */
  nonce: Uint8Array<ArrayBuffer>;
  /** 256 bytes of ciphertext and the 16-byte tag (`name_ciphertext`). */
  ciphertext: Uint8Array<ArrayBuffer>;
}

async function hkdfBase(shelfPrf: Uint8Array): Promise<CryptoKey> {
  if (!(shelfPrf instanceof Uint8Array) || shelfPrf.length !== SHELF_PRF_BYTES) {
    throw new ShelfError("invalid_prf");
  }
  return globalThis.crypto.subtle.importKey(
    "raw",
    toArrayBufferView(shelfPrf),
    "HKDF",
    false,
    ["deriveBits", "deriveKey"],
  );
}

function hkdfParams(info: string): HkdfParams {
  return {
    name: "HKDF",
    hash: "SHA-256",
    salt: HKDF_SALT,
    info: utf8Encode.encode(info),
  };
}

/** The shelf token: 32 raw bytes, sent to the server to list the shelf. */
export async function deriveShelfToken(
  shelfPrf: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const base = await hkdfBase(shelfPrf);
  const bits = await globalThis.crypto.subtle.deriveBits(
    hkdfParams(INFO_SHELF_TOKEN),
    base,
    256,
  );
  return new Uint8Array(bits);
}

/** The shelf name key: a non-extractable AES-256-GCM CryptoKey. */
export async function deriveShelfNameKey(
  shelfPrf: Uint8Array,
): Promise<CryptoKey> {
  const base = await hkdfBase(shelfPrf);
  return globalThis.crypto.subtle.deriveKey(
    hkdfParams(INFO_SHELF_NAME),
    base,
    { name: "AES-GCM", length: 256 },
    false, // non-extractable
    ["encrypt", "decrypt"],
  );
}

/** True when `s` has no lone surrogate, so UTF-8 encoding is lossless. */
function isWellFormed(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return false;
    }
  }
  return true;
}

/**
 * Encrypt a letter's name for the shelf. The name must be non-empty, have no
 * lone surrogates and be at most 254 UTF-8 bytes. The 1 to 60 code point rule
 * belongs to the sealed payload (format 3); 60 code points always fit here.
 */
export async function encryptShelfName(
  nameKey: CryptoKey,
  letterId: string,
  name: string,
): Promise<ShelfName> {
  if (typeof name !== "string" || name.length === 0 || !isWellFormed(name)) {
    throw new ShelfError("invalid_name");
  }
  const nameBytes = utf8Encode.encode(name);
  if (nameBytes.length > SHELF_NAME_MAX_BYTES) {
    throw new ShelfError("invalid_name");
  }
  const plaintext = new Uint8Array(NAME_PLAINTEXT_BYTES);
  plaintext[0] = nameBytes.length >> 8;
  plaintext[1] = nameBytes.length & 0xff;
  plaintext.set(nameBytes, NAME_LENGTH_FIELD_BYTES);

  const nonce = new Uint8Array(SHELF_NAME_NONCE_BYTES);
  globalThis.crypto.getRandomValues(nonce);
  const ct = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: utf8Encode.encode(letterId) },
    nameKey,
    plaintext,
  );
  plaintext.fill(0);
  return { nonce, ciphertext: new Uint8Array(ct) };
}

/**
 * Decrypt a shelf name. Throws `ShelfError` when the lengths are wrong, the
 * GCM tag fails (wrong key, wrong letter ID, changed bytes), or the
 * plaintext has a bad length field, non-zero padding or invalid UTF-8.
 */
export async function decryptShelfName(
  nameKey: CryptoKey,
  letterId: string,
  sealed: ShelfName,
): Promise<string> {
  if (
    sealed.nonce.length !== SHELF_NAME_NONCE_BYTES ||
    sealed.ciphertext.length !== SHELF_NAME_CIPHERTEXT_BYTES
  ) {
    throw new ShelfError("invalid_input");
  }
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(
      await globalThis.crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: toArrayBufferView(sealed.nonce),
          additionalData: utf8Encode.encode(letterId),
        },
        nameKey,
        toArrayBufferView(sealed.ciphertext),
      ),
    );
  } catch {
    throw new ShelfError("tampered");
  }
  try {
    const len = (plain[0] << 8) | plain[1];
    if (len === 0 || len > SHELF_NAME_MAX_BYTES) {
      throw new ShelfError("invalid_plaintext");
    }
    const end = NAME_LENGTH_FIELD_BYTES + len;
    for (let i = end; i < plain.length; i++) {
      if (plain[i] !== 0) throw new ShelfError("invalid_plaintext");
    }
    try {
      return utf8Decode.decode(plain.subarray(NAME_LENGTH_FIELD_BYTES, end));
    } catch {
      throw new ShelfError("invalid_plaintext");
    }
  } finally {
    plain.fill(0);
  }
}
