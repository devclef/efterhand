// Static-markup tests for LetterCard and the stylesheet both cards share (spec
// 22, design.md "Cards"). The card shows the letter's wax, the opening date, a QR
// of the letter link, the link as text and the Fingerprint. It holds no key and
// no name. The wax draws itself in the browser only, so its props are recorded.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { browserTimeZone, formatLongDate } from "@/components/ui/letter-date";
import type { WaxProps } from "@/components/wax/Wax";
import { WRITE_COPY } from "@/components/write/copy";
import card from "@/lib/cards/card.module.css";
import { formatFingerprint } from "@/lib/seal-format";

import { BackupKeyCard } from "./BackupKeyCard";
import { LIVE_COPY } from "./copy";
import { LetterCard, type LetterCardProps } from "./LetterCard";
import styles from "./live.module.css";

const drawn = vi.hoisted(() => ({ wax: [] as unknown[] }));

vi.mock("@/components/wax/Wax", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/wax/Wax")>();
  return {
    ...original,
    Wax: (props: WaxProps) => {
      drawn.wax.push(props);
      return original.Wax(props);
    },
  };
});

beforeEach(() => {
  drawn.wax.length = 0;
});

const APP_ORIGIN = "https://letters.example";
const LETTER_ID = "abc123DEF456ghi789jk";
const OPENS_AT = "2026-11-02T12:00:00.000Z";
const ENVELOPE_HASH =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function html(more: Partial<LetterCardProps> = {}): string {
  return renderToStaticMarkup(
    createElement(LetterCard, {
      letterId: LETTER_ID,
      appOrigin: APP_ORIGIN,
      opensAt: OPENS_AT,
      envelopeHash: ENVELOPE_HASH,
      ...more,
    }),
  );
}

/** The words of the markup, one entry for each element that holds text. */
const wordsOf = (markup: string): string[] =>
  markup.split(/<[^>]*>/).filter((text) => text.trim() !== "");

describe("LetterCard", () => {
  it("shows the card heading", () => {
    const out = html();
    expect(out).toContain(LIVE_COPY.letterCardTitle);
  });

  it("shows the opening date in the browser's zone, with no time of day", () => {
    const date = formatLongDate(new Date(OPENS_AT), browserTimeZone());
    expect(date).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    expect(wordsOf(html())).toContain(`Opens ${date}`);
  });

  it("shows the link as text, built from APP_ORIGIN and the letter id", () => {
    expect(html()).toContain(`${APP_ORIGIN}/l/${LETTER_ID}`);
  });

  it("draws the QR code as an SVG with a single path and crisp edges", () => {
    const out = html();
    // The QR svg is the one under data-live-card-qr. The seal beside it adds paths of its own.
    const qr = out.slice(out.indexOf("data-live-card-qr"), out.indexOf("</svg>", out.indexOf("data-live-card-qr")));
    expect(out).toContain("<svg");
    expect(qr.match(/<path/g)).toHaveLength(1);
    expect(qr).toContain('shape-rendering="crispEdges"');
  });

  it("hides the QR from assistive tech, since the link text sits beside it", () => {
    expect(html()).toMatch(/data-live-card-qr="" aria-hidden="true"|aria-hidden="true" data-live-card-qr/);
  });

  it("offers a print button marked with the noPrint class", () => {
    const out = html();
    expect(out).toContain(LIVE_COPY.printCard);
    expect(out).toContain("data-live-print");
    expect(out).toContain(styles.noPrint);
  });

  it("prints the Fingerprint under the link, the same groups the Reveal shows", () => {
    const out = html();
    expect(out).toContain(LIVE_COPY.letterCardFingerprint);
    const fingerprint = formatFingerprint(ENVELOPE_HASH) as string;
    expect(out).toContain(fingerprint);
    const linkAt = out.indexOf(`${APP_ORIGIN}/l/${LETTER_ID}`);
    const fpAt = out.indexOf("data-live-card-fingerprint");
    expect(fpAt).toBeGreaterThan(linkAt);
  });

  it("offers Save the card as an image inside the print-hidden group", () => {
    const out = html();
    expect(out).toContain(LIVE_COPY.saveCardImage);
    expect(out).toContain("data-live-save-image");
    const at = out.indexOf("data-live-save-image");
    expect(out.lastIndexOf(styles.noPrint, at)).toBeGreaterThan(-1);
  });

  it("holds no key, fragment or sensitive text", () => {
    const out = html();
    expect(out).not.toContain("#k=");
    expect(out).not.toMatch(/[A-Z0-9]{4}-[A-Z0-9]{4}/);
    expect(out).not.toContain("<script");
  });

  it("says these things in this order and nothing else, so no key and no name", () => {
    expect(wordsOf(html())).toEqual([
      "Letter card",
      WRITE_COPY.cardOpens.replace("{date}", formatLongDate(new Date(OPENS_AT), browserTimeZone())),
      "Scan the code on or after that date. This card holds no key, so it is safe to keep anywhere.",
      `${APP_ORIGIN}/l/${LETTER_ID}`,
      LIVE_COPY.letterCardFingerprint,
      formatFingerprint(ENVELOPE_HASH),
      LIVE_COPY.printCard,
      LIVE_COPY.saveCardImage,
    ]);
  });

  it("puts the wax after the title and the QR code between the date and the hint", () => {
    const out = html();
    const places = [
      LIVE_COPY.letterCardTitle,
      "data-wax=",
      "Opens ",
      "data-live-card-qr",
      WRITE_COPY.cardHint,
      "data-live-card-link",
      "data-live-card-fingerprint",
      "data-live-print",
    ].map((text) => out.indexOf(text));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("marks the card with data-seal-hash, the hash the wax is drawn from", () => {
    expect(html()).toContain(`data-seal-hash="${ENVELOPE_HASH}"`);
    expect(drawn.wax).toHaveLength(1);
    expect(drawn.wax[0]).toMatchObject({ hash: ENVELOPE_HASH, state: "sealed" });
  });

  it("draws the wax with no shadow and nothing to read out", () => {
    const out = html();
    expect(drawn.wax[0]).toMatchObject({ shadow: false, alt: "" });
    expect(out).toMatch(/<img[^>]* alt=""/);
  });

  it("draws the wax in the letter's colour", () => {
    expect(html({ wax: "green" })).toContain('src="/wax/green-pressed.webp"');
  });

  it.each([undefined, null])("draws red wax when the colour is %s", (wax) => {
    expect(html({ wax })).toContain('src="/wax/red-pressed.webp"');
  });

  it("carries two seal marks, one on the card and one around the wax, and the paper surface", () => {
    const out = html();
    expect(out.match(/data-wax-seal=""/g)).toHaveLength(2);
    expect(out).toMatch(/<section[^>]*data-wax-seal=""/);
    expect(out).toMatch(/<div[^>]*data-wax-seal=""[^>]*><span[^>]*data-wax=/);
    expect(out).toContain('data-surface="paper"');
    expect(out).toContain('data-paper=""');
  });

  it("shows pressed wax, no Fingerprint and no data-seal-hash for a malformed hash", () => {
    const out = html({ envelopeHash: "not-a-hash" });
    expect(out).toContain('data-wax="pressed"');
    expect(out).not.toContain("data-seal-hash");
    expect(out).not.toContain("data-live-card-fingerprint");
    expect(out).not.toContain(LIVE_COPY.letterCardFingerprint);
    expect(out).not.toContain("not-a-hash");
  });
});

describe("card.module.css", () => {
  const css = readFileSync(join(process.cwd(), "src/lib/cards/card.module.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const [screen = "", print = ""] = css.split("@media print");

  /** The declarations of the rule whose whole selector is `selector`. */
  function rule(sheet: string, selector: string): string {
    for (const [, name = "", body = ""] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (name.trim().replace(/\s+/g, " ") === selector) return body.replace(/\s+/g, " ");
    }
    throw new Error(`no rule for ${selector}`);
  }

  /** WCAG contrast of a six-digit hex colour on white. */
  function onWhite(hex: string): number {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
  }

  it("is white with readable text of its own", () => {
    expect(rule(screen, ".card")).toContain("background: #ffffff");
    const colours = [...screen.matchAll(/[\s;{]color: ([^;]+);/g)].map(([, value = ""]) => value);
    expect(colours.length).toBeGreaterThan(2);
    for (const colour of colours) {
      expect(colour).toMatch(/^#[0-9a-f]{6}$/);
      expect(onWhite(colour), colour).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses Geist in two weights and nothing under 16 px", () => {
    const values = (property: string) =>
      [...css.matchAll(new RegExp(`${property}: ([^;]+);`, "g"))].map(([, value = ""]) => value);
    expect(new Set(values("font-family"))).toEqual(new Set(["var(--font-geist)"]));
    expect(new Set(values("font-weight"))).toEqual(new Set(["400", "500"]));
    for (const size of values("font-size")) {
      expect(size).toMatch(/^\d+px$/);
      expect(parseFloat(size)).toBeGreaterThanOrEqual(16);
    }
  });

  it("gives buttons a focus outline and at least 44 px", () => {
    expect(rule(screen, ".button:focus-visible")).toContain("outline: 2px solid #17181a");
    const height = /min-height: (\d+)px/.exec(rule(screen, ".button"))?.[1];
    expect(Number(height)).toBeGreaterThanOrEqual(44);
  });

  it("prints black on white", () => {
    expect(rule(print, ".card, .card *")).toContain("color: #000000");
    expect(rule(print, "html:has(.page), body:has(.page)")).toContain("background: #ffffff");
  });

  it("prints the card and nothing around it", () => {
    expect(rule(print, "body:has(.page) :not(.page, .page *, :has(.page))")).toContain("display: none");
    const around = rule(print, "body:has(.page), body :has(.page)");
    expect(around).toContain("min-height: 0");
    expect(around).toContain("margin: 0");
    expect(around).toContain("padding: 0");
  });

  it("counts both cards, so printing one never drops the other", () => {
    expect(html()).toMatch(new RegExp(`<section class="[^"]*${card.page}`));
    const backup = createElement(BackupKeyCard, {
      letterId: LETTER_ID,
      appOrigin: APP_ORIGIN,
      keyText: "ABCD-EFGH-JKMN-PQRS-TVWX-YZ",
    });
    expect(renderToStaticMarkup(backup)).toMatch(new RegExp(`<section class="[^"]*${card.page}`));
  });

  it("keeps each card whole and starts the second one on a new page", () => {
    expect(rule(print, ".page")).toContain("break-inside: avoid");
    expect(rule(print, ":is(.page, :has(.page)) ~ :is(.page, :has(.page))")).toContain("break-before: page");
  });

  it("prints the code at a fixed size a phone can scan", () => {
    const width = /(?:^| )width: (\d+)mm/.exec(rule(print, ".qr"))?.[1];
    expect(Number(width)).toBeGreaterThanOrEqual(40);
    expect(rule(print, ".qr")).toContain("max-width: none");
  });
});
