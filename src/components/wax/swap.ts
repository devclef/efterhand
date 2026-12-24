// Which picture of the wax is on show, and how one makes way for the next
// (spec 22, design.md "The wax seal").
//
// Plain functions, no React. `Wax.tsx` puts the result on the page. Only types
// come from render.ts here, so the renderer stays out of a page's first load.

import {
  isEnvelopeHash,
  WAX_COLOURS,
  type WaxColour,
  type WaxState,
} from "./params";
import type { paintWax, renderWax } from "./render";

/** The parts of render.ts that are used once it has loaded. */
export interface Renderer {
  readonly renderWax: typeof renderWax;
  readonly paintWax: typeof paintWax;
}

/** What to show, after `toRequest` has settled missing and invalid values. */
export interface Request {
  readonly hash: string | null;
  readonly wax: WaxColour;
  readonly state: WaxState;
  readonly size: number;
}

/**
 * Letters sealed before wax colours existed show red. Without a valid hash
 * there is no pattern to show, so sealed wax is shown pressed.
 */
export function toRequest(props: {
  hash?: string | null;
  wax?: string | null;
  state: WaxState;
  size: number;
}): Request {
  const hash = isEnvelopeHash(props.hash) ? props.hash : null;
  return {
    hash,
    wax: WAX_COLOURS.find((colour) => colour === props.wax) ?? "red",
    state: props.state === "sealed" && hash === null ? "pressed" : props.state,
    size: props.size,
  };
}

/** One picture. Without a canvas it is the ready-made one from public/wax. */
export interface Picture {
  readonly shows: WaxState;
  readonly wax: WaxColour;
  readonly hash: string | null;
  readonly canvas: HTMLCanvasElement | null;
}

/** The ready-made picture. No ready-made picture has a letter's pattern. */
export function readyMade({ hash, wax, state }: Request): Picture {
  return { shows: state === "blank" ? "blank" : "pressed", wax, hash, canvas: null };
}

/** Where the ready-made picture for these is served from. */
export function readyMadeSrc({ shows, wax }: Pick<Picture, "shows" | "wax">): string {
  return `/wax/${wax}-${shows === "blank" ? "blank" : "pressed"}.webp`;
}

/** Blank to pressed, or pressed to sealed. Every other change is a cut. */
export type Motion = "press" | "seal";

export interface View {
  readonly current: Picture;
  /** The picture that is fading out, while there is a motion. */
  readonly previous: Picture | null;
  readonly motion: Motion | null;
  /** Goes up by one with each new picture. Tells the layers apart. */
  readonly turn: number;
}

export function firstView(request: Request): View {
  return { current: readyMade(request), previous: null, motion: null, turn: 0 };
}

function motionBetween(from: Picture, to: Picture): Motion | null {
  if (from.wax !== to.wax) return null;
  if (from.shows === "blank" && to.shows === "pressed") return "press";
  if (from.shows === "pressed" && to.shows === "sealed") return "seal";
  return null;
}

/** Puts `to` on show. */
export function moveTo(view: View, to: Picture): View {
  const motion = motionBetween(view.current, to);
  return {
    current: to,
    previous: motion && view.current,
    motion,
    turn: view.turn + 1,
  };
}

/** False for a pattern that is not the one this request asks for. */
function patternAllowed(picture: Picture, request: Request): boolean {
  return (
    picture.shows !== "sealed" ||
    (request.state === "sealed" && request.hash === picture.hash)
  );
}

/**
 * Shows the ready-made picture, unless what is on show already fits: the same
 * colour, and as far along as a ready-made picture can be.
 */
export function moveToReadyMade(view: View, request: Request): View {
  const { current } = view;
  const ready = readyMade(request);
  const fits =
    current.wax === request.wax &&
    patternAllowed(current, request) &&
    (current.shows === "sealed" || current.shows === ready.shows);
  return fits ? view : moveTo(view, ready);
}

/**
 * What to put on the page right now. A pattern goes at once when the request no
 * longer asks for it, without waiting for the next picture.
 */
export function viewFor(view: View, request: Request): View {
  return patternAllowed(view.current, request)
    ? view
    : { ...firstView(request), turn: view.turn };
}

export interface Swap {
  readonly request: Request;
  readonly load: () => Promise<Renderer>;
  readonly newCanvas: () => HTMLCanvasElement;
  /** The picture is painted and can go on show. */
  readonly onDrawn: (picture: Picture) => void;
  /** Nothing is drawn yet, or drawing failed: the ready-made one has to do. */
  readonly onWaiting: () => void;
}

/**
 * Draws the picture for a request and hands it over. Returns a function that
 * stops it: after that nothing is handed over any more, however late it comes.
 */
export function startSwap({ request, load, newCanvas, onDrawn, onWaiting }: Swap): () => void {
  let live = true;

  // A picture from the renderer's cache arrives before this timer, so the wax
  // goes straight to it. Anything slower gets the ready-made picture meanwhile.
  const waiting = setTimeout(() => {
    if (live) onWaiting();
  }, 0);

  async function draw(): Promise<void> {
    const renderer = await load();
    if (!live) return;
    const pixels = await renderer.renderWax(request);
    if (!live) return;

    // Painted before it is handed over, so a canvas that does not work never
    // takes the place of the ready-made picture.
    const canvas = newCanvas();
    if (!canvas.getContext("2d")) throw new Error("no 2d canvas");
    renderer.paintWax(canvas, pixels);

    clearTimeout(waiting);
    onDrawn({ shows: request.state, wax: request.wax, hash: request.hash, canvas });

    // The press comes next and takes 120 ms, less than a drawing does. Have it
    // ready in the cache.
    if (request.state === "blank") {
      await renderer.renderWax({ ...request, state: "pressed" }).catch(() => undefined);
    }
  }

  draw().catch(() => {
    if (live) onWaiting();
  });

  return () => {
    live = false;
    clearTimeout(waiting);
  };
}
