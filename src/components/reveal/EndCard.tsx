import styles from "./receipts.module.css";

/**
 * The end card of the receipts column (spec 15 R12.2). It closes the column and
 * holds no copy: a letter ends on its seal line, and nothing is added to what
 * was written or remembered.
 */
export function EndCard() {
  return <section className={styles.endCard} data-end-card="" />;
}
