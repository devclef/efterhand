// Feature: 09-demo-polish (landing hero, B1 and B2)
//
// User-facing strings for the landing hero's call to action. Copied from
// design.md "Copy" (landing/copy.ts rows). The hero's own eyebrow, tagline and
// sentence come from Brand_Copy, not from this module.
//
// Tone (tone.md) and neutrality (neutrality.md) apply. Plain readonly
// constants only. No JSX lives here.

import { BRAND_COPY } from "@/components/brand/copy";

export const LANDING_COPY = {
  /** The primary call to action, to /seal. */
  primaryCta: "Seal a real letter",
} as const;

export type LandingCopy = typeof LANDING_COPY;

/**
 * Copy for the one below-the-fold landing section, the ritual (B3.2). The
 * ritual steps are not defined here: they come from the Brand_Copy module, the
 * one place that holds them (F2.1).
 */
export const LANDING_SECTION_COPY = {
  /** The heading above the ritual cards (B3.2). */
  ritualTitle: "The ritual",

  /** The ritual steps from Brand_Copy, in README order (B3.2). */
  ritualSteps: BRAND_COPY.ritualSteps,
} as const;
