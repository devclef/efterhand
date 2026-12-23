// Server-only limits and lock keys for the Live_Letter routes.
//
// The 30-second lock values live in `@/lib/seal-format/live-constants` because
// the browser needs them too. The values here are server-only limits.
//
// This module must never be imported by browser code. The guard below throws
// if it is bundled into a client component, matching `clock.ts`.
if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/letter-store/live-constants.ts is server-only and must not be imported in the browser.",
  );
}

/** Maximum number of Live_Letters sealed inside LIVE_SEAL_WINDOW_MS. */
export const LIVE_SEAL_CAP = 500;

/** Rolling window for LIVE_SEAL_CAP: 24 hours. */
export const LIVE_SEAL_WINDOW_MS = 86_400_000;

/** The `kind` value stored for Live_Letters. */
export const LIVE_KIND = "live";

// Shared values now live in neutral modules; re-exported for the demo callers.
export { SEAL_BODY_MAX_CHARS } from "@/lib/letter-store/body-limit";
export { DRAFT_CAP, PREPARE_ID_ATTEMPTS, PREPARE_LOCK_KEY } from "@/lib/letter-store/draft-rules";
export { SEAL_LOCK_KEY } from "@/lib/letter-store/seal-lock";
