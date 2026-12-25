// Home (spec 23, design.md), in the look of spec 22. A server component: the
// wax is a ready-made picture, so nothing is drawn in the browser.

import { Button } from "@/components/shell/Button";
import { Footer } from "@/components/shell/Footer";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { LETTERS_HREF, OPEN_LETTER_HREF } from "@/components/letters/routes";

import { HOME_COPY } from "./copy";
import styles from "./HomeScreen.module.css";

const SOURCE_URL = "https://github.com/devclef/efterhand";

export function HomeScreen() {
  return (
    <Page
      screen="home"
      layout="home"
      header={
        <div className={styles.top}>
          <Header
            wordmark={{ label: HOME_COPY.wordmark, href: "/" }}
            note={HOME_COPY.note}
            navLabel={HOME_COPY.header.navLabel}
            links={[
              { label: HOME_COPY.header.letters, href: LETTERS_HREF },
              { label: HOME_COPY.header.open, href: OPEN_LETTER_HREF },
            ]}
          />
        </div>
      }
      footer={
        <Footer
          navLabel={HOME_COPY.footer.navLabel}
          links={[
            { label: HOME_COPY.footer.how, href: "/how-it-is-sealed" },
            { label: HOME_COPY.footer.source, href: SOURCE_URL },
          ]}
          licence={HOME_COPY.footer.licence}
        />
      }
    >
      <section className={`${styles.section} ${styles.centred} ${styles.hero}`}>
        {/* A plain <img>: it must show without JavaScript. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/wax/home-red.webp"
          width={640}
          height={640}
          alt=""
          data-wax="sealed"
          className={styles.wax}
        />
        <h1 className={styles.headline}>
          {/* The space keeps the words apart where the break is hidden, and
              when the line is read aloud or copied. */}
          {HOME_COPY.headline[0]} <br />
          {HOME_COPY.headline[1]}
        </h1>
        <p className={styles.text}>{HOME_COPY.text}</p>
        <Button variant="filled" href="/seal">
          {HOME_COPY.write}
        </Button>
        <p className={styles.facts}>{HOME_COPY.facts}</p>
      </section>
      {/* In the order of the Reveal: remembered, the broken wax, wrote. Both
          answers share one class, so neither stands out. */}
      <section className={`${styles.section} ${styles.centred} ${styles.gap}`}>
        <h2 className={styles.heading}>{HOME_COPY.gap.heading}</h2>
        <p className={styles.text}>{HOME_COPY.gap.question}</p>
        <div className={`${styles.columns} ${styles.exchange}`}>
          <div>
            <p className={styles.label}>{HOME_COPY.gap.rememberedLabel}</p>
            <p className={styles.answer}>{HOME_COPY.gap.remembered}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/wax/home-red-broken.webp"
            width={760}
            height={760}
            alt=""
            data-wax="broken"
            loading="lazy"
            className={styles.broken}
          />
          <div>
            <p className={styles.label}>{HOME_COPY.gap.wroteLabel}</p>
            <p className={styles.answer}>{HOME_COPY.gap.wrote}</p>
          </div>
        </div>
        <p className={styles.detail}>{HOME_COPY.gap.note}</p>
      </section>
      <section className={styles.section}>
        <h2 className={styles.heading}>{HOME_COPY.how.heading}</h2>
        {/* Safari drops the list role when the markers are hidden. */}
        <ol role="list" className={`${styles.columns} ${styles.steps}`}>
          {HOME_COPY.how.steps.map((step) => (
            <li key={step.heading}>
              <h3 className={styles.step}>{step.heading}</h3>
              <p className={styles.detail}>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className={`${styles.section} ${styles.columns} ${styles.why}`}>
        <div>
          <h2 className={styles.heading}>{HOME_COPY.why.heading}</h2>
          <p className={`${styles.text} ${styles.reason}`}>{HOME_COPY.why.text}</p>
        </div>
        <ul role="list" className={styles.things}>
          {HOME_COPY.why.things.map((thing) => (
            <li key={thing}>{thing}</li>
          ))}
        </ul>
      </section>
      <section className={`${styles.section} ${styles.centred}`}>
        <h2 className={styles.tagline}>
          {HOME_COPY.tagline[0]} <br />
          {HOME_COPY.tagline[1]}
        </h2>
        <Button variant="outlined" href="/seal">
          {HOME_COPY.write}
        </Button>
      </section>
    </Page>
  );
}
