//
// User-facing strings for the Scene: the Top_Bar and the emerging status.
//
// Tone (tone.md) and neutrality (neutrality.md) apply. Scene_Copy_Modules are
// checked for scoring words by scene/copy.test.ts (R24.6, R24.7).
//
// Plain readonly constants only. No JSX lives here.

import { REVEAL_COPY } from "@/components/reveal/copy";
import { BRAND } from "@/lib/brand";

export const SCENE_COPY = {
  /**
   * The one emerging status (spec 07 task 2). The envelope's visible statement
   * and the Stage's role=status line both use these strings. They are the same
   * sentences as REVEAL_COPY, referenced here so the scene copy is the source.
   */
  emergingStatus: {
    /** While the letter is fetched. */
    loading: REVEAL_COPY.loading,
    /** While the seal is checked (openable and verifying). */
    verifying: REVEAL_COPY.verifying,
  },

  /** The wordmark in the Top_Bar, shown in capitals by CSS. */
  wordmark: BRAND.wordmark,

  /** The chip beside the wordmark that marks the demo, shown in capitals by CSS. */
  demoChip: "Demo",
} as const;

export type SceneCopy = typeof SCENE_COPY;
