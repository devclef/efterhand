// TEMPORARY shim, to be removed (issue 41).
//
// This constant exists only because src/lib/recall/fixtures.test-data.ts (not a
// crypto-dev file) still imports it for its unused freshOpeningKey helper. It
// will be removed once that import is removed. Nothing else may import it; the
// word guard test allows it in this file and the barrel only.
//
// It is a PUBLIC, committed backup key string: never use it to seal or open a
// real letter. It parses with parseBackupKey (asserted by the word guard test).
export const PUBLIC_DEMO_BACKUP_KEY = "1Y6D-AP38-G8QW-QADE-NP2J-ZHEJ-FK9";
