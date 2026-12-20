"use client";

// Feature: 07-judge-journey
//
// The Scene shell (design.md "Providers and the Top_Bar", "SceneShell, TopBar
// and the landing page"). It renders the providers, the token CSS, the Top_Bar
// and the page content inside `main`. The page passes the backdrop and the
// content as children, and they stay server components.
//
// Exactly one `data-ceremony` per page (R2.6). The landing root carries it
// here, as "scene". The index variant (`/demo`) carries "index" here and gets
// the Soil backdrop from the shell, with no Ghost. On the persona page the
// Ceremony region carries it instead, so the shell adds none.

import { PersonaStageContext, StageReportContext } from "../stage-context";
import type { Stage } from "../stages";
import { useMotion, MotionProvider } from "../motion";
import { LocalViewProvider } from "../local-view";
import { SkipProvider } from "../skip";
import { SoundEnabledContext } from "../sound/SoundEnabledContext";
import { soundCues } from "../sound/cues";
import { useCallback, useState, type ReactNode } from "react";
import { SoundSlotContext } from "./SoundSlotContext";
import { DemoChipContext, DemoChipReportContext } from "./DemoChipContext";

import styles from "./scene.module.css";
import "./tokens.css";
import { TopBar, type TopBarSound } from "./TopBar";
import { SceneHeadline } from "./SceneHeadline";
import { SCENE_COPY } from "./copy";
import { SceneBackdrop } from "./SceneBackdrop";

export type SceneShellProps =
  | {
      variant: "landing";
      /**
       * Content drawn full width under the landing column, inside `main`. It
       * sits in its own frame (`.landingBelowFrame`), so it is not limited by
       * the column's width.
       */
      below?: ReactNode;
      children: ReactNode;
    }
  | {
      variant: "index";
      /**
       * Shows the Demo chip in the Top_Bar. Default true. `/demo` turns it off
       * because its own Demo label already sits above the heading (spec 15 DL1).
       */
      demo?: boolean;
      children: ReactNode;
    }
  | { variant: "persona"; personaName: string; children: ReactNode }
  | {
      variant: "plain";
      /** Shows the Demo chip. Default true. */
      demo?: boolean;
      /** Which Top_Bar controls to show. Default `calm`. */
      controls?: "calm" | "none";
      /**
       * Draws the light and the Soil behind the page (spec 09 D1.1). Off by
       * default, so a plain page such as `/l/[id]` keeps no Soil and no Ghost.
       * The Ghost itself is passed in by the page's own content.
       */
      backdrop?: boolean;
      /**
       * Shows the sound control in the Top_Bar sound slot. The shell holds the
       * sound state, and the slot stays hidden until the Opening_Flow reports
       * that it has mounted (SoundSlotContext). Default off.
       */
      sound?: boolean;
      children: ReactNode;
    };

export function SceneShell(props: SceneShellProps) {
  return (
    <MotionProvider>
      <SkipProvider>
        <LocalViewProvider>
          <SceneFrame {...props} />
        </LocalViewProvider>
      </SkipProvider>
    </MotionProvider>
  );
}

function SceneFrame(props: SceneShellProps) {
  const { mode } = useMotion();

  // The sound state for the page visit (spec 09 C4.4). It lives here, above the
  // persona page's content, so the Top_Bar toggle and the Seal_Break read the
  // same value. In memory only; a new visit starts off. A plain page shows the
  // same control when it asks for sound (`sound`), and the slot stays reserved
  // and hidden until the Opening_Flow has mounted.
  const [soundOn, setSoundOn] = useState(false);
  const [soundSlotReady, setSoundSlotReady] = useState(false);
  const reportSoundSlot = useCallback(() => setSoundSlotReady(true), []);
  const onSoundChange = (next: boolean) => {
    setSoundOn(next);
    soundCues.onToggle(next);
  };
  const sound: TopBarSound | undefined =
    props.variant === "persona"
      ? { enabled: soundOn, onChange: onSoundChange }
      : props.variant === "plain" && props.sound === true
        ? { enabled: soundOn, onChange: onSoundChange, reserved: !soundSlotReady }
        : undefined;

  // Set by a child (the live Opening_Flow of a demo letter) to show the Demo
  // chip in the Top_Bar. Off until a child reports it.
  const [demoChipOn, setDemoChipOn] = useState(false);

  // The current Stage of the persona page's Ceremony region, reported up by
  // CeremonyRegion through StageReportContext. The Top_Bar reads it to show the
  // persona notice after `recall`. Undefined until the region has reported.
  const [topBarStage, setTopBarStage] = useState<Stage | undefined>(undefined);

  // The landing and index roots carry the page's one data-ceremony. `light`
  // counts as `full`, because only `calm` turns motion off (design.md "Motion
  // modes"). The index root is marked "index" (R26.4).
  const motion = mode === "calm" ? "calm" : "full";
  const plainBackdrop = props.variant === "plain" && props.backdrop === true;
  // A plain page with a backdrop carries only the motion mode, so the Ghost's
  // CSS rise and sink run under the same gate as the other Scene pages. It
  // carries no ceremony root (the Ghost is not a Scene page's one ceremony).
  const rootAttributes: Record<string, string> =
    props.variant === "persona"
      ? {}
      : props.variant === "plain"
        ? plainBackdrop
          ? { "data-ceremony-motion": motion }
          : {}
        : {
            "data-ceremony": props.variant === "landing" ? "scene" : "index",
            "data-ceremony-motion": motion,
          };

  return (
    <SoundSlotContext.Provider value={reportSoundSlot}>
    <SoundEnabledContext.Provider value={soundOn}>
    <DemoChipReportContext.Provider value={setDemoChipOn}>
    <DemoChipContext.Provider value={demoChipOn}>
    <StageReportContext.Provider
      value={props.variant === "persona" ? setTopBarStage : null}
    >
    <PersonaStageContext.Provider value={topBarStage}>
    <div
      className={
        props.variant === "plain"
          ? `${styles.scene} ${styles.plain}`
          : styles.scene
      }
      {...rootAttributes}
    >
      {/* The index variant gets the Soil backdrop from the shell, with no Ghost. */}
      {props.variant === "index" || plainBackdrop ? <SceneBackdrop /> : null}
      {props.variant === "persona" ? (
        <TopBar personaName={props.personaName} sound={sound} stage={topBarStage} />
      ) : props.variant === "plain" ? (
        <TopBar demo={props.demo ?? true} controls={props.controls ?? "calm"} sound={sound} />
      ) : props.variant === "index" ? (
        <TopBar demo={props.demo ?? true} />
      ) : (
        <TopBar />
      )}
      <main className={styles.main}>
        {props.variant === "persona" ? (
          <div className={styles.personaColumn} data-persona-column>
            <SceneHeadline
              text={SCENE_COPY.personaHeading.replace("{name}", props.personaName)}
            />
            {props.children}
          </div>
        ) : props.variant === "landing" ? (
          <>
            <div className={styles.landingColumn} data-landing-column>
              {props.children}
            </div>
            {props.below ? (
              <div className={styles.landingBelowFrame}>{props.below}</div>
            ) : null}
          </>
        ) : (
          props.children
        )}
      </main>
    </div>
    </PersonaStageContext.Provider>
    </StageReportContext.Provider>
    </DemoChipContext.Provider>
    </DemoChipReportContext.Provider>
    </SoundEnabledContext.Provider>
    </SoundSlotContext.Provider>
  );
}
