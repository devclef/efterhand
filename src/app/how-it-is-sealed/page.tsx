// How it is sealed at /how-it-is-sealed, in the new look (spec 22, design.md
// "How it is sealed", how.png and how-phone.png). A server component.
//
// It opens with the heading, a lead line and a decorative wax, then the five
// numbered statements and the four sections. On a desktop the heading and the
// wax sit beside the statements. It imports nothing from src/lib/crypto,
// src/lib/cards or src/lib/ics (R18.7). Its text is in
// src/components/how/copy.ts.

import { HOME_COPY } from "@/components/home/copy";
import { HOW_COPY, HOW_SOURCE_URL } from "@/components/how/copy";
import { LETTERS_HREF, OPEN_LETTER_HREF } from "@/components/letters/routes";
import { Footer } from "@/components/shell/Footer";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { UI_COPY } from "@/components/ui/copy";
import { pageMetadata } from "@/lib/page-metadata";

import styles from "./page.module.css";

export const metadata = pageMetadata(UI_COPY.pageMeta.howItIsSealed, "/how-it-is-sealed");

export default function HowItIsSealedPage() {
  return (
    <Page
      screen="how"
      layout="home"
      header={
        <Header
          wordmark={{ label: HOME_COPY.wordmark, href: "/" }}
          navLabel={HOME_COPY.header.navLabel}
          links={[
            { label: HOME_COPY.header.letters, href: LETTERS_HREF },
            { label: HOME_COPY.header.open, href: OPEN_LETTER_HREF },
          ]}
        />
      }
      footer={
        <Footer
          navLabel={HOME_COPY.footer.navLabel}
          links={[
            { label: HOME_COPY.footer.how, href: "/how-it-is-sealed" },
            { label: HOME_COPY.footer.source, href: HOW_SOURCE_URL },
          ]}
          licence={HOME_COPY.footer.licence}
        />
      }
    >
      <div className={styles.layout}>
        <div className={styles.intro}>
          <h1 className={styles.heading}>{HOW_COPY.heading}</h1>
          <p className={styles.lead}>{HOW_COPY.lead}</p>
          {/* Decoration only, and a plain <img> so it shows without JavaScript. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/wax/home-blue.webp"
            width={640}
            height={640}
            alt=""
            data-wax="sealed"
            className={styles.wax}
          />
        </div>
        <div className={styles.detail}>
          <ol className={styles.statements}>
            {HOW_COPY.statements.map((statement, index) => (
              <li key={statement.id} className={styles.statement}>
                <span className={styles.number} aria-hidden="true">
                  {index + 1}
                </span>
                <div className={styles.words}>
                  <h2 className={styles.title}>{statement.title}</h2>
                  <p className={styles.body}>{statement.body}</p>
                </div>
              </li>
            ))}
          </ol>
          {HOW_COPY.sections.map((section) => (
            <section key={section.id} className={styles.section}>
              <h2 className={styles.title}>{section.title}</h2>
              <p className={styles.body}>{section.body}</p>
            </section>
          ))}
        </div>
      </div>
    </Page>
  );
}
