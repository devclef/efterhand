// The root loading state (issue #31). Next.js shows it inside the root layout
// while a route's server work runs. A server component in the scene's look:
// the near-black --bg, one calm line in --text and a thin, still band of purple
// light. Nothing moves, so prefers-reduced-motion and the Calm control have
// nothing to turn off. No client code, no Soil_Canvas and no crypto.

import "@/components/ceremony/scene/tokens.css";

import { UI_COPY } from "@/components/ui/copy";

import styles from "./loading.module.css";

export default function Loading() {
  return (
    <div className={styles.page} role="status" aria-live="polite">
      <div className={styles.light} aria-hidden="true" />
      <p className={styles.label}>{UI_COPY.loading.label}</p>
    </div>
  );
}
