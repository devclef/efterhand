/**
 * The word on the shared "Demo" label (DemoLabel.tsx), drawn on /demo/live.
 *
 * Tone (tone.md) and neutrality (neutrality.md) apply; copy.test.ts checks
 * both. Plain readonly constants only. No JSX lives here.
 */
export const DEMO_COPY = {
  /** The small "Demo" badge shown before the heading (R6.5). */
  demoLabel: "Demo",
} as const;

export type DemoCopy = typeof DEMO_COPY;
