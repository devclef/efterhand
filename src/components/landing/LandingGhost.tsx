// Feature: 09-demo-polish (landing ghost holds the envelope, A4 fix part 1)
//
// The landing page's one ghost. It is the shared drawing from
// src/components/ceremony/scene/Ghost.tsx, with HeroEnvelope held in its
// held slot, so the envelope and its seal move with the ghost and the page
// shows one seal.
//
// This is a server component: no client directive, no motion, no eye follow
// and no ceremony provider. The data-landing-ghost-holds marker lets
// landing.module.css hide the column envelope at 900 px and wider.

import type { ReactElement } from "react";

import { Ghost } from "@/components/ceremony/scene/Ghost";

import { HeroEnvelope } from "./HeroEnvelope";

export function LandingGhost(): ReactElement {
  return (
    <Ghost
      gradientId="ghost-body-landing"
      rootAttributes={{ "data-landing-ghost-holds": "" }}
    >
      <HeroEnvelope />
    </Ghost>
  );
}
