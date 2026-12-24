// The letter card and the backup key card as PNG files (spec 22, design.md
// "Cards" and "Sealed").
//
// The picture is painted on a canvas. The CSP lets the page load no data: or
// blob: image, and an SVG file on its own would not carry Geist. A canvas needs
// neither. Everything happens in the browser: nothing is uploaded or stored.
// The backup key passes through here, so no error may hold a card's text.
//
// `layoutCard` is plain arithmetic and runs in Node. `paintCard` only draws what
// the layout says. Import this file directly, not through ./index, so pages
// without a card do not load it.

import type { WaxColour } from "@/components/wax/params";
import { readyMade, readyMadeSrc, toRequest, type Renderer } from "@/components/wax/swap";
import { BRAND } from "@/lib/brand";

import { DEFAULT_QUIET_ZONE, type QrPath } from "./qr-svg";

/** Canvas pixels for each unit of the layout. One unit is one CSS pixel. */
export const CARD_SCALE = 2;
export const CARD_WIDTH = 516;
export const CARD_PADDING = 34;

const INNER_WIDTH = CARD_WIDTH - 2 * CARD_PADDING;
const WAX_SIZE = 88;
const WAX_GAP = 12;
/** The widest code, with its white border. A code with a key has more squares. */
const QR_WIDTH = 186;
const QR_KEY_WIDTH = 204;
const QR_GAP = 4;

const INK = "#17181a";
const MUTED = "#55585e";
const WHITE = "#ffffff";

/** Geist's own ascent and descent, as shares of the font size. */
const ASCENT = 1.005;
const DESCENT = 0.295;

export interface TextStyle {
  readonly size: number;
  readonly weight: 400 | 500;
  /** A multiple of the size. */
  readonly lineHeight: number;
  /** Letter spacing, in em. */
  readonly tracking: number;
  readonly colour: string;
}

/** The same styles as card.module.css. */
const TITLE: TextStyle = { size: 30, weight: 500, lineHeight: 1.2, tracking: -0.035, colour: INK };
const DATE: TextStyle = { size: 21, weight: 500, lineHeight: 1.3, tracking: 0, colour: INK };
const KEY: TextStyle = { size: 24, weight: 500, lineHeight: 1.4, tracking: 0.02, colour: INK };
const BODY: TextStyle = { size: 16, weight: 400, lineHeight: 1.5, tracking: 0, colour: INK };
const SMALL: TextStyle = { ...BODY, colour: MUTED };

/** What a card says, in the order it says it. */
export interface CardContent {
  readonly title: string;
  readonly opens: string;
  readonly qr: QrPath;
  /** The backup key, one entry for each line. Only the backup key card has it. */
  readonly keyLines?: readonly string[];
  readonly hint: string;
  readonly link: string;
  readonly fingerprint?: { readonly label: string; readonly text: string };
  /** The letter's wax. Only the letter card has it. */
  readonly wax?: { readonly hash: string; readonly colour?: WaxColour | null };
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface TextLine extends Box {
  readonly text: string;
  readonly baseline: number;
  readonly style: TextStyle;
}

export interface CardLayout {
  readonly width: number;
  readonly height: number;
  readonly lines: readonly TextLine[];
  /** `module` is the side of one square of the code. The box holds the white border. */
  readonly qr: Box & { readonly module: number; readonly d: string };
  readonly wax: Box | null;
}

/** The width of a text in a style, in layout units. */
export type Measure = (text: string, style: TextStyle) => number;

/** Breaks at spaces, and inside a word only when the word alone is too wide. */
export function wrapText(text: string, maxWidth: number, width: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ").filter(Boolean)) {
    const joined = line === "" ? word : `${line} ${word}`;
    if (width(joined) <= maxWidth) {
      line = joined;
      continue;
    }
    if (line !== "") lines.push(line);
    line = "";
    for (const character of word) {
      if (line !== "" && width(line + character) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

/** Where everything goes, in the order of the card on screen. */
export function layoutCard(content: CardContent, measure: Measure): CardLayout {
  const lines: TextLine[] = [];
  let y = CARD_PADDING;

  const put = (text: string, style: TextStyle, maxWidth = INNER_WIDTH): void => {
    const height = style.size * style.lineHeight;
    const baseline = (height + (ASCENT - DESCENT) * style.size) / 2;
    for (const part of wrapText(text, maxWidth, (piece) => measure(piece, style))) {
      const width = measure(part, style);
      lines.push({ text: part, style, x: CARD_PADDING, y, width, height, baseline: y + baseline });
      y += height;
    }
  };

  const wax: Box | null = content.wax
    ? { x: CARD_WIDTH - CARD_PADDING - WAX_SIZE, y, width: WAX_SIZE, height: WAX_SIZE }
    : null;
  put(content.title, TITLE, wax ? INNER_WIDTH - WAX_SIZE - WAX_GAP : INNER_WIDTH);
  if (wax) y = Math.max(y, wax.y + wax.height);

  y += 16;
  put(content.opens, DATE);

  // Whole canvas pixels for each square and for the corner, so every edge is sharp.
  const { side, d } = content.qr;
  const widest = content.keyLines ? QR_KEY_WIDTH : QR_WIDTH;
  const square = Math.max(2, Math.floor((widest * CARD_SCALE) / side)) / CARD_SCALE;
  const qr = {
    // The white border hangs into the padding, so the squares line up with the text.
    x: Math.max(0, CARD_PADDING - DEFAULT_QUIET_ZONE * square),
    y: Math.ceil(y + QR_GAP),
    width: side * square,
    height: side * square,
    module: square,
    d,
  };
  y = qr.y + qr.height + QR_GAP;

  if (content.keyLines) {
    y += 8;
    for (const line of content.keyLines) put(line, KEY);
    y += 16;
  }
  put(content.hint, SMALL);
  y += 24;
  put(content.link, BODY);
  if (content.fingerprint) {
    y += 16;
    put(content.fingerprint.label, SMALL);
    put(content.fingerprint.text, BODY);
  }

  return { width: CARD_WIDTH, height: Math.ceil(y + CARD_PADDING), lines, qr, wax };
}

function setStyle(ctx: CanvasRenderingContext2D, style: TextStyle, family: string): void {
  ctx.font = `${style.weight} ${style.size}px ${family}`;
  // Browsers without letterSpacing ignore it, for measuring and drawing alike.
  ctx.letterSpacing = `${style.tracking * style.size}px`;
}

/** Draws a layout on a canvas of `CARD_SCALE` times its size. */
export function paintCard(
  ctx: CanvasRenderingContext2D,
  layout: CardLayout,
  family: string,
  wax: CanvasImageSource | null,
): void {
  ctx.setTransform(CARD_SCALE, 0, 0, CARD_SCALE, 0, 0);
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, layout.width, layout.height);

  if (layout.wax && wax) {
    const { x, y, width, height } = layout.wax;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(wax, x, y, width, height);
  }

  ctx.textBaseline = "alphabetic";
  for (const line of layout.lines) {
    setStyle(ctx, line.style, family);
    ctx.fillStyle = line.style.colour;
    ctx.fillText(line.text, line.x, line.baseline);
  }

  const { x, y, module, d } = layout.qr;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(module, module);
  ctx.fillStyle = "#000000";
  ctx.fill(new Path2D(d));
  ctx.restore();
}

/** The browser calls saving needs. A test passes fakes. */
export interface CardImageEnv {
  newCanvas(): HTMLCanvasElement;
  loadFont(font: string): Promise<unknown>;
  loadRenderer(): Promise<Renderer>;
  /** Loads a picture from this site. */
  loadPicture(src: string): Promise<CanvasImageSource>;
  saveBlob(blob: Blob, fileName: string): void;
}

/** The letter's own wax, as the page draws it, or the ready-made picture if that fails. */
async function waxPicture(
  { hash, colour }: NonNullable<CardContent["wax"]>,
  env: CardImageEnv,
): Promise<CanvasImageSource> {
  const request = toRequest({ hash, wax: colour, state: "sealed", size: WAX_SIZE });
  try {
    const { renderWax, paintWax } = await env.loadRenderer();
    const pixels = await renderWax(request);
    const canvas = env.newCanvas();
    if (!canvas.getContext("2d")) throw new Error("no 2d canvas");
    paintWax(canvas, pixels);
    return canvas;
  } catch {
    return env.loadPicture(readyMadeSrc(readyMade(request)));
  }
}

/**
 * Paints a card and saves it as a PNG file. `fontFamily` is the computed one of
 * the card on the page, because next/font renames Geist. Rejects when the
 * picture cannot be made.
 */
export async function saveCardImage(
  content: CardContent,
  fileName: string,
  fontFamily: string,
  env: CardImageEnv = browserEnv,
): Promise<void> {
  // Only the first family. The rest are fallbacks, and loading one that is not
  // on the device fails. Without Geist the picture gets the page's fallback too.
  const geist = fontFamily.split(",")[0].trim();
  const [wax] = await Promise.all([
    content.wax ? waxPicture(content.wax, env) : null,
    ...[400, 500].map((weight) => env.loadFont(`${weight} 16px ${geist}`).catch(() => undefined)),
  ]);

  const canvas = env.newCanvas();
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d canvas");
  const layout = layoutCard(content, (text, style) => {
    setStyle(ctx, style, fontFamily);
    return ctx.measureText(text).width;
  });
  // Setting the size clears the canvas and its styles, so it comes before the painting.
  canvas.width = layout.width * CARD_SCALE;
  canvas.height = layout.height * CARD_SCALE;
  paintCard(ctx, layout, fontFamily, wax as CanvasImageSource | null);

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("no picture");
  env.saveBlob(blob, fileName);
}

/** The file name of a card's picture. It holds the letter id and never the key. */
export function cardImageFileName(card: "letter-card" | "backup-key-card", letterId: string): string {
  return `${BRAND.fileSlug}-${card}-${letterId.replace(/[^A-Za-z0-9-]/g, "")}.png`;
}

/** Some browsers read the file a moment after the click, so the URL lives this long. */
const REVOKE_AFTER_MS = 10_000;

const browserEnv: CardImageEnv = {
  newCanvas: () => document.createElement("canvas"),
  loadFont: (font) => document.fonts.load(font),
  loadRenderer: () => import("@/components/wax/render"),
  loadPicture: async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  },
  saveBlob: (blob, fileName) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
  },
};
