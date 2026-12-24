// The picture of a letter's wax seal: a height map, shaded once from the upper
// left and tinted with the wax colour.
//
// A port of `render` in .kiro/specs/22-one-of-a-kind/wax/reference.py. It
// matches that file's gallery by eye, not pixel by pixel, because the surface
// grain comes from another random generator.
//
// Everything down to `renderWaxSync` is plain arithmetic on typed arrays, so it
// runs in Node too and gives every device the same picture. Only `paintWax`
// touches a canvas. Load this file with a dynamic import(): it must not be part
// of a page's first load.

import {
  isEnvelopeHash,
  params,
  type WaxColour,
  type WaxParams,
  type WaxState,
} from "./params";

/** Every length below is in the reference's units: a square 1024 on a side. */
const UNITS = 1024;
const TAU = 2 * Math.PI;

/** Pictures wider than this many CSS pixels are drawn at the large size. */
const SMALL_MAX_CSS_PX = 160;
export type WorkingSize = 256 | 512;

export function workingSize(cssPx: number): WorkingSize {
  return cssPx > SMALL_MAX_CSS_PX ? 512 : 256;
}

const WAX_RGB: Record<WaxColour, readonly [number, number, number]> = {
  red: [0xa3, 0x20, 0x2c],
  blue: [0x3f, 0x5a, 0x9c],
  green: [0x3c, 0x7d, 0x62],
  ochre: [0xbd, 0x87, 0x2e],
  grey: [0x7b, 0x80, 0x89],
  bone: [0xcd, 0xc4, 0xb3],
};

/**
 * Gives the outline and grain when there is no valid hash. It is the "blank"
 * hash in the reference folder's assets.json, so the drawn wax has the same
 * outline as the ready-made pictures in public/wax. Its pattern is never drawn.
 */
const FALLBACK_HASH =
  "001c58b4c9c0db07004d74bb2f5a4d1e8fa4e45e9e661496d7fa5cb5f423687f";

export interface WaxRequest {
  /** The envelope hash. Without a valid one, no pattern is ever drawn. */
  readonly hash?: string | null;
  readonly wax: WaxColour;
  readonly state: WaxState;
  /** The width the picture is shown at, in CSS pixels. */
  readonly size: number;
}

/** Straight-alpha RGBA. Cached pictures are shared, so never write to `data`. */
export interface WaxPixels {
  readonly size: WorkingSize;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

interface Job {
  readonly shape: WaxParams;
  readonly wax: WaxColour;
  readonly state: WaxState;
  readonly size: WorkingSize;
  readonly key: string;
}

/** Settles what will be drawn: an invalid hash turns `sealed` into `pressed`. */
function resolve({ hash, wax, state, size }: WaxRequest): Job {
  const valid = isEnvelopeHash(hash);
  const drawn = state === "sealed" && !valid ? "pressed" : state;
  const work = workingSize(size);
  return {
    shape: params(valid ? hash : FALLBACK_HASH)!,
    wax,
    state: drawn,
    size: work,
    key: `${valid ? hash : "none"}|${wax}|${drawn}|${work}`,
  };
}

/** The key a picture is cached under. Equal keys mean equal pixels. */
export function waxKey(request: WaxRequest): string {
  return resolve(request).key;
}

// --- Work in small pieces ----------------------------------------------------

/** Work that pauses at each `yield`, so a frame can be drawn in between. */
type Steps<T> = Generator<void, T, void>;

/** Rows handled between two pauses. */
const BAND = 16;

function* inBands(rows: number, work: (from: number, to: number) => void): Steps<void> {
  for (let from = 0; from < rows; from += BAND) {
    work(from, Math.min(rows, from + BAND));
    yield;
  }
}

// --- Drawing helpers ---------------------------------------------------------

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The place of a pixel's middle, in reference units. */
const unitsAt = (pixel: number, scale: number) => pixel * scale + (scale - 1) / 2;

/** The same, measured from the centre, on a centred square `n` pixels wide. */
const fromCentre = (pixel: number, n: number, scale: number) =>
  (pixel - (n - 1) / 2) * scale - 0.5;

/** The inverse of `fromCentre`. */
const pixelAt = (offset: number, n: number, scale: number) =>
  (offset + 0.5) / scale + (n - 1) / 2;

/** A slow function of 0 to `max`, worked out once and read off in between. */
function table(max: number, fn: (x: number) => number): (x: number) => number {
  const steps = 2048;
  const values = new Float64Array(steps + 2);
  for (let i = 0; i < values.length; i++) values[i] = fn((i * max) / steps);
  const perUnit = steps / max;
  return (x) => {
    const scaled = x * perUnit;
    const at = scaled < 0 ? 0 : scaled > steps ? steps : scaled;
    const i = at | 0;
    return values[i] + (at - i) * (values[i + 1] - values[i]);
  };
}

/**
 * One box blur along each row, three times over, written with rows and columns
 * swapped. The box has soft ends (weight `end`), so any width is possible and
 * the blur is equally wide, in reference units, at both working sizes.
 */
function blurRowsSwapped(
  src: Float32Array, dst: Float32Array, n: number,
  radius: number, end: number, from: number, to: number,
): void {
  const reach = radius + 1;
  const pad = 3 * reach;
  const length = n + 2 * pad;
  const norm = 1 / (2 * radius + 1 + 2 * end);
  // Four arrays, not two swapped: three passes end in the last one.
  const lines = [0, 1, 2, 3].map(() => new Float64Array(length));
  for (let row = from; row < to; row++) {
    const start = row * n;
    lines[0].fill(src[start], 0, pad);
    lines[0].set(src.subarray(start, start + n), pad);
    lines[0].fill(src[start + n - 1], pad + n);
    for (let pass = 1; pass <= 3; pass++) {
      const a = lines[pass - 1];
      const b = lines[pass];
      const first = pass * reach;
      const last = length - first;
      let sum = 0;
      for (let i = first - radius; i < first + radius; i++) sum += a[i];
      for (let i = first; i < last; i++) {
        sum += a[i + radius];
        b[i] = (sum + end * (a[i - reach] + a[i + reach])) * norm;
        sum -= a[i - radius];
      }
    }
    const done = lines[3];
    for (let i = 0, out = row; i < n; i++, out += n) dst[out] = done[pad + i];
  }
}

/** Three box blurs that together spread as far as a Gaussian of `sigma` pixels. */
function* blur(src: Float32Array, n: number, sigma: number): Steps<Float32Array> {
  const variance = (sigma * sigma) / 3;
  const radius = Math.floor((Math.sqrt(12 * variance + 1) - 1) / 2);
  const width = 2 * radius + 1;
  const end =
    (variance * width - (radius * (radius + 1) * width) / 3) /
    (2 * ((radius + 1) ** 2 - variance));
  const swapped = new Float32Array(n * n);
  const out = new Float32Array(n * n);
  yield* inBands(n, (from, to) => blurRowsSwapped(src, swapped, n, radius, end, from, to));
  yield* inBands(n, (from, to) => blurRowsSwapped(swapped, out, n, radius, end, from, to));
  return out;
}

/** mulberry32: the same numbers from the same seed, on every device. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Coarse grids carry this many extra cells on each side. */
const MARGIN = 4;

/**
 * Adds a coarse grid (`cell` units a step, `g` cells wide with its margins) to
 * `out` as a smooth surface. The smooth curve is a cubic B-spline, itself a
 * blur with a variance of 1/3 cell².
 */
function* upsample(
  grid: Float32Array, g: number, cell: number,
  out: Float32Array, n: number, scale: number,
): Steps<void> {
  const cellOf = new Int32Array(n);
  const weights = new Float64Array(4 * n);
  for (let i = 0; i < n; i++) {
    const at = (unitsAt(i, scale) - (cell - 1) / 2) / cell + MARGIN;
    const f = at - Math.floor(at);
    cellOf[i] = Math.floor(at) - 1;
    weights[4 * i] = (1 - f) ** 3 / 6;
    weights[4 * i + 1] = (3 * f ** 3 - 6 * f ** 2 + 4) / 6;
    weights[4 * i + 2] = (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) / 6;
    weights[4 * i + 3] = f ** 3 / 6;
  }
  const wide = new Float32Array(g * n);
  yield* inBands(g, (from, to) => {
    for (let y = from; y < to; y++) {
      for (let x = 0; x < n; x++) {
        const c = y * g + cellOf[x];
        const w = 4 * x;
        wide[y * n + x] =
          grid[c] * weights[w] + grid[c + 1] * weights[w + 1] +
          grid[c + 2] * weights[w + 2] + grid[c + 3] * weights[w + 3];
      }
    }
  });
  yield* inBands(n, (from, to) => {
    for (let y = from; y < to; y++) {
      const w0 = weights[4 * y];
      const w1 = weights[4 * y + 1];
      const w2 = weights[4 * y + 2];
      const w3 = weights[4 * y + 3];
      for (let x = 0; x < n; x++) {
        const c = cellOf[y] * n + x;
        out[y * n + x] +=
          wide[c] * w0 + wide[c + n] * w1 + wide[c + 2 * n] * w2 + wide[c + 3 * n] * w3;
      }
    }
  });
}

/**
 * Adds soft noise to `height`: random values on a grid, blurred to `sigma`
 * units, scaled to a standard deviation of `amount`. The grid is `cell` units a
 * step at both working sizes, so both show the same bumps.
 */
function* addGrain(
  height: Float32Array, n: number, scale: number, random: () => number,
  cell: number, sigma: number, amount: number,
): Steps<void> {
  const total = (sigma / cell) ** 2;
  const gridSigma = Math.sqrt(total - 1 / 3);
  const g = UNITS / cell + 2 * MARGIN;
  const noise = new Float32Array(g * g);
  for (let i = 0; i < noise.length; i++) noise[i] = random() - 0.5;
  yield;
  const grid = yield* blur(noise, g, gridSigma);

  let sum = 0;
  let squares = 0;
  for (const v of grid) {
    sum += v;
    squares += v * v;
  }
  const mean = sum / grid.length;
  const deviation = Math.sqrt(squares / grid.length - mean * mean);
  const gain = amount / (deviation * (gridSigma / Math.sqrt(total)));
  for (let i = 0; i < grid.length; i++) grid[i] = gain * (grid[i] - mean);
  yield* upsample(grid, g, cell, height, n, scale);
}

/** A wide blur, done on a coarse grid because nothing small survives it. */
function* blurWide(src: Float32Array, n: number, scale: number, sigma: number): Steps<Float32Array> {
  const cell = 8;
  const block = cell / scale;
  const g = UNITS / cell + 2 * MARGIN;
  const grid = new Float32Array(g * g);
  const share = 1 / (block * block);
  yield* inBands(n, (from, to) => {
    for (let y = from; y < to; y++) {
      const row = (((y / block) | 0) + MARGIN) * g + MARGIN;
      for (let x = 0; x < n; x++) grid[row + ((x / block) | 0)] += share * src[y * n + x];
    }
  });
  // Averaging the blocks (1/12 cell²) and the smooth curve (1/3) blur it too.
  const soft = yield* blur(grid, g, Math.sqrt((sigma / cell) ** 2 - 5 / 12));
  const out = new Float32Array(n * n);
  yield* upsample(soft, g, cell, out, n, scale);
  return out;
}

/** Lowers `distance` to the distance from the line a-b, near that line only. */
function measureLine(
  distance: Float32Array, n: number, scale: number, reach: number,
  ax: number, ay: number, bx: number, by: number,
): void {
  const pixel = (offset: number) => pixelAt(offset, n, scale);
  const x0 = Math.max(0, Math.floor(pixel(Math.min(ax, bx) - reach)));
  const x1 = Math.min(n - 1, Math.ceil(pixel(Math.max(ax, bx) + reach)));
  const y0 = Math.max(0, Math.floor(pixel(Math.min(ay, by) - reach)));
  const y1 = Math.min(n - 1, Math.ceil(pixel(Math.max(ay, by) + reach)));
  const dx = bx - ax;
  const dy = by - ay;
  const squared = dx * dx + dy * dy || 1;
  for (let y = y0; y <= y1; y++) {
    const py = fromCentre(y, n, scale) - ay;
    for (let x = x0; x <= x1; x++) {
      const px = fromCentre(x, n, scale) - ax;
      const along = clamp01((px * dx + py * dy) / squared);
      const ex = px - along * dx;
      const ey = py - along * dy;
      const d = Math.sqrt(ex * ex + ey * ey);
      if (d < distance[y * n + x]) distance[y * n + x] = d;
    }
  }
}

type Point = readonly [angle: number, radius: number];

/** How far each point is from the nearest of `turns` turned copies of a path. */
function* measurePaths(
  n: number, scale: number, path: readonly Point[], turns: number, turn: number, reach: number,
): Steps<Float32Array> {
  const distance = new Float32Array(n * n).fill(UNITS);
  for (let i = 0; i < turns; i++) {
    const base = turn + (TAU * i) / turns;
    const points = path.map(([angle, radius]) => [
      radius * Math.cos(angle + base),
      radius * Math.sin(angle + base),
    ]);
    for (let j = 1; j < points.length; j++) {
      measureLine(distance, n, scale, reach,
        points[j - 1][0], points[j - 1][1], points[j][0], points[j][1]);
    }
    yield;
  }
  return distance;
}

/** 60 even steps from 0 to 1, as the reference draws its curves. */
const CURVE = Array.from({ length: 60 }, (_, i) => i / 59);

/** The raised pattern, 0 to 1 at each pixel. */
function* drawMotif(shape: WaxParams, n: number, scale: number): Steps<Float32Array> {
  const { count, spread } = shape;
  const turn = (TAU * shape.turn) / 256;
  const sign = shape.mirror ? -1 : 1;
  const out = new Float32Array(n * n);
  /** How much of a pixel lies inside an edge `inside` units away. */
  const cover = (inside: number) => clamp01(inside / scale + 0.5);

  const paint = (at: (dx: number, dy: number, r: number, i: number) => number) =>
    inBands(n, (from, to) => {
      for (let y = from; y < to; y++) {
        const dy = fromCentre(y, n, scale);
        for (let x = 0; x < n; x++) {
          const dx = fromCentre(x, n, scale);
          const r = Math.sqrt(dx * dx + dy * dy);
          // No motif reaches past 240 units.
          if (r < 240) out[y * n + x] = at(dx, dy, r, y * n + x);
        }
      }
    });
  const paintPaths = function* (path: readonly Point[], width: number): Steps<void> {
    const reach = width / 2 + scale;
    const distance = yield* measurePaths(n, scale, path, count, turn, reach);
    yield* paint((_dx, _dy, _r, i) => cover(width / 2 - distance[i]));
  };

  switch (shape.motif) {
    case "petal": {
      const half = ((0.62 + 0.045 * spread) * Math.PI) / count;
      const side = (k: number) =>
        CURVE.map((u): Point => [k * half * Math.sin(Math.PI * u), 44 + 178 * u]);
      yield* paintPaths([...side(1), ...side(-1).reverse()], 15);
      break;
    }
    case "wheel":
      yield* paintPaths([[0, 66], [0, 222]], 15);
      break;
    case "swirl": {
      const bend = sign * (0.6 + 0.12 * spread);
      yield* paintPaths(CURVE.map((u): Point => [bend * u, 52 + 170 * u]), 14);
      break;
    }
    case "rosette": {
      const away = 92 + 3 * spread;
      const radius = 220 - away;
      const middles = Array.from({ length: count }, (_, i) => {
        const a = turn + (TAU * i) / count;
        return [away * Math.cos(a), away * Math.sin(a)];
      });
      yield* paint((dx, dy) => {
        let nearest = UNITS;
        for (const [mx, my] of middles) {
          const ex = dx - mx;
          const ey = dy - my;
          nearest = Math.min(nearest, Math.abs(Math.sqrt(ex * ex + ey * ey) - radius));
        }
        return cover(7 - nearest);
      });
      break;
    }
    case "rings": {
      const step = 172 / (count - 1);
      const halfWidth = (13 + spread) / 2;
      yield* paint((dx, dy, r) => {
        const i = Math.max(0, Math.min(count - 1, Math.round((r - 48) / step)));
        const ring = cover(halfWidth - Math.abs(r - (48 + step * i)));
        // One gap in every ring but the innermost, so rings also turn.
        if (i === 0 || ring === 0) return ring;
        let off = (Math.atan2(dy, dx) - (turn + sign * i * (0.5 + 0.1 * spread))) % TAU;
        if (off < 0) off += TAU;
        return Math.min(ring, cover(Math.min(off, TAU - off) * r - 26));
      });
      break;
    }
    case "wave": {
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      const gap = 400 / (count + 1);
      const rise = 12 + 2 * spread;
      yield* paint((dx, dy, r) => {
        const u = dx * c + dy * s;
        const v = dy * c - dx * s - rise * Math.sin((sign * u) / 36);
        const middle = (count - 1) / 2;
        const i = Math.max(0, Math.min(count - 1, Math.round(v / gap + middle)));
        return Math.min(cover(8 - Math.abs(v - gap * (i - middle))), cover(222 - r));
      });
      break;
    }
  }

  if (shape.centre !== 0 && shape.motif !== "rings" && shape.motif !== "wave") {
    yield* paint((_dx, _dy, r, i) =>
      Math.max(out[i], cover(shape.centre === 1 ? 17.5 - r : 6.5 - Math.abs(r - 22))));
  }
  return out;
}

/** The 32 beads around the pattern, 0 to 1 at each pixel. */
function drawBeads(shape: WaxParams, n: number, scale: number): Float32Array {
  const out = new Float32Array(n * n);
  shape.beads.forEach((large, i) => {
    const angle = (TAU * i) / 32 - Math.PI / 2;
    const radius = large ? 9 : 3.5;
    const cx = 260 * Math.cos(angle);
    const cy = 260 * Math.sin(angle);
    const reach = radius + scale;
    const y1 = Math.ceil(pixelAt(cy + reach, n, scale));
    const x1 = Math.ceil(pixelAt(cx + reach, n, scale));
    for (let y = Math.floor(pixelAt(cy - reach, n, scale)); y <= y1; y++) {
      for (let x = Math.floor(pixelAt(cx - reach, n, scale)); x <= x1; x++) {
        const d = Math.hypot(fromCentre(x, n, scale) - cx, fromCentre(y, n, scale) - cy);
        const v = clamp01((radius - d) / scale + 0.5);
        if (v > out[y * n + x]) out[y * n + x] = v;
      }
    }
  });
  return out;
}

// --- The picture ---------------------------------------------------------------

function unit(x: number, y: number, z: number): [number, number, number] {
  const length = Math.sqrt(x * x + y * y + z * z);
  return [x / length, y / length, z / length];
}

/** From the upper left. */
const LIGHT = unit(-0.5, -0.62, 0.6);
/** Halfway between the light and the eye. */
const HALFWAY = unit(LIGHT[0], LIGHT[1], LIGHT[2] + 1);
/** The width of the square that holds the pattern and the beads. */
const RELIEF_UNITS = 600;
const SHINE_TINT = [1, 0.96, 0.92] as const;

/** Read by square root, which spreads the dark end out evenly. */
const gamma = table(1, (root) => 255 * root ** (2 / 2.2));
/** Linear light to a screen value, 0 to 255. */
const channel = (linear: number) => gamma(Math.sqrt(linear));

function* renderSteps({ shape, wax, state, size: n }: Job): Steps<WaxPixels> {
  const scale = UNITS / n;
  const height = new Float32Array(n * n);
  /** Distance inside the outer edge; negative outside it. */
  const inside = new Float32Array(n * n);

  // The pattern and the beads end 285 units out, so only that square is drawn.
  const m = RELIEF_UNITS / scale;
  const reliefStart = (n - m) / 2;
  let relief: Float32Array | null = null;
  let beads: Float32Array | null = null;
  if (state === "sealed") {
    const motif = yield* drawMotif(shape, m, scale);
    relief = yield* blur(motif, m, 5 / scale);
    beads = yield* blur(drawBeads(shape, m, scale), m, 3.5 / scale);
  }

  const waves = shape.outline.map(([k, amp, phase]) => ({
    k,
    amp: (26 * (0.4 + (0.6 * amp) / 255)) / k ** 1.1,
    phase: (TAU * phase) / 256,
  }));
  const edgeAt = table(TAU, (angle) =>
    waves.reduce((edge, w) => edge + w.amp * Math.sin(w.k * (angle - Math.PI) + w.phase), 432));
  /** The rounded edge of the puddle. */
  const rimAt = table(UNITS / 2, (inward) => 46 * (1 - Math.exp(-inward / 26)));
  const flatAt = table(UNITS, (r) => 1 / (1 + Math.exp((r - 306) / 7)));
  const middleAt = table(UNITS, state === "blank"
    ? (r) => 9 * Math.exp(-((r / 250) ** 2))
    // The recess the press leaves, and the lip it squeezes up.
    : (r) => 16 * Math.exp(-(((r - 330) / 20) ** 2)) - 30 / (1 + Math.exp((r - 306) / 7)));
  yield;
  yield* inBands(n, (from, to) => {
    for (let y = from; y < to; y++) {
      const dy = fromCentre(y, n, scale);
      const reliefRow = (y - reliefStart) * m - reliefStart;
      const inRelief = relief !== null && y >= reliefStart && y < reliefStart + m;
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const dx = fromCentre(x, n, scale);
        const r = Math.sqrt(dx * dx + dy * dy);
        const inward = edgeAt(Math.atan2(dy, dx) + Math.PI) - r;
        inside[i] = inward;
        height[i] = rimAt(inward) + middleAt(r);
        if (inRelief && x >= reliefStart && x < reliefStart + m) {
          const at = reliefRow + x;
          height[i] += (15 * relief![at] + 13 * beads![at]) * flatAt(r);
        }
      }
    }
  });

  const random = mulberry32(shape.grain);
  yield* addGrain(height, n, scale, random, 16, 34, 2.2);
  yield* addGrain(height, n, scale, random, 8, 9, 0.25);

  const surface = yield* blur(height, n, 2.5 / scale);
  const around = yield* blurWide(surface, n, scale, 22);

  const [red, green, blue] = WAX_RGB[wax].map((v) => (v / 255) ** 2.2);
  const data = new Uint8ClampedArray(4 * n * n);
  // Heights are in units, so the slope is too: divide by units, not pixels.
  const slope = 1.5 / (2 * scale);
  yield* inBands(n, (from, to) => {
    for (let y = from; y < to; y++) {
      const up = y > 0 ? -n : 0;
      const down = y < n - 1 ? n : 0;
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const alpha = clamp01(inside[i] / scale + 0.5);
        if (alpha === 0) continue;
        const left = x > 0 ? -1 : 0;
        const right = x < n - 1 ? 1 : 0;
        const gx = slope * (surface[i + right] - surface[i + left]);
        const gy = slope * (surface[i + down] - surface[i + up]);
        const nz = 1 / Math.sqrt(1 + gx * gx + gy * gy);
        const lit = clamp01(nz * (LIGHT[2] - gx * LIGHT[0] - gy * LIGHT[1]));
        const shine = clamp01(nz * (HALFWAY[2] - gx * HALFWAY[0] - gy * HALFWAY[1]));
        const hollow = 1 + (surface[i] - around[i]) / 46;
        const body = (0.2 + 1.25 * lit) * Math.min(1.12, Math.max(0.55, hollow));
        // shine ** 38 and shine ** 9, by multiplying.
        const s2 = shine * shine;
        const s4 = s2 * s2;
        const s8 = s4 * s4;
        const s16 = s8 * s8;
        const gloss = 0.16 * s16 * s16 * s4 * s2 + 0.08 * s8 * shine;
        data[4 * i] = channel(red * body + gloss * SHINE_TINT[0]);
        data[4 * i + 1] = channel(green * body + gloss * SHINE_TINT[1]);
        data[4 * i + 2] = channel(blue * body + gloss * SHINE_TINT[2]);
        data[4 * i + 3] = 255 * alpha;
      }
    }
  });
  return { size: n, data };
}

/** Draws in one go, without the cache. For tests and scripts, not for pages. */
export function renderWaxSync(request: WaxRequest): WaxPixels {
  const steps = renderSteps(resolve(request));
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

// --- Split over frames -----------------------------------------------------------

/** Work stops for the next frame after this long. One band is much shorter. */
const SLICE_MS = 8;

/** The next frame, or the next task where no frames come (Node, a hidden tab). */
function nextFrame(): Promise<void> {
  return new Promise((done) => {
    if (typeof requestAnimationFrame === "function" && !document.hidden) {
      requestAnimationFrame(() => done());
    } else {
      setTimeout(done, 0);
    }
  });
}

async function runSplit(job: Job): Promise<WaxPixels> {
  const steps = renderSteps(job);
  for (;;) {
    await nextFrame();
    // The clock only decides when to pause. It never reaches a pixel.
    const pauseAt = performance.now() + SLICE_MS;
    do {
      const step = steps.next();
      if (step.done) return step.value;
    } while (performance.now() < pauseAt);
  }
}

/** Draws over several frames, without the cache. Same bytes as the sync path. */
export function renderWaxSplit(request: WaxRequest): Promise<WaxPixels> {
  return runSplit(resolve(request));
}

// --- Cache -------------------------------------------------------------------------

/** 16 large pictures or 64 small ones. The oldest used goes first. */
const CACHE_MAX_BYTES = 16 * 1024 * 1024;
const cache = new Map<string, WaxPixels>();
let cacheBytes = 0;
const pending = new Map<string, Promise<WaxPixels>>();
/** Renders wait for each other, so a page of seals never shares one frame. */
let queue: Promise<unknown> = Promise.resolve();

function remember(key: string, pixels: WaxPixels): void {
  cache.set(key, pixels);
  cacheBytes += pixels.data.byteLength;
  for (const [oldest, { data }] of cache) {
    if (cacheBytes <= CACHE_MAX_BYTES) break;
    cache.delete(oldest);
    cacheBytes -= data.byteLength;
  }
}

/** The picture for a request, from the cache or drawn over several frames. */
export function renderWax(request: WaxRequest): Promise<WaxPixels> {
  const job = resolve(request);
  const { key } = job;

  const known = cache.get(key);
  if (known) {
    cache.delete(key);
    cache.set(key, known);
    return Promise.resolve(known);
  }

  const running = pending.get(key);
  if (running) return running;

  const drawing = queue
    .then(() => runSplit(job))
    .then((pixels) => {
      remember(key, pixels);
      return pixels;
    })
    .finally(() => pending.delete(key));
  pending.set(key, drawing);
  queue = drawing.catch(() => undefined);
  return drawing;
}

/** Puts a picture on a canvas. The canvas's own CSS sets the size it shows at. */
export function paintWax(canvas: HTMLCanvasElement, { size, data }: WaxPixels): void {
  canvas.width = size;
  canvas.height = size;
  canvas.getContext("2d")?.putImageData(new ImageData(data, size, size), 0, 0);
}
