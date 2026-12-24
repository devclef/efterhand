// Tests for the backup key card (spec 22, design.md "Cards"). Static markup
// through renderToStaticMarkup, as the other live tests do. The key is a fixed
// 27-character string, so the output is deterministic.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { browserTimeZone, formatLongDate } from "@/components/ui/letter-date";
import { WRITE_COPY } from "@/components/write/copy";
import { encodeQr, qrPath } from "@/lib/cards";
import card from "@/lib/cards/card.module.css";

import { BackupKeyCard, backupKeyFragmentUrl, type BackupKeyCardProps } from "./BackupKeyCard";
import { LIVE_COPY } from "./copy";
import { letterLinkText } from "./keepsake-files";
import live from "./live.module.css";

const APP_ORIGIN = "https://letters.example";
const LETTER_ID = "abc123letterid00";
const KEY = "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A";
const GROUPS = ["3ABC", "DEFG", "HJKM", "NPQR", "STVW", "XYZ0", "12A"];
const OPENS_AT = "2026-11-02T12:00:00.000Z";

function renderCard(more: Partial<BackupKeyCardProps> = {}): string {
  return renderToStaticMarkup(
    createElement(BackupKeyCard, {
      letterId: LETTER_ID,
      appOrigin: APP_ORIGIN,
      keyText: KEY,
      ...more,
    }),
  );
}

/** The words of the markup, one entry for each element that holds text. */
const wordsOf = (markup: string): string[] =>
  markup.split(/<[^>]*>/).filter((text) => text.trim() !== "");

describe("backupKeyFragmentUrl", () => {
  it("puts the key without hyphens after #k= on the letter link", () => {
    expect(backupKeyFragmentUrl(APP_ORIGIN, LETTER_ID, KEY)).toBe(
      `${APP_ORIGIN}/l/${LETTER_ID}#k=3ABCDEFGHJKMNPQRSTVWXYZ012A`,
    );
  });

  it("has no hyphen in the fragment", () => {
    const url = backupKeyFragmentUrl(APP_ORIGIN, LETTER_ID, KEY);
    expect(url.slice(url.indexOf("#k="))).not.toContain("-");
  });
});

describe("BackupKeyCard — static markup", () => {
  it("says these things in this order and nothing else, so no name", () => {
    const date = formatLongDate(new Date(OPENS_AT), browserTimeZone());
    expect(wordsOf(renderCard({ opensAt: OPENS_AT }))).toEqual([
      "Backup key card",
      `Opens the letter on its own after ${date}`,
      ...GROUPS,
      "Keep it like a house key. Anyone who holds this card can open the letter. Efterhand cannot replace it.",
      letterLinkText(APP_ORIGIN, LETTER_ID),
      LIVE_COPY.printCard,
      WRITE_COPY.saveImage,
    ]);
  });

  it.each([undefined, ""])("names no date when opensAt is %j", (opensAt) => {
    const out = renderCard({ opensAt });
    expect(wordsOf(out)[1]).toBe(LIVE_COPY.backupCardWhat);
    expect(out).not.toContain("{date}");
    expect(out).not.toContain(WRITE_COPY.backupCardOpens.replace("{date}", ""));
  });

  it("puts the code between the date and the key", () => {
    const out = renderCard({ opensAt: OPENS_AT });
    const places = [
      "Opens the letter",
      "data-live-backup-qr",
      "data-live-key",
      WRITE_COPY.backupCardKeep,
      "data-live-card-link",
      "data-live-print",
    ].map((text) => out.indexOf(text));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((x, y) => x - y));
  });

  it("draws the code of the link with the key", () => {
    const { side, d } = qrPath(encodeQr(backupKeyFragmentUrl(APP_ORIGIN, LETTER_ID, KEY), "M"));
    const out = renderCard();
    expect(out).toContain(`viewBox="0 0 ${side} ${side}"`);
    expect(out).toContain(`d="${d}"`);
  });

  it("shows the letter link as text", () => {
    const html = renderCard();
    expect(html).toContain(letterLinkText(APP_ORIGIN, LETTER_ID));
  });

  it("shows the key in groups of four, seven groups for 27 characters", () => {
    const html = renderCard();
    const groups = html.match(/data-live-key[\s\S]*?<\/div>/)?.[0] ?? "";
    const spans = groups.match(/<span class="[^"]*">([^<]*)<\/span>/g) ?? [];
    expect(spans.map((span) => span.replace(/<[^>]*>/g, ""))).toEqual(GROUPS);
  });

  it("renders a QR code block marked as decorative", () => {
    const html = renderCard();
    expect(html).toContain("data-live-backup-qr");
    expect(html).toMatch(/aria-hidden="true" data-live-backup-qr="true"/);
    expect(html).toContain('role="img"');
  });

  it("has a print control that is hidden in print", () => {
    const html = renderCard();
    expect(html).toContain(LIVE_COPY.printCard);
    expect(html).toContain("data-live-print");
    expect(html).toMatch(new RegExp(`<div class="[^"]*${live.noPrint}[^"]*"><button[^>]*data-live-print`));
  });

  it("offers Save as an image beside it, in the same hidden group", () => {
    expect(renderCard()).toMatch(
      new RegExp(`<div class="[^"]*${live.noPrint}[^"]*">(?:(?!</div>).)*data-live-save-image`),
    );
  });
});

describe("BackupKeyCard — paper surface", () => {
  // Passkey and backup-only letters render this same component.
  function rootTag(html: string): string {
    return html.match(/<section[^>]*data-live-backup-card[^>]*>/)?.[0] ?? "";
  }

  it("the root is the shared card, with no wax", () => {
    const tag = rootTag(renderCard());
    expect(tag).toContain(`class="${card.card} ${card.page}"`);
    expect(tag).toContain('data-surface="paper"');
    expect(tag).toContain('data-paper=""');
    expect(renderCard()).not.toMatch(/data-wax|<img/);
  });
});

describe("BackupKeyCard — in print", () => {
  // The rules both cards share are tested in LetterCard.test.tsx.
  const css = readFileSync(join(process.cwd(), "src/lib/cards/card.module.css"), "utf8");
  const print = css.split("@media print")[1] ?? "";
  const body = /\.card \.qrKey \{([^}]*)\}/.exec(print)?.[1] ?? "";
  const widthMm = Number(/[^-]width: (\d+)mm/.exec(body)?.[1]);

  it("gives its code the size for a code with a key", () => {
    expect(renderCard()).toMatch(
      new RegExp(`<div class="${card.qr} ${card.qrKey}"[^>]*data-live-backup-qr`),
    );
    expect(body).toContain("max-width: none");
  });

  it.each([APP_ORIGIN, "https://a-long-subdomain.of-a-long-host.example"])(
    "prints each square of the code at 1 mm or more (%s)",
    (origin) => {
      // 22 characters, the length of a real letter ID.
      const url = backupKeyFragmentUrl(origin, "a".repeat(22), KEY);
      const { side } = qrPath(encodeQr(url, "M"));
      expect(widthMm / side).toBeGreaterThanOrEqual(1);
    },
  );
});

describe("BackupKeyCard — no network, storage or logging (R21.3–R21.5)", () => {
  it("its source makes no request, writes no storage, and logs nothing", () => {
    const source = readFileSync(new URL("./BackupKeyCard.tsx", import.meta.url), "utf8");
    const forbidden = [
      /\bfetch\(/,
      /XMLHttpRequest/,
      /sendBeacon/,
      /localStorage/,
      /sessionStorage/,
      /indexedDB/,
      /\bcaches\b/,
      /console\./,
      /serviceWorker/,
    ];
    for (const pattern of forbidden) {
      expect(source, `BackupKeyCard.tsx matches ${String(pattern)}`).not.toMatch(pattern);
    }
  });
});
