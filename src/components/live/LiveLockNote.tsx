import closeStyles from "@/components/ceremony/close/close.module.css";
import { LIVE_COPY } from "./copy";

/**
 * The fixed note shown after stage 3 of a Live_Letter reveal (spec 06, R18.6).
 * It says the letter was locked for 30 seconds, and nothing about whether any
 * number changed.
 *
 * Every string comes from LIVE_COPY (R15.1). The note sits on the desk, so it
 * draws its own paper surface and sets its own text colour.
 */
export function LiveLockNote() {
  return (
    <div className={closeStyles.liveNote}>
      <p>{LIVE_COPY.lockNote}</p>
    </div>
  );
}
