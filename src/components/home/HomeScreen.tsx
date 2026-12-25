// Home in the new look (spec 22, design.md "Home"). A server component: the
// waxes are ready-made pictures, so nothing is drawn in the browser.

import { Button } from "@/components/shell/Button";
import { Footer } from "@/components/shell/Footer";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { LETTERS_HREF, OPEN_LETTER_HREF } from "@/components/letters/routes";

import { HOME_COPY } from "./copy";
import styles from "./HomeScreen.module.css";

const SOURCE_URL = "https://github.com/devclef/efterhand";

/** Left to right. A phone leaves out the small ones. */
const WAXES = [
  { colour: "green", size: "small" },
  { colour: "ochre", size: "medium" },
  { colour: "red", size: "large" },
  { colour: "blue", size: "medium" },
  { colour: "bone", size: "small" },
] as const;

export function HomeScreen() {
  return (
    <Page
      screen="home"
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
            { label: HOME_COPY.footer.source, href: SOURCE_URL },
          ]}
          licence={HOME_COPY.footer.licence}
        />
      }
    >
      <div className={styles.waxes}>
        {WAXES.map(({ colour, size }) => (
          // A plain <img>: it must show without JavaScript.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={colour}
            src={`/wax/home-${colour}.webp`}
            width={640}
            height={640}
            alt=""
            // A phone hides the small ones, so it does not fetch them.
            loading={size === "small" ? "lazy" : undefined}
            data-wax="sealed"
            className={`${styles.wax} ${styles[size]}`}
          />
        ))}
      </div>
      <div className={styles.words}>
        <h1 className={styles.headline}>
          {/* One block with a break, so the lines are balanced together. The
              space keeps the sentences apart when read aloud or copied. */}
          {HOME_COPY.headline[0]} <br />
          {HOME_COPY.headline[1]}
        </h1>
        <p className={styles.text}>{HOME_COPY.text}</p>
        <Button variant="filled" href="/seal">
          {HOME_COPY.write}
        </Button>
      </div>
    </Page>
  );
}
