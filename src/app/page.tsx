import type { CSSProperties } from "react";

import { SceneShell } from "@/components/ceremony/scene/SceneShell";
import { CovenStrip } from "@/components/landing/CovenStrip";
import { LandingGhost } from "@/components/landing/LandingGhost";
import { LandingHero } from "@/components/landing/LandingHero";
import { ResurrectionSection } from "@/components/landing/ResurrectionSection";
import { RitualSection } from "@/components/landing/RitualSection";
import { pageMetadata } from "@/lib/page-metadata";

import {
  LANDING_NOSCRIPT_STYLE,
  LandingBackdrop,
} from "@/lib/landing-backdrop";

/** The landing page keeps the site title and description (see pageMetadata). */
export const metadata = pageMetadata(null, "/");

/** Rendered per request, like the root layout around it, never at build time. */
export const dynamic = "force-dynamic";

/**
 * The hero sits above the backdrop. The backdrop is a positioned layer
 * (z-index 0) inside the same <main>, so without its own stacking order the
 * dust, light and Soil strip paint over the headline and the Accent button
 * (tone.md: dust never sits on text, C1).
 */
const HERO_STYLE: CSSProperties = {
  position: "relative",
  zIndex: 1,
};

/**
 * Landing page `/` (design.md "SceneShell, TopBar and the landing page",
 * "No JavaScript on `/`"). A server component: no
 * "use client", no crypto, no API or database import. It is the only route that
 * renders the Scene with `variant="landing"`.
 *
 * The LandingHero (the one h1 and the Accent button to /seal) sits in the Scene
 * with the light and the Landing_Ghost. The Landing_Ghost is the page's one
 * ghost: it rises from the Soil light on the right at 900 px and wider and scrolls away with the hero. Below 900 px it is
 * hidden by CSS (landing.module.css), so the server HTML is the same at every
 * width. How and GitHub are linked once, in the site footer from the root
 * layout.
 */
export default function Home() {
  return (
    <>
      <noscript>
        <style>{LANDING_NOSCRIPT_STYLE}</style>
      </noscript>

      <SceneShell
        variant="landing"
        below={
          <>
            <RitualSection />
            <ResurrectionSection />
            <CovenStrip />
          </>
        }
      >
        <LandingBackdrop>
          <LandingGhost />
        </LandingBackdrop>
        <div style={HERO_STYLE}>
          <LandingHero />
        </div>
      </SceneShell>
    </>
  );
}
