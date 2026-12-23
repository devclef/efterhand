/** The switch for the browser walks. They need Chromium, so they are off by default. */

/** Environment variable that turns the walks on. Unset means skipped. */
export const WALK_ENV = "WALK";

/** True only when `WALK` is exactly `1`. Any other value, or no value, skips the walk. */
export function walkEnabled(env: Record<string, string | undefined>): boolean {
  return env[WALK_ENV] === "1";
}
