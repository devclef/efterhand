import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BrokenWax, copyCanvas, halvesOf } from "./BrokenWax";
import { crackX, LEFT_CLIP, RIGHT_CLIP } from "./crack";
import { firstView, moveTo, type Request } from "./swap";

const HASH = "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334";
const count = (html: string, what: RegExp) => (html.match(what) ?? []).length;

/** The markup without the preload hint that React puts in front of it. */
const markup = (element: ReactElement) =>
  renderToStaticMarkup(element).replace(/^(<link rel="preload"[^>]*>)+/, "");

type Point = readonly [x: number, y: number];

function pointsOf(clip: string): Point[] {
  const inside = /^polygon\((.*)\)$/.exec(clip)![1];
  return inside.split(",").map((pair) => {
    const [, x, y] = /^([\d.]+)% ([\d.]+)%$/.exec(pair)!;
    return [Number(x), Number(y)];
  });
}

/** The shoelace formula. */
function area(points: Point[]): number {
  const twice = points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    return sum + x * nextY - nextX * y;
  }, 0);
  return Math.abs(twice) / 2;
}

describe("the crack", () => {
  // Worked out apart from the code, from the formula in design.md.
  it.each([
    [0, 521.2562],
    [100, 515.2809],
    [512, 510.9558],
    [777, 518.3526],
    [1024, 506.2213],
  ])("is where the formula puts it at height %i", (y, x) => {
    expect(crackX(y)).toBeCloseTo(x, 3);
  });

  const left = pointsOf(LEFT_CLIP);
  const right = pointsOf(RIGHT_CLIP);
  const shared = left.slice(1, -1);

  it("is followed by the clip shapes from top to bottom", () => {
    expect(shared[0][1]).toBe(0);
    expect(shared.at(-1)![1]).toBe(100);
    for (const [i, [x, y]] of shared.entries()) {
      const height = i * 8;
      expect(Math.abs(y - (height / 1024) * 100)).toBeLessThanOrEqual(0.0051);
      expect(Math.abs(x - (crackX(height) / 1024) * 100)).toBeLessThanOrEqual(0.0051);
    }
  });

  it("stays within 1 unit of the curve between the points", () => {
    for (let y = 0; y < 1024; y += 8) {
      expect(Math.abs((crackX(y) + crackX(y + 8)) / 2 - crackX(y + 4))).toBeLessThan(1);
    }
  });

  it("is the same line in both halves, which together are the whole square", () => {
    expect(right.slice(1, -1)).toEqual(shared);
    expect([left[0], left.at(-1)]).toEqual([[0, 0], [0, 100]]);
    expect([right[0], right.at(-1)]).toEqual([[100, 0], [100, 100]]);
    expect(area(left) + area(right)).toBeCloseTo(100 * 100, 6);
  });
});

describe("BrokenWax on the server", () => {
  const html = markup(
    <BrokenWax hash={HASH} wax="blue" size={240} alt="Broken blue wax seal" />,
  );

  it("shows the same ready-made picture in two halves", () => {
    const sources = [...html.matchAll(/<img[^>]*src="([^"]*)"/g)].map(([, src]) => src);
    expect(sources).toEqual(["/wax/blue-pressed.webp", "/wax/blue-pressed.webp"]);
    expect(existsSync(join(process.cwd(), "public", sources[0]))).toBe(true);
    expect(count(html, /width="240" height="240"/g)).toBe(2);
    expect(html).toContain(`style="clip-path:${LEFT_CLIP}"`);
    expect(html).toContain(`style="clip-path:${RIGHT_CLIP}"`);
    expect(html).not.toMatch(/<canvas|data:|blob:/);
  });

  it("is one wax, on the outer element", () => {
    expect(count(html, /data-wax/g)).toBe(1);
    expect(html).toMatch(/^<span[^>]*data-wax="broken"/);
  });

  it("says the alt text once and hides both halves", () => {
    expect(count(html, /Broken blue wax seal/g)).toBe(1);
    expect(html).toMatch(/^<span[^>]*role="img" aria-label="Broken blue wax seal"/);
    expect(count(html, /<span class="[^"]*half[^"]*" aria-hidden="true"/g)).toBe(2);
    expect(count(html, /<img[^>]*alt=""/g)).toBe(2);
  });

  it("is decoration with an empty alt", () => {
    const quiet = markup(<BrokenWax hash={HASH} wax="blue" size={240} alt="" />);
    expect(quiet).not.toMatch(/role=|aria-label/);
    expect(count(quiet, /aria-hidden="true"/g)).toBe(2);
  });

  it.each([undefined, null, "", "abc", HASH.toUpperCase()])(
    "breaks pressed wax with the hash %j",
    (hash) => {
      const broken = markup(<BrokenWax hash={hash} size={240} alt="" />);
      expect(count(broken, /src="\/wax\/red-pressed\.webp"/g)).toBe(2);
      expect(broken).toMatch(/^<span[^>]*data-wax="broken"/);
    },
  );

  it("has the shadow outside the clips, unless it is turned off", () => {
    expect(count(html, /shadow/g)).toBe(1);
    expect(html).toMatch(/^<span class="[^"]*shadow/);
    expect(
      markup(<BrokenWax hash={HASH} size={240} alt="" shadow={false} />),
    ).not.toContain("shadow");
  });
});

describe("the drawn picture", () => {
  const request: Request = { hash: HASH, wax: "blue", state: "sealed", size: 240 };
  const canvas = { width: 512, height: 512 } as HTMLCanvasElement;
  const drawn = moveTo(firstView(request), { shows: "sealed", wax: "blue", hash: HASH, canvas });

  it("is copied for the second half, not drawn again", () => {
    const drawImage = vi.fn();
    const blank = { getContext: () => ({ drawImage }) } as unknown as HTMLCanvasElement;
    expect(copyCanvas(canvas, () => blank)).toBe(blank);
    expect(blank).toMatchObject({ width: 512, height: 512 });
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(canvas, 0, 0);
  });

  it("takes over in both halves at once, without a fade", () => {
    expect(drawn.motion).toBe("seal");
    const copy = {} as HTMLCanvasElement;
    const [left, right] = halvesOf(drawn, copy);
    expect(left.current.canvas).toBe(canvas);
    expect(right.current.canvas).toBe(copy);
    for (const half of [left, right]) {
      expect(half).toMatchObject({ previous: null, motion: null });
    }
  });

  it("is left out of both halves when it cannot be copied", () => {
    const useless = { getContext: () => null } as unknown as HTMLCanvasElement;
    expect(copyCanvas(canvas, () => useless)).toBeNull();
    const [left, right] = halvesOf(drawn, null);
    expect(left).toEqual(right);
    expect(left.current.canvas).toBeNull();
  });
});

describe("BrokenWax.module.css", () => {
  const css = readFileSync(
    join(process.cwd(), "src/components/wax/BrokenWax.module.css"),
    "utf8",
  );
  const [normal, reduced] = css.split("@media (prefers-reduced-motion: reduce)");

  it.each([
    ["left", "-22px", "-5deg"],
    ["right", "22px", "5deg"],
  ])("parts the %s half once in 600 ms and leaves it there", (half, way, turn) => {
    // The rule itself holds the end state. The keyframes only say where it starts.
    expect(normal).toMatch(
      new RegExp(
        `\\.${half} \\{\\s*transform: translateX\\(${way}\\) rotate\\(${turn}\\);` +
          `\\s*animation: wax-part 600ms ease-out 1;\\s*\\}`,
      ),
    );
  });

  it("starts whole and never loops", () => {
    expect(normal).toMatch(
      /@keyframes wax-part \{\s*from \{\s*transform: translateX\(0\) rotate\(0deg\);\s*\}\s*\}/,
    );
    expect(css).not.toMatch(/infinite|alternate|transition/);
  });

  it("shows the halves apart at once with reduced motion", () => {
    expect(reduced).toMatch(/\.left,\s*\.right \{\s*animation: none;\s*\}/);
    expect(reduced).not.toContain("transform");
  });
});
