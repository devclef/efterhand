// Feature: 10-own-questions (C1.4, C4.3, C4.10)
//
// The Testify_Context: the short block above the first recall question. It
// shows the seal-verified statement, so the reader knows the letter has not
// changed since it was sealed (C1.4).
//
// Server-safe: no hooks, no browser APIs, no import from lib/crypto.

import { REVEAL_COPY } from "@/components/reveal/copy";

import styles from "./intro.module.css";

export function TestifyContext() {
  return (
    <section className={styles.testify} data-testify-context="" data-block="testify-context">
      <p className={styles.testifySeal}>{REVEAL_COPY.sealIntact}</p>
    </section>
  );
}
