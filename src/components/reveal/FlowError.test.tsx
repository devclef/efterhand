import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FlowError, type FlowErrorKind } from "./FlowError";
import { REVEAL_COPY } from "./copy";
import { LIVE_COPY } from "@/components/live/copy";
import { UI_COPY } from "@/components/ui/copy";

/**
 * Markup tests for the error view (design.md Error Handling).
 * Rendered with `renderToStaticMarkup` and `createElement` — no DOM library and
 * no JSX.
 *
 * Every error kind must:
 * - render its own distinct copy string (no two kinds share a message);
 * - render NO sealed payload field (a failed or tampered open shows nothing
 *   from the letter, data-integrity.md);
 * - always offer the home page and /seal.
 *
 * Only the transient `unreachable` kind offers a retry control; every other
 * kind is terminal and shows the links alone.
 */

const ALL_KINDS: FlowErrorKind[] = [
  "letterNotFound",
  "unreachable",
  "verificationFailed",
  "wrongKey",
  "tampered",
  "unsupportedFormat",
  "invalidPayload",
  "invalidInput",
];

/** The copy each kind must render. */
const MESSAGE: Record<FlowErrorKind, string> = {
  letterNotFound: LIVE_COPY.letterNotFound,
  unreachable: REVEAL_COPY.unreachable,
  verificationFailed: REVEAL_COPY.verificationFailed,
  wrongKey: REVEAL_COPY.wrongKey,
  tampered: REVEAL_COPY.tampered,
  unsupportedFormat: REVEAL_COPY.unsupportedFormat,
  invalidPayload: REVEAL_COPY.invalidPayload,
  invalidInput: REVEAL_COPY.invalidInput,
};

const NOOP = () => {};

/**
 * Escape a copy string the way React escapes text content in
 * `renderToStaticMarkup`, so an assertion on a string containing `'`, `"`, `&`,
 * `<` or `>` matches the serialised HTML (e.g. "hasn't" -> "hasn&#x27;t").
 */
function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function render(kind: FlowErrorKind): string {
  return renderToStaticMarkup(
    createElement(FlowError, { kind, onRetry: NOOP }),
  );
}

describe("FlowError markup", () => {
  it("renders its own distinct copy for each kind", () => {
    for (const kind of ALL_KINDS) {
      const html = render(kind);
      expect(html, `${kind} must show its message`).toContain(
        esc(MESSAGE[kind]),
      );
    }
  });

  it("gives every pair of kinds a distinct message (no shared copy)", () => {
    const seen = new Map<string, FlowErrorKind>();
    for (const kind of ALL_KINDS) {
      const message = MESSAGE[kind];
      expect(
        seen.has(message),
        `${kind} shares its message with ${seen.get(message)}`,
      ).toBe(false);
      seen.set(message, kind);
    }
  });

  it("always offers the home page and /seal", () => {
    for (const kind of ALL_KINDS) {
      const html = render(kind);
      expect(html).toContain(`href="/">${UI_COPY.branded.homeLink}<`);
      expect(html).toContain(`href="/seal">${UI_COPY.branded.sealLink}<`);
    }
  });

  it("has no demo link and no demo wording in any kind", () => {
    for (const kind of ALL_KINDS) {
      const html = render(kind);
      expect(html, `${kind} must not link to a demo`).not.toMatch(
        /href="[^"]*\/demo/i,
      );
      expect(html, `${kind} must not mention a demo`).not.toMatch(/\bdemo\b/i);
    }
  });

  it("wrongKey says the key is the likely cause and names both ways in", () => {
    const html = render("wrongKey");
    expect(html).toContain("The likely cause is the key, not a change to the letter");
    expect(html).toMatch(/\bpasskey\b/i);
    expect(html).toMatch(/\bbackup key\b/i);
    expect(html).not.toMatch(/may have changed/i);
  });

  it("tampered and verificationFailed say the contents may have changed and suggest no other key", () => {
    for (const kind of ["tampered", "verificationFailed"] as const) {
      const html = render(kind);
      expect(html, kind).toMatch(/may have changed since sealing/i);
      expect(html, kind).toMatch(/nothing from (it|them) is shown/i);
      expect(html, kind).not.toMatch(
        /wrong key|passkey|backup key|(another|other|different|new) key/i,
      );
    }
  });

  it("tampered says the key was accepted; verificationFailed says none was used", () => {
    expect(render("tampered")).toContain("The key was accepted");
    expect(render("verificationFailed")).toContain("before any key was used");
  });

  it("tells the reader to reload in every kind that has no retry button", () => {
    for (const kind of ALL_KINDS) {
      // A link that matches no letter is fixed by checking the link.
      if (kind === "unreachable" || kind === "letterNotFound") continue;
      expect(render(kind), kind).toContain("Reload the page");
    }
  });

  it("offers a retry control only for the transient unreachable kind", () => {
    for (const kind of ALL_KINDS) {
      const html = render(kind);
      // The retry control is a <button>; the string "Try again" alone is not a
      // reliable signal, because some messages contain those words as prose.
      const hasRetryButton = html.includes("<button");
      if (kind === "unreachable") {
        expect(hasRetryButton, "unreachable must offer a retry button").toBe(
          true,
        );
        expect(html).toContain(REVEAL_COPY.retry);
      } else {
        expect(
          hasRetryButton,
          `${kind} is terminal and must render no retry button`,
        ).toBe(false);
      }
    }
  });

  it("renders no sealed payload field for any kind (R7.6-R7.9)", () => {
    // The component takes only { kind, onRetry }; it holds no Opened and so can
    // render no payload. This guards against a future prop leak.
    const forbidden = [
      "LETTER_BODY_SECRET",
      "3.412",
      "USD per gallon",
      "2024-10",
      "U.S. EIA",
      "serverSecret",
      "ciphertext",
      "nonce",
      "format_version",
    ];
    for (const kind of ALL_KINDS) {
      const html = render(kind);
      for (const needle of forbidden) {
        expect(
          html,
          `${kind} must not leak "${needle}"`,
        ).not.toContain(needle);
      }
    }
  });
});
