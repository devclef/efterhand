// Test-only data: the backup key the golden envelopes were sealed with.
//
// The golden fixtures in src/lib/seal-format/__fixtures__/ (version 1 and
// version 2) were sealed with this key, so known-answer tests open them with it.
// The value is copied byte for byte from the key they were sealed with. Never
// change it: the fixtures would stop opening.
//
// This key is public. It is committed in source and opens only test fixtures.
// No production module imports this file, and no real letter is ever sealed
// with it.

/** The golden fixtures' backup key, in card form (27 Crockford Base32 characters). */
export const GOLDEN_BACKUP_KEY = "1Y6D-AP38-G8QW-QADE-NP2J-ZHEJ-FK9";
