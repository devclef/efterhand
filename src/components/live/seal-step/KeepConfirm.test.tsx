// Static-markup tests for the Keep step's finish control, one per gate state
// and factor wording. Presses and focus are tested in keep-walk.test.ts.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { toneProblems } from "@/components/copy-tone";

import { LIVE_COPY } from "../copy";
import { KeepConfirm, type KeepConfirmProps } from "./KeepConfirm";
import { INITIAL_KEEP_GATE, type KeepGateState } from "./keep-gate";

const OPENED: KeepGateState = { ...INITIAL_KEEP_GATE, cardOpened: true };
const TICKED: KeepGateState = { ...OPENED, confirmed: true };
const FINISHED: KeepGateState = { ...TICKED, finished: true };
const FACTORS = ["backup", "both"] as const;

function render(gate: KeepGateState, factors: KeepConfirmProps["factors"] = "backup"): string {
  return renderToStaticMarkup(
    createElement(KeepConfirm, {
      gate,
      factors,
      onConfirmChange: () => undefined,
      onFinish: () => undefined,
    }),
  );
}

const button = (html: string) => /<button[^>]*>/.exec(html)?.[0] ?? "";

describe("KeepConfirm", () => {
  it("before the card is opened, ties a disabled Finish to the open-first line", () => {
    const html = render(INITIAL_KEEP_GATE);
    const id = /aria-describedby="([^"]+)"/.exec(button(html))?.[1];
    expect(id).toBeTruthy();
    expect(html).toMatch(new RegExp(`<p id="${id}"[^>]*>${LIVE_COPY.keepOpenFirst}</p>`));
    expect(button(html)).toContain('disabled=""');
    expect(html).not.toContain("<input");
  });

  it("after the card is opened, shows an unticked checkbox inside its label", () => {
    const html = render(OPENED);
    expect(html).toMatch(/<label[^>]*><input type="checkbox"[^>]*\/><span>[^<]+<\/span><\/label>/);
    expect(html).not.toContain('checked=""');
    expect(html).not.toContain(LIVE_COPY.keepOpenFirst);
    expect(button(html)).toContain('disabled=""');
    expect(button(html)).not.toContain("aria-describedby");
  });

  it("enables Finish only while the box is ticked", () => {
    const html = render(TICKED);
    expect(html).toContain('checked=""');
    expect(button(html)).not.toContain("disabled");
    expect(html).toContain(`>${LIVE_COPY.keepFinish}</button>`);
  });

  it("after Finish, one focusable line replaces the checkbox and the button", () => {
    const html = render(FINISHED);
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<button");
    expect(html).toMatch(new RegExp(`<p[^>]*tabindex="-1"[^>]*>${LIVE_COPY.keepFinished}</p>`));
  });

  it("says in both places that a backup-only key is the only way in", () => {
    const html = render(OPENED, "backup");
    expect(html).toContain(LIVE_COPY.keepWarningOnlyKey);
    expect(html).toContain(LIVE_COPY.keepConfirmOnlyKey);
    expect(html.match(/only way to open this letter/g)).toHaveLength(2);
  });

  it("says in both places that a both key stands in for a lost passkey, never the only way", () => {
    const html = render(OPENED, "both");
    expect(html).toContain(LIVE_COPY.keepWarningBoth);
    expect(html).toContain(LIVE_COPY.keepConfirmBoth);
    expect(html.match(/if (you|I) lose (your|my) passkey/g)).toHaveLength(2);
    for (const gate of [INITIAL_KEEP_GATE, OPENED, TICKED, FINISHED]) {
      expect(render(gate, "both")).not.toMatch(/\bonly\b/i);
    }
  });

  it("keeps the warning in every state", () => {
    for (const factors of FACTORS) {
      const warning = factors === "backup" ? LIVE_COPY.keepWarningOnlyKey : LIVE_COPY.keepWarningBoth;
      for (const gate of [INITIAL_KEEP_GATE, OPENED, TICKED, FINISHED]) {
        expect(render(gate, factors)).toContain(warning);
      }
    }
  });

  it("passes the tone check", () => {
    for (const text of [
      LIVE_COPY.keepWarningOnlyKey,
      LIVE_COPY.keepConfirmOnlyKey,
      LIVE_COPY.keepWarningBoth,
      LIVE_COPY.keepConfirmBoth,
      LIVE_COPY.keepOpenFirst,
      LIVE_COPY.keepFinish,
      LIVE_COPY.keepFinished,
    ]) {
      expect(toneProblems(text), text).toEqual([]);
    }
  });
});
