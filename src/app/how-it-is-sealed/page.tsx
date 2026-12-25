//
// The How_Page at /how-it-is-sealed. A server component on the plain Scene
// shell (design.md "Pages and the Top_Bar"): the Top_Bar with the wordmark link
// to /, no chip, and no backdrop, Soil, canvas or Ghost. The footer comes from layout.tsx.
//
// It opens with the heading, a lead line and five numbered statements, then
// the sections (spec 22 design.md "How it is sealed"). It imports nothing from
// src/lib/crypto, src/lib/cards or src/lib/ics (R18.7). Its text is in
// src/components/how/copy.ts.

import Link from "next/link";

import { SceneShell } from "@/components/ceremony/scene/SceneShell";
import { HOW_COPY } from "@/components/how/copy";
import { UI_COPY } from "@/components/ui/copy";
import { pageMetadata } from "@/lib/page-metadata";

import styles from "./page.module.css";

export const metadata = pageMetadata(UI_COPY.pageMeta.howItIsSealed, "/how-it-is-sealed");

export default function HowItIsSealedPage() {
  return (
    <SceneShell variant="plain" demo={false}>
      <div className={styles.page}>
        <h1 className={styles.heading}>{HOW_COPY.heading}</h1>
        <p className={styles.body}>{HOW_COPY.lead}</p>
        <ol className={styles.section}>
          {HOW_COPY.statements.map((statement) => (
            <li key={statement.id}>
              <h2 className={styles.subheading}>{statement.title}</h2>
              <p className={styles.body}>{statement.body}</p>
            </li>
          ))}
        </ol>
        {HOW_COPY.sections.map((section) => (
          <section className={styles.section} key={section.id}>
            <h2 className={styles.subheading}>{section.title}</h2>
            <p className={styles.body}>{section.body}</p>
          </section>
        ))}
        <p className={styles.body}>
          <Link href="/" className={styles.link}>
            {HOW_COPY.backToStart}
          </Link>
        </p>
      </div>
    </SceneShell>
  );
}
