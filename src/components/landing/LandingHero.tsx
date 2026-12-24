// Feature: 09-demo-polish, landing hero (B1.1 to B1.5, B2.1, B2.3, P1.1, B4)
//
// The landing hero, as a server component. It renders the Eyebrow, the
// Tagline as the page's h1, the Hero_Sentence and the call to action. It
// makes no request and uses no storage.
//
// The call to action is the only Accent button: the shared primary button
// (ui/buttons.module.css), as a link to /seal. It is always shown. The landing
// module only sets its size in the hero.
//
// The hero envelope (HeroEnvelope) comes after the call to action, in the
// same place the Landing_Ghost box was reserved, so the server HTML holds its
// place (OD12 c).

import Link from "next/link";

import { BRAND_COPY } from "@/components/brand/copy";
import {
  joinLastWords,
  splitFirstSentence,
  splitTagline,
} from "@/components/ceremony/scene/SceneHeadline";

import buttons from "@/components/ui/buttons.module.css";

import { HeroEnvelope } from "./HeroEnvelope";
import { LANDING_COPY } from "./copy";
import styles from "./landing.module.css";

export function LandingHero() {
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
        <Link
          href="/seal"
          className={`${buttons.primary} ${styles.cta}`}
          data-cta="primary"
        >
          {LANDING_COPY.primaryCta}
        </Link>
      </div>
      <div data-block="seal">
        <HeroEnvelope />
      </div>
    </section>
  );
}
