import { LIVE_COPY } from "../copy";
import styles from "../live.module.css";

/** The result of the last Copy or Clear press on the backup key. */
export type KeyCopyResult = "idle" | "copied" | "copyFailed" | "cleared" | "clearFailed";

const RESULT_TEXT: Record<KeyCopyResult, string> = {
  idle: "",
  copied: LIVE_COPY.keyCopied,
  copyFailed: LIVE_COPY.keyCopyFailed,
  cleared: LIVE_COPY.keyCleared,
  clearFailed: LIVE_COPY.keyClearFailed,
};

export interface KeyCopyStatusProps {
  result: KeyCopyResult;
  /**
   * A copy worked and no clear has worked since. Kept apart from `result`, so
   * the button stays, with its focus, while the line is emptied for a new press.
   */
  onClipboard: boolean;
  onClear: () => void;
}

/**
 * The line under the backup key's Copy button, and the clear button while the
 * key may be on the clipboard. It holds no state and never receives the key.
 */
export function KeyCopyStatus({ result, onClipboard, onClear }: KeyCopyStatusProps) {
  return (
    <>
      <p className={styles.status} role="status" data-live-copy-key-status>
        {RESULT_TEXT[result]}
      </p>
      {onClipboard ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondary}
            onClick={onClear}
            data-live-clear-key
          >
            {LIVE_COPY.keyClear}
          </button>
        </div>
      ) : null}
    </>
  );
}
