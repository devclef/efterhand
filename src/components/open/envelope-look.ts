// What the Unlock screen reads from a released envelope before it is checked:
// the sealing instant and the wax colour. Both are in the unencrypted header.
// Display only: the envelope is checked by the hash and AES-GCM later, and
// nothing here decides whether a letter opens. Pure module: no React.

import { WAX_COLOURS, type WaxColour } from "@/components/wax/params";

export type EnvelopeLook = {
  /** The header's `sealedAt`, when it is a date. */
  sealedAt: string | undefined;
  /** The header's wax colour. Null for formats 1 and 2, or anything else. */
  wax: WaxColour | null;
};

export function envelopeLook(envelope: unknown): EnvelopeLook {
  if (typeof envelope !== "object" || envelope === null) {
    return { sealedAt: undefined, wax: null };
  }
  const { sealedAt, wax } = envelope as { sealedAt?: unknown; wax?: unknown };
  return {
    sealedAt:
      typeof sealedAt === "string" && !Number.isNaN(Date.parse(sealedAt)) ? sealedAt : undefined,
    wax: (WAX_COLOURS as readonly unknown[]).includes(wax) ? (wax as WaxColour) : null,
  };
}
