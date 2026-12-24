import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WAX_COLOURS, WAX_STATES, type WaxColour, type WaxState } from "./params";
import {
  firstView,
  moveTo,
  moveToReadyMade,
  readyMade,
  startSwap,
  toRequest,
  viewFor,
  type Picture,
  type Renderer,
  type Request,
} from "./swap";
import { Wax, WaxView } from "./Wax";

const HASH = "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334";
const OTHER = "1f45633ac44f193e918283771a7e0136e852451f0436809edc334592b462c733";

const count = (html: string, what: RegExp) => (html.match(what) ?? []).length;
const waxOf = (html: string) => /data-wax="([^"]*)"/.exec(html)?.[1];
const srcOf = (html: string) => /src="([^"]*)"/.exec(html)?.[1];

const ask = (over: Partial<Request> = {}): Request => ({
  hash: HASH,
  wax: "blue",
  state: "sealed",
  size: 200,
  ...over,
});

const fakeCanvas = (works = true) =>
  ({ getContext: () => (works ? {} : null) }) as unknown as HTMLCanvasElement;

const drawn = (request: Request): Picture => ({
  shows: request.state,
  wax: request.wax,
  hash: request.hash,
  canvas: fakeCanvas(),
});

describe("Wax on the server", () => {
  const cases = WAX_COLOURS.flatMap((wax) => WAX_STATES.map((state) => [wax, state] as const));

  it.each(cases)("%s %s is one ready-made picture that exists", (wax, state) => {
    const html = renderToStaticMarkup(
      <Wax hash={HASH} wax={wax} state={state} size={240} alt="Wax seal" />,
    );
    const shown = state === "blank" ? "blank" : "pressed";
    expect(count(html, /<img/g)).toBe(1);
    expect(html).not.toContain("<canvas");
    expect(srcOf(html)).toBe(`/wax/${wax}-${shown}.webp`);
    expect(existsSync(join(process.cwd(), "public", srcOf(html)!))).toBe(true);
    expect(html).toContain('width="240"');
    expect(html).toContain('height="240"');
    // Not "sealed" yet: the pattern is not on show before it is drawn.
    expect(waxOf(html)).toBe(shown);
  });

  it.each([undefined, null, "", "abc", HASH.toUpperCase(), `${HASH}0`])(
    "shows sealed wax with the hash %j as pressed",
    (hash) => {
      expect(toRequest({ hash, wax: "blue", state: "sealed", size: 200 })).toEqual(
        ask({ hash: null, state: "pressed" }),
      );
      const html = renderToStaticMarkup(
        <Wax hash={hash} wax="blue" state="sealed" size={200} alt="" />,
      );
      expect(waxOf(html)).toBe("pressed");
      expect(srcOf(html)).toBe("/wax/blue-pressed.webp");
    },
  );

  it.each([undefined, null, "purple", "toString"])("shows the colour %j as red", (wax) => {
    const html = renderToStaticMarkup(
      <Wax hash={HASH} wax={wax as WaxColour} state="sealed" size={200} alt="" />,
    );
    expect(srcOf(html)).toBe("/wax/red-pressed.webp");
  });

  it("has the shadow unless it is turned off", () => {
    const wax = (shadow?: boolean) =>
      renderToStaticMarkup(<Wax state="blank" size={200} alt="" shadow={shadow} />);
    expect(wax()).toMatch(/class="[^"]*shadow/);
    expect(wax(false)).not.toMatch(/shadow/);
  });
});

describe("the layers", () => {
  const pressed = ask({ state: "pressed" });
  const views = {
    before: firstView(ask()),
    "after the swap": moveTo(firstView(ask()), drawn(ask())),
    "drawn to drawn": moveTo(moveTo(firstView(pressed), drawn(pressed)), drawn(ask())),
  };

  it.each(Object.entries(views))("says the alt text once, %s", (_, view) => {
    const html = renderToStaticMarkup(<WaxView view={view} size={200} alt="Blue wax seal" />);
    expect(count(html, /Blue wax seal/g)).toBe(1);
    expect(html).toMatch(/<span[^>]*data-wax[^>]*><img[^>]*alt="Blue wax seal"/);
    // Every other layer is left out of what is read.
    expect(count(html, /aria-hidden="true"/g)).toBe(count(html, /class="[^"]*layer/g));
    expect(html).not.toMatch(/<img(?![^>]*alt=)/);
    expect(html).not.toMatch(/aria-label|role=/);
  });

  it.each(Object.entries(views))("is decoration with an empty alt, %s", (_, view) => {
    const html = renderToStaticMarkup(<WaxView view={view} size={200} alt="" />);
    expect(count(html, /<img/g)).toBe(count(html, /alt=""/g));
  });

  it("says sealed only once the pattern is on show", () => {
    const wax = (view: (typeof views)["before"]) =>
      waxOf(renderToStaticMarkup(<WaxView view={view} size={200} alt="" />));
    expect(wax(views.before)).toBe("pressed");
    expect(wax(views["after the swap"])).toBe("sealed");
  });

  it("fades both layers when the pattern arrives", () => {
    const html = renderToStaticMarkup(
      <WaxView view={views["after the swap"]} size={200} alt="" />,
    );
    expect(html).toMatch(/<img[^>]*class="[^"]*covered/);
    expect(html).toMatch(/<img[^>]*class="[^"]*sealOut/);
    expect(html).toMatch(/<span[^>]*class="[^"]*sealIn/);
  });
});

describe("going from one picture to the next", () => {
  const show = (state: WaxState, wax: WaxColour = "blue") => drawn(ask({ state, wax }));
  const from = (picture: Picture) => moveTo(firstView(ask({ state: "blank" })), picture);

  it("presses blank wax and fades pressed wax to sealed", () => {
    const blank = show("blank");
    const pressed = show("pressed");
    expect(moveTo(from(blank), pressed)).toMatchObject({ motion: "press", previous: blank });
    expect(moveTo(from(pressed), show("sealed"))).toMatchObject({
      motion: "seal",
      previous: pressed,
    });
  });

  it.each([
    ["the same state", show("pressed"), show("pressed")],
    ["another colour", show("blank"), show("pressed", "red")],
    ["back to blank", show("pressed"), show("blank")],
    ["another pattern", show("sealed"), show("sealed")],
  ])("cuts to %s", (_, a, b) => {
    expect(moveTo(from(a), b)).toMatchObject({ current: b, previous: null, motion: null });
  });

  it("keeps what fits while the next picture is drawn", () => {
    const pressed = from(show("pressed"));
    expect(moveToReadyMade(pressed, ask({ state: "sealed" }))).toBe(pressed);
    const sealed = from(show("sealed"));
    expect(moveToReadyMade(sealed, ask({ size: 400 }))).toBe(sealed);
  });

  it("shows the ready-made picture when what is there does not fit", () => {
    const red = ask({ wax: "red" });
    expect(moveToReadyMade(from(show("sealed")), red).current).toEqual(readyMade(red));
    const pressed = ask({ state: "pressed" });
    expect(moveToReadyMade(from(show("blank")), pressed)).toMatchObject({
      current: readyMade(pressed),
      motion: "press",
    });
  });

  it.each([
    ["blank wax", ask({ state: "blank" })],
    ["pressed wax", ask({ state: "pressed" })],
    ["another letter", ask({ hash: OTHER })],
  ])("never leaves a pattern on %s", (_, request) => {
    const view = viewFor(from(show("sealed")), request);
    expect(view.current).toEqual(readyMade(request));
    expect(view.previous).toBeNull();
  });

  it("leaves the letter's own pattern on show", () => {
    const view = from(show("sealed"));
    expect(viewFor(view, ask())).toBe(view);
  });
});

describe("startSwap", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Lets every promise that can settle do so, with or without the timers. */
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const microtasks = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  function setUp(over: Partial<Renderer> = {}, request = ask()) {
    const pixels = { size: 512 as const, data: new Uint8ClampedArray(4) };
    const renderer = {
      renderWax: vi.fn<Renderer["renderWax"]>(over.renderWax ?? (async () => pixels)),
      paintWax: vi.fn<Renderer["paintWax"]>(over.paintWax),
    };
    const swap = {
      request,
      load: async (): Promise<Renderer> => renderer,
      newCanvas: () => fakeCanvas(),
      onDrawn: vi.fn(),
      onWaiting: vi.fn(),
    };
    return { swap, renderer, pixels };
  }

  it("hands over a painted canvas", async () => {
    const { swap, renderer, pixels } = setUp();
    startSwap(swap);
    await settle();
    expect(renderer.renderWax).toHaveBeenCalledExactlyOnceWith(ask());
    expect(swap.onDrawn).toHaveBeenCalledOnce();
    const picture = swap.onDrawn.mock.calls[0][0] as Picture;
    expect(picture).toMatchObject({ shows: "sealed", wax: "blue", hash: HASH });
    expect(renderer.paintWax).toHaveBeenCalledExactlyOnceWith(picture.canvas, pixels);
  });

  it("goes straight to a picture that is already in the cache", async () => {
    const { swap } = setUp();
    startSwap(swap);
    await microtasks();
    expect(swap.onDrawn).toHaveBeenCalledOnce();
    await settle();
    expect(swap.onWaiting).not.toHaveBeenCalled();
  });

  it("falls back on the ready-made picture while a slow one is drawn", async () => {
    let finish = () => {};
    const { swap, pixels } = setUp({
      renderWax: () => new Promise((done) => (finish = () => done(pixels))),
    });
    startSwap(swap);
    await settle();
    expect(swap.onWaiting).toHaveBeenCalledOnce();
    expect(swap.onDrawn).not.toHaveBeenCalled();
    finish();
    await settle();
    expect(swap.onDrawn).toHaveBeenCalledOnce();
  });

  const fail = () => {
    throw new Error("no");
  };
  it.each([
    ["the import", { load: async () => fail() }, {}],
    ["the drawing", {}, { renderWax: async () => fail() }],
    ["the painting", {}, { paintWax: fail }],
    ["the canvas", { newCanvas: () => fakeCanvas(false) }, {}],
  ])("keeps the ready-made picture when %s fails", async (_, swapOver, rendererOver) => {
    const { swap } = setUp(rendererOver);
    startSwap({ ...swap, ...swapOver });
    await settle();
    expect(swap.onDrawn).not.toHaveBeenCalled();
    expect(swap.onWaiting).toHaveBeenCalled();
  });

  it("ignores a drawing that comes after it was stopped", async () => {
    let finish = () => {};
    const { swap, pixels } = setUp({
      renderWax: () => new Promise((done) => (finish = () => done(pixels))),
    });
    const stop = startSwap(swap);
    await microtasks();
    stop();
    finish();
    await settle();
    expect(swap.onDrawn).not.toHaveBeenCalled();
    expect(swap.onWaiting).not.toHaveBeenCalled();
  });

  it("does not draw or report anything when stopped during the import", async () => {
    const { swap, renderer } = setUp();
    startSwap(swap)();
    startSwap({ ...swap, load: async () => fail() })();
    await settle();
    expect(renderer.renderWax).not.toHaveBeenCalled();
    expect(swap.onWaiting).not.toHaveBeenCalled();
  });

  it("gets pressed wax ready after blank wax, and nothing after the rest", async () => {
    const blank = ask({ state: "blank", hash: null });
    const { swap, renderer } = setUp({}, blank);
    startSwap(swap);
    await settle();
    expect(renderer.renderWax.mock.calls.map(([r]) => r.state)).toEqual(["blank", "pressed"]);
    expect(swap.onDrawn).toHaveBeenCalledOnce();
  });
});

describe("Wax.module.css", () => {
  const css = readFileSync(join(process.cwd(), "src/components/wax/Wax.module.css"), "utf8");
  const [normal, reduced] = css.split("@media (prefers-reduced-motion: reduce)");

  it("presses in 120 ms and seals in 700 ms", () => {
    for (const [name, time] of [["press", 120], ["seal", 700]] as const) {
      expect(normal).toMatch(new RegExp(`\\.${name}In \\{\\s*animation: wax-in ${time}ms`));
      expect(normal).toMatch(new RegExp(`\\.${name}Out \\{\\s*animation: wax-out ${time}ms`));
    }
  });

  it("cuts with reduced motion", () => {
    expect(reduced).toMatch(
      /\.pressIn,\s*\.pressOut,\s*\.sealIn,\s*\.sealOut \{\s*animation: none;/,
    );
    // What is left without the animation: the old layer is gone.
    expect(normal).toMatch(/\.pressOut,\s*\.sealOut \{\s*opacity: 0;/);
  });

  it("has the shadow from the design, along the outline", () => {
    expect(css).toContain("filter: drop-shadow(0 10px 14px rgb(0 0 0 / 0.35));");
  });
});
