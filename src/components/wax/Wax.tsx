"use client";

// A letter's wax seal (spec 22, design.md "The wax seal").
//
// The server sends a ready-made picture, so there is never an empty hole and
// the wax shows without JavaScript. In the browser the renderer loads on its
// own and its drawing takes over. If that fails, the ready-made picture stays.
//
// The drawing is a <canvas>, because the CSP allows no data: or blob: images.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { WaxColour, WaxState } from "./params";
import {
  firstView,
  moveTo,
  moveToReadyMade,
  readyMadeSrc,
  startSwap,
  toRequest,
  viewFor,
  type Renderer,
  type View,
} from "./swap";
import styles from "./Wax.module.css";

export interface WaxProps {
  /** The envelope hash. Without a valid one, sealed wax is shown pressed. */
  hash?: string | null;
  /** Letters sealed before wax colours existed have none and show red. */
  wax?: WaxColour | null;
  state: WaxState;
  /** Width and height in CSS pixels. */
  size: number;
  /** Read out once. Leave it empty where the wax is decoration. */
  alt: string;
  /** The shadow under wax on charcoal. Turn it off on the printed card. */
  shadow?: boolean;
}

let renderer: Promise<Renderer> | null = null;

/**
 * Loads the renderer once. The promise is kept because a second import() of a
 * loaded module can still take a moment, and then a picture from the cache
 * would come too late for the 120 ms press. A failed load is tried again.
 */
function loadRenderer(): Promise<Renderer> {
  renderer ??= import("./render").catch((error: unknown) => {
    renderer = null;
    throw error;
  });
  return renderer;
}

const newCanvas = () => document.createElement("canvas");

const ENTERING = { press: styles.pressIn, seal: styles.sealIn };
const LEAVING = { press: styles.pressOut, seal: styles.sealOut };

const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");

/** Holds a canvas that is already painted. */
function Drawing({ canvas, className }: { canvas: HTMLCanvasElement; className: string }) {
  const holder = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    holder.current?.replaceChildren(canvas);
  }, [canvas]);
  return <span ref={holder} className={className} aria-hidden="true" />;
}

/**
 * The layers of one view. The first <img> is always there and is the only one
 * with the alt text, so the text is read once whichever layer is on show.
 */
export function WaxView({
  view: { current, previous, motion, turn },
  size,
  alt,
  shadow = true,
  part = false,
}: {
  view: View;
  /** One half of broken wax. The whole has the `data-wax`, so it counts once. */
  part?: boolean;
} & Pick<WaxProps, "size" | "alt" | "shadow">) {
  const entering = motion && ENTERING[motion];
  const leaving = motion && LEAVING[motion];
  return (
    <span
      className={classes(styles.wax, shadow && styles.shadow)}
      data-wax={part ? undefined : current.shows}
    >
      {/* A plain <img>: the file is already the right size and must show without JavaScript. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={classes(styles.ready, current.canvas ? styles.covered : entering)}
        src={readyMadeSrc(current)}
        width={size}
        height={size}
        alt={alt}
      />
      {previous &&
        (previous.canvas ? (
          <Drawing
            key={turn - 1}
            canvas={previous.canvas}
            className={classes(styles.layer, leaving)}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={turn - 1}
            className={classes(styles.layer, leaving)}
            src={readyMadeSrc(previous)}
            width={size}
            height={size}
            alt=""
            aria-hidden="true"
          />
        ))}
      {current.canvas && (
        <Drawing
          key={turn}
          canvas={current.canvas}
          className={classes(styles.layer, entering)}
        />
      )}
    </span>
  );
}

/** The picture to show: the ready-made one first, then the drawn one. */
export function useWaxView(props: Pick<WaxProps, "hash" | "wax" | "state" | "size">): View {
  const request = toRequest(props);
  const { hash, wax, state, size } = request;
  const [view, setView] = useState(() => firstView(request));

  useEffect(() => {
    const wanted = { hash, wax, state, size };
    return startSwap({
      request: wanted,
      load: loadRenderer,
      newCanvas,
      onDrawn: (picture) => setView((now) => moveTo(now, picture)),
      onWaiting: () => setView((now) => moveToReadyMade(now, wanted)),
    });
  }, [hash, wax, state, size]);

  return viewFor(view, request);
}

export function Wax({ hash, wax, state, size, alt, shadow }: WaxProps) {
  const view = useWaxView({ hash, wax, state, size });
  return <WaxView view={view} size={size} alt={alt} shadow={shadow} />;
}
