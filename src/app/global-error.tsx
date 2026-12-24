"use client";

// The root error boundary (issue #31). Next.js renders it when the root layout
// itself throws, so it replaces that layout and carries its own <html> and
// <body>. It is kept small on purpose: the scene's near-black background, white
// text, one primary retry button and plain links to / and /seal. It imports no
// Scene shell, Soil_Canvas, crypto or other browser-only module, so it renders
// even when those fail. It never shows the error message or the digest.

import "./globals.css";
import "@/components/ceremony/scene/tokens.css";

import Link from "next/link";

import buttons from "@/components/ui/buttons.module.css";
import { UI_COPY } from "@/components/ui/copy";
import { BRAND } from "@/lib/brand";

import styles from "./global-error.module.css";

export type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function GlobalError({ reset }: GlobalErrorProps) {
  const copy = UI_COPY.globalError;
  return (
    <html lang="en">
      <body className={styles.body}>
        <title>{`${copy.title} · ${BRAND.name}`}</title>
        <main className={styles.page}>
          <h1 className={styles.heading}>{copy.heading}</h1>
          <p className={styles.text}>{copy.body}</p>
          <div>
            <button type="button" className={buttons.primary} onClick={() => reset()}>
              {copy.retry}
            </button>
          </div>
          <p className={styles.text}>
            <Link href="/seal" className={styles.link}>
              {UI_COPY.branded.sealLink}
            </Link>
          </p>
          <p className={styles.text}>
            <Link href="/" className={styles.link}>
              {UI_COPY.branded.homeLink}
            </Link>
          </p>
        </main>
      </body>
    </html>
  );
}
