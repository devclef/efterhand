/**
 * Byte helpers shared by the browser crypto modules. Browser-only, like the rest
 * of `lib/crypto`. These helpers hold no key material and do no cryptography of
 * their own; they only copy, join, clear and compare bytes.
 */

/**
 * Copy bytes into a fresh `ArrayBuffer`-backed `Uint8Array`. WebCrypto's
 * typings require a `BufferSource` whose buffer is an `ArrayBuffer` (not a
 * possibly-shared `ArrayBufferLike`), so copying guarantees the right backing
 * store regardless of where the input came from.
 */
export function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(bytes.length);
  out.set(bytes);
  return out;
}

/**
 * Concatenate byte arrays into one fresh `ArrayBuffer`-backed Uint8Array. Used
 * to build HKDF input keying material (`ikm = a ‖ b`) and AAD. The inputs are
 * not mutated.
 */
export function concatBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/** Best-effort zero of sensitive bytes before they go out of scope. */
export function zero(bytes: Uint8Array): void {
  bytes.fill(0);
}

/**
 * Constant-time equality of two byte arrays of any length. A length mismatch
 * returns false; otherwise the loop always runs over every byte.
 */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}
