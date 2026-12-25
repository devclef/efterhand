"use client";

// The root error boundary, in the new look (spec 22, design.md "No letter
// here": errors get the not-found layout). Next.js renders it when the root
// layout itself throws, so it replaces that layout and carries its own <html>
// and <body>. It loads Geist and the tokens itself: the tokens through
// globals.css, the font through next/font/local, as the root layout does.
//
// It imports no ghost, scene, crypto or other browser-only module, so it
// renders even when those fail. It never shows the error message or the digest.

import "./globals.css";

import localFont from "next/font/local";

import { ERROR_COPY, ROUTES } from "@/components/not-found/copy";
import { NotFoundView } from "@/components/not-found/NotFoundView";
import { BRAND } from "@/lib/brand";

import styles from "./global-error.module.css";

const geist = localFont({
  src: "./fonts/Geist-Variable.woff2",
  variable: "--font-geist",
  weight: "100 900",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
});

export type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

const copy = ERROR_COPY.global;

export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <html lang="en" className={geist.variable}>
      <body className={styles.body}>
        <title>{`${copy.title} · ${BRAND.name}`}</title>
        <NotFoundView
          heading={copy.heading}
          body={copy.body}
          primary={{ label: copy.retry, onClick: () => reset() }}
          secondary={{ label: copy.home, href: ROUTES.home }}
        />
      </body>
    </html>
  );
}
