// Test-only helpers for seals that carry a wax colour and a shelf entry.
//
// The values are clearly fake fixed bytes, not real keys. Imported only by
// `*.test.ts` files.

import { encodeBase64url } from "@/lib/seal-format";

/** A fake 32-byte shelf token, every byte 0xa7. */
export const SHELF_TOKEN = new Uint8Array(32).fill(0xa7);
/** A fake 12-byte name nonce, every byte 0x0c. */
export const SHELF_NAME_NONCE = new Uint8Array(12).fill(0x0c);
/** A fake 272-byte name ciphertext, every byte 0x5e. */
export const SHELF_NAME_CIPHERTEXT = new Uint8Array(272).fill(0x5e);

/** The `shelf` member of a seal body, as the browser sends it. */
export function shelfBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    token: encodeBase64url(SHELF_TOKEN),
    nameNonce: encodeBase64url(SHELF_NAME_NONCE),
    nameCiphertext: encodeBase64url(SHELF_NAME_CIPHERTEXT),
    ...overrides,
  };
}

const BACKUP_WRAP = {
  factor: "backup",
  nonce: "ERERERERERERERER",
  wrappedKey: "IiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIi",
} as const;

const PASSKEY_WRAP = {
  factor: "passkey",
  nonce: "VVVVVVVVVVVVVVVV",
  wrappedKey: "ZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZm",
} as const;

/** The passkey fields a header carries exactly when it has a passkey wrap. */
const PASSKEY_FIELDS = {
  rpId: "localhost",
  credentialId: encodeBase64url(new Uint8Array(16).fill(0x44)),
  prfSalt: encodeBase64url(new Uint8Array(32).fill(0x77)),
} as const;

/** Options for {@link sealedEnvelope}. */
export interface SealedEnvelopeOptions {
  letterId: string;
  sealedAt: string;
  opensAt: string;
  formatVersion: 1 | 2 | 3;
  /** Which wraps the envelope has. */
  factors: "backup" | "passkey" | "both";
  /** The format 3 wax colour. Ignored for formats 1 and 2. */
  wax?: string;
}

/** A synthetic envelope of the given format and wraps. Its ciphertext is fake. */
export function sealedEnvelope(
  options: SealedEnvelopeOptions,
): Record<string, unknown> {
  const { factors, formatVersion } = options;
  const wraps =
    factors === "backup"
      ? [BACKUP_WRAP]
      : factors === "passkey"
        ? [PASSKEY_WRAP]
        : [BACKUP_WRAP, PASSKEY_WRAP];
  return {
    formatVersion,
    letterId: options.letterId,
    sealedAt: options.sealedAt,
    opensAt: options.opensAt,
    payloadCiphertext: "REREREREREREREREREREREREREREREREREREREREREQ",
    payloadNonce: "MzMzMzMzMzMzMzMz",
    wrappedDeks: wraps.map((w) => ({ ...w })),
    ...(factors === "backup" ? {} : PASSKEY_FIELDS),
    ...(formatVersion === 3 ? { wax: options.wax ?? "blue" } : {}),
  };
}
