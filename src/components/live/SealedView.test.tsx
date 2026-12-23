// Static-markup tests for SealedView (spec 08, R24.10). Rendered with
// renderToStaticMarkup and createElement, as the other live static-markup tests
// do. A fixed `nowMs` decides which side of the opening time a render is on.
// Before it, the view shows the still-sealed statement and the opening date, and
// never a count of seconds. From it on, it also shows the done line, the link
// built from APP_ORIGIN and a relative "Go to your letter" link. It must carry
// no letter text and no figure value.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LIVE_COPY, REAL_COPY } from "./copy";
import { formatLocalDateTime } from "./format";
import { SealedView, type SealedState, type SealedViewProps } from "./SealedView";

const APP_ORIGIN = "https://revenant.devclef.se";
const LETTER_ID = "abc123letterid00";

// The letter opens seven months after the fixed `nowMs`, with a zero offset.
const NOW_MS = Date.parse("2026-11-02T12:00:00.000Z");
const OPENS_AT = "2027-06-02T12:00:00.000Z";
const atOpening = () => Date.parse(OPENS_AT);

function sealed(overrides: Partial<SealedState> = {}): SealedState {
  return {
    tag: "sealed",
    letterId: LETTER_ID,
    sealedAt: new Date(NOW_MS).toISOString(),
    opensAt: OPENS_AT,
    offsetMs: 0,
    factors: "passkey",
    envelopeHash:
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    ...overrides,
  };
}

function renderHtml(overrides: Partial<SealedViewProps> = {}): string {
  const state = overrides.state ?? sealed();
  return renderToStaticMarkup(
    createElement(SealedView, {
      state,
      appOrigin: APP_ORIGIN,
      nowMs: () => NOW_MS,
      ...overrides,
    }),
  );
}

/** Visible text: tags stripped and the HTML entities decoded. */
function renderText(overrides: Partial<SealedViewProps> = {}): string {
  return renderHtml(overrides)
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

describe("SealedView — before the opening time", () => {
  it("shows the still-sealed statement and the opening date", () => {
    const txt = renderText();
    expect(txt).toContain(REAL_COPY.stillSealed);
    const time = formatLocalDateTime(OPENS_AT);
    expect(time).not.toBe("");
    expect(txt).toContain(LIVE_COPY.opensAt.replace("{time}", time));
    // The placeholder is filled, never shown raw.
    expect(renderHtml()).not.toContain("{time}");
  });

  it("shows no seconds for a letter months away", () => {
    const secondsLeft = (Date.parse(OPENS_AT) - NOW_MS) / 1_000;
    const txt = renderText();
    expect(txt).not.toMatch(/\bseconds?\b/i);
    expect(txt).not.toMatch(/remaining/i);
    expect(txt).not.toContain(String(secondsLeft));
    expect(txt).not.toContain(secondsLeft.toLocaleString("en-US"));
  });

  it("carries the opening date on the one status line, marked ticking", () => {
    const html = renderHtml();
    expect(html.match(/role="status"/g)).toHaveLength(1);
    const line = html.match(/<p[^>]*data-live-countdown="ticking"[^>]*>([^<]*)/);
    expect(line?.[0]).toContain('role="status"');
    expect(line?.[1]).toBe(
      LIVE_COPY.opensAt.replace("{time}", formatLocalDateTime(OPENS_AT)),
    );
  });

  it("does not show the done line, the link, the copy control or Go to your letter", () => {
    const html = renderHtml();
    for (const text of [
      LIVE_COPY.countdownDone,
      LIVE_COPY.linkLabel,
      LIVE_COPY.copyLink,
      LIVE_COPY.goToLetter,
      LIVE_COPY.keepLink,
    ]) {
      expect(html).not.toContain(text);
    }
    expect(html).not.toContain("data-live-link");
    expect(html).not.toContain("data-live-goto");
    expect(html).not.toContain(`href="/l/${LETTER_ID}"`);
  });

  it("keeps the link hidden one millisecond before the opening time", () => {
    expect(renderHtml({ nowMs: () => atOpening() - 1 })).not.toContain(
      "data-live-goto",
    );
  });

  it("gives the heading the step-heading marker and makes it focusable", () => {
    const h1 = renderHtml().match(/<h1[^>]*>/)?.[0] ?? "";
    expect(h1).toContain('data-step-heading=""');
    expect(h1).toContain('tabindex="-1"');
  });
});

describe("SealedView — from the opening time on", () => {
  const opened = () => renderHtml({ nowMs: atOpening });

  it("shows the done line, marked done, and keeps the opening date", () => {
    const html = opened();
    expect(html).toMatch(/<p[^>]*data-live-countdown="done"[^>]*>/);
    expect(html).toContain(LIVE_COPY.countdownDone);
    expect(html).toContain(formatLocalDateTime(OPENS_AT));
  });

  it("uses the clock corrected by the server offset", () => {
    const html = renderHtml({
      state: sealed({ offsetMs: 5_000 }),
      nowMs: () => atOpening() - 5_000,
    });
    expect(html).toContain('data-live-countdown="done"');
  });

  it("shows the link text built from appOrigin, with a Copy control and the keep-link note", () => {
    const html = opened();
    expect(html).toContain(`${APP_ORIGIN}/l/${LETTER_ID}`);
    expect(html).toContain(LIVE_COPY.copyLink);
    expect(html).toContain(LIVE_COPY.keepLink);
    expect(html).toMatch(
      /<span[^>]*class="[^"]*linkText[^"]*"[^>]*data-live-link/,
    );
  });

  it("links Go to your letter to the relative /l/<id>, never to APP_ORIGIN", () => {
    const html = opened();
    const anchor = html.match(/<a [^>]*data-live-goto[^>]*>/)?.[0] ?? "";
    expect(anchor).toContain(`href="/l/${LETTER_ID}"`);
    expect(html).not.toContain(`href="${APP_ORIGIN}/l/${LETTER_ID}"`);
    expect(html).not.toContain("aria-disabled");
  });
});

describe("SealedView — backup-key reminder", () => {
  it("shows the key reminder for a backup seal", () => {
    expect(renderText({ state: sealed({ factors: "backup" }) })).toContain(
      LIVE_COPY.keyReminder,
    );
  });

  it("shows the key reminder for a both seal", () => {
    expect(renderText({ state: sealed({ factors: "both" }) })).toContain(
      LIVE_COPY.keyReminder,
    );
  });

  it("hides the key reminder for a passkey-only seal", () => {
    expect(renderText({ state: sealed({ factors: "passkey" }) })).not.toContain(
      LIVE_COPY.keyReminder,
    );
  });

  it("never renders the key itself after a backup seal, only the reminder", () => {
    const html = renderHtml({ state: sealed({ factors: "backup" }) });
    expect(html).not.toContain("data-live-key");
    expect(html).not.toContain("keyGroup");
    expect(html).not.toMatch(/[A-Z0-9]{4}-[A-Z0-9]{4}/);
    expect(html).toContain(LIVE_COPY.keyReminder);
  });
});

describe("SealedView — shows no letter text or figure (R15.13)", () => {
  it("renders none of a sample letter text or figure value", () => {
    const sampleLetter = "Dear future self, the autumn was quiet.";
    const sampleFigure = "3.412";
    // These are never passed to SealedView, which has no props for them; the
    // check guards against a future change that leaks them in.
    const html = renderHtml();
    expect(html).not.toContain(sampleLetter);
    expect(html).not.toContain(sampleFigure);
  });
});

describe("SealedView — backup key card offer (R21.3, R21.4)", () => {
  const KEY_TEXT = "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A";

  it("offers no card for a passkey-only letter, even when a key is held", () => {
    const html = renderHtml({ state: sealed({ factors: "passkey" }), getBackupKeyText: () => KEY_TEXT });
    expect(html).not.toContain("data-live-backup-offer");
    expect(html).not.toContain("data-live-backup-card");
  });

  it("offers the card for a backup-only letter while the key is held", () => {
    const html = renderHtml({ state: sealed({ factors: "backup" }), getBackupKeyText: () => KEY_TEXT });
    expect(html).toContain("data-live-backup-offer");
    expect(html).toContain(LIVE_COPY.backupCardShow);
  });

  it("offers the card for a letter sealed with both wraps while the key is held", () => {
    const html = renderHtml({ state: sealed({ factors: "both" }), getBackupKeyText: () => KEY_TEXT });
    expect(html).toContain("data-live-backup-offer");
  });

  it("offers no card when the key is no longer held", () => {
    const html = renderHtml({ state: sealed({ factors: "backup" }), getBackupKeyText: () => null });
    expect(html).not.toContain("data-live-backup-offer");
  });

  it("shows the card markup only after the writer asks for it, so the offer alone shows no key", () => {
    const html = renderHtml({ state: sealed({ factors: "both" }), getBackupKeyText: () => KEY_TEXT });
    expect(html).not.toContain("data-live-backup-card");
    expect(html).not.toContain("data-live-key");
    expect(html).not.toContain(KEY_TEXT);
  });
});

describe("SealedView — the U6 sentence", () => {
  it("shows the seal sentence exactly once on the sealed page (U6.1)", () => {
    const text = renderText();
    const count = text.split(LIVE_COPY.sealDrawnFrom).length - 1;
    expect(count).toBe(1);
  });

  it("never says the seal verifies, certifies or proves the letter (U6.2)", () => {
    expect(LIVE_COPY.sealDrawnFrom).not.toMatch(/verif|certif|prove|proof|valid/i);
  });
});
