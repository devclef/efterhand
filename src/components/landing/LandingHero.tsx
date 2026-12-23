// Feature: 09-demo-polish, landing hero (B1.1 to B1.5, B2.1, B2.3, P1.1, B4)
//
// The landing hero, as a server component. It renders the Eyebrow, the
// Tagline as the page's h1, the Hero_Sentence and the calls to action. It
// makes no request and uses no storage (B2.3).
//
// The primary call to action is the only Accent button. It links to /seal and
// shows only while REAL_SEALING is on, because /seal is not served otherwise.
// The secondary call to action, to the live demo, shows only while Demo_2_On.
//
// The hero envelope (HeroEnvelope) comes after the calls to action, in the
// same place the Landing_Ghost box was reserved, so the server HTML holds its
// place (OD12 c).

import Link from "next/link";

import { BRAND_COPY } from "@/components/brand/copy";
import {
  joinLastWords,
  splitFirstSentence,
  splitTagline,
} from "@/components/ceremony/scene/SceneHeadline";

import { HeroEnvelope } from "./HeroEnvelope";
import { LANDING_COPY } from "./copy";
import styles from "./landing.module.css";

export type LandingHeroProps = {
  /** Whether the live demo (Demo 2) is on. Shows the secondary call to action. */
  demo2On: boolean;
  /** Whether REAL_SEALING is on. Shows the primary call to action to /seal. */
  realSealing?: boolean;
};

export function LandingHero({ demo2On, realSealing = false }: LandingHeroProps) {
  const { before, kept } = splitTagline(BRAND_COPY.tagline);
  const { sentence, rest } = splitFirstSentence(before);

  return (
    <section className={styles.hero} data-landing-hero>
      <p className={styles.eyebrow} data-block="eyebrow">
        {BRAND_COPY.eyebrow}
      </p>
      <h1 className={styles.headline} data-block="headline">
        <span className={styles.first} data-hero-first="">
          {joinLastWords(sentence)}
        </span>
        {rest}
        {kept === "" ? null : <span className={styles.keep}>{kept}</span>}
      </h1>
      <p className={styles.sentence} data-block="sentence">
        {BRAND_COPY.heroSentence}
      </p>
      <div className={styles.actions} data-block="actions">
        {realSealing ? (
          <Link
            href="/seal"
            className={`${styles.cta} ${styles.accent}`}
            data-cta="primary"
          >
            {LANDING_COPY.primaryCta}
          </Link>
        ) : null}
        {demo2On ? (
          <Link
            href="/demo/live"
            className={`${styles.cta} ${styles.outlined}`}
            data-cta="secondary"
          >
            {LANDING_COPY.secondaryCta}
          </Link>
        ) : null}
      </div>
      <div data-block="seal">
        <HeroEnvelope />
      </div>
    </section>
  );
}
