// Feature: 21-last-walk (spec 21, A2 and A7): each Simulated_Mode warning shows once.
//
// With Simulated_Mode on, the Seal_Step must show each of the simulated warning
// lines exactly once in every seal-form state. Rendering twice (for example the
// Backup_Choice note and the warning paragraph both repeating a line) would
// repeat the same warning to the reader.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LIVE_COPY } from "../copy";
import { SealStep, type SealStepProps } from "./SealStep";

const SEAL_FORM_TAGS = [
  "write",
  "creating",
  "created",
  "confirming",
  "preparing",
  "sealing",
] as const;

/** Each Simulated_Mode line that must appear exactly once on the Seal_Step. */
const ONCE_LINES: readonly string[] = [
  "The backup key is required with a simulated passkey.",
  "The passkey is simulated in this tab.",
  "After you leave or reload this tab",
  "A lost key means a lost letter.",
  "Revenant cannot recover it.",
];

/** The visible text of markup: scripts, styles and tags removed. */
function visibleText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&");
}

function countOf(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

function renderSimulated(tag: SealStepProps["tag"]): string {
  const props: SealStepProps = {
    tag,
    backupChoice: "card",
    onBackupChoice: () => {},
    onBackupStart: () => {},
    pressBlocked: false,
    ready: true,
    mode: "write",
    questionCount: 1,
    prfMissing: false,
    onCreatePress: () => {},
    onConfirmPress: () => {},
    onAttempt: () => {},
    simulate: {
      on: true,
      disabled: tag !== "write",
      onChange: () => {},
      unavailable: false,
    },
  };
  return renderToStaticMarkup(createElement(SealStep, props));
}

describe("Seal_Step with Simulated_Mode on shows each simulated warning once (spec 21, A2 and A7)", () => {
  it("has the simulated lines this test counts as the copy the step renders", () => {
    expect(ONCE_LINES[0]).toBe(LIVE_COPY.simulatedBackupRequired);
    expect(LIVE_COPY.simulatedNotice).toContain(ONCE_LINES[1]);
    expect(LIVE_COPY.warningSimulated).toContain(ONCE_LINES[2]);
    expect(LIVE_COPY.warningSimulated).toContain(ONCE_LINES[3]);
    expect(LIVE_COPY.warningSimulated).toContain(ONCE_LINES[4]);
  });

  for (const tag of SEAL_FORM_TAGS) {
    it(`renders each simulated line exactly once in the ${tag} state`, () => {
      const text = visibleText(renderSimulated(tag));
      for (const line of ONCE_LINES) {
        expect(countOf(text, line), `${line} in ${tag}`).toBe(1);
      }
    });
  }
});
