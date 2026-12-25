// Static-markup tests for WriteForm, the Seal step (spec 06, Task 5; R12.2, R12.7,
// R15.2, R15.11, R15.12). Interaction is not tested here; these tests check the
// initial markup, the order of its parts, the warning gate and the disabled
// button, and that the component source makes no network call.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DEMO_FIGURES } from "@/lib/figures/demo";

import { listPickableSeries } from "./catalogue-list";
import { validateWrite } from "./form";
import { LIVE_COPY, REAL_COPY } from "./copy";
import type { SealState } from "./seal-machine";
import type { TouchedState } from "./touched";
import { WriteForm, type WriteFormProps } from "./WriteForm";

const SERIES = listPickableSeries(DEMO_FIGURES);
const DIR = join(fileURLToPath(new URL(".", import.meta.url)));

/** WriteForm props with sensible defaults; override per test. */
function formProps(over: Partial<WriteFormProps> = {}): WriteFormProps {
  return {
    series: SERIES,
    state: { tag: "write" } as SealState,
    cryptoLoaded: true,
    onCreatePress: () => {},
    onConfirmPress: () => {},
    realDate: {
      value: "2027-06-01",
      min: "2027-01-01",
      timeZoneFallback: false,
      onChange: () => {},
    },
    text: "",
    metricIds: [],
    warningTicked: false,
    backupCardTicked: false,
    ...over,
  };
}

// React escapes quotes in static markup, so copy with quotes is compared in
// its escaped form. Matches React's escapeTextForBrowser for & < > " '.
function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function renderWriteForm(over: Partial<WriteFormProps> = {}): string {
  return renderToStaticMarkup(createElement(WriteForm, formProps(over)));
}

/** The opening tag of the Seal step's press button, or "" when it is absent. */
function sealButtonTag(html: string): string {
  return /<button[^>]*data-seal-button[^>]*>/.exec(html)?.[0] ?? "";
}

describe("WriteForm", () => {
  const sealHtml = renderWriteForm({});

  it("shows the lost-passkey warning in plain words", () => {
    expect(sealHtml).toContain(LIVE_COPY.warning);
  });

  it("renders a role=status line and never the old not-yet line", () => {
    expect(sealHtml).toContain('role="status"');
    expect(sealHtml).not.toContain("Sealing opens soon.");
  });

  it("refuses a warning that is unticked, so nothing can start", () => {
    const problems = validateWrite({
      text: "A letter",
      metricIds: [SERIES[0]!.metricId],
      warningTicked: false,
    });
    expect(problems).toEqual(["warning_unticked"]);
  });

  it("makes no network call in its source", () => {
    for (const file of ["WriteForm.tsx", "SealPage.tsx"]) {
      const source = readFileSync(join(DIR, file), "utf8");
      expect(source, file).not.toMatch(/\bfetch\(/);
      expect(source, file).not.toMatch(/XMLHttpRequest|navigator\.sendBeacon/);
    }
  });

  it("shows no validation message on first render (spec 09, A4.4)", () => {
    // Nothing has been touched or attempted yet, so no message shows.
    expect(sealHtml).not.toContain(esc(LIVE_COPY.backupChoiceUnchosen));
    expect(sealHtml).not.toContain(esc(REAL_COPY.dateMissing));
  });

  it("shows the backup choice's message only once it is touched or the seal attempted", () => {
    const untouched = renderWriteForm({ touched: { touched: { date: true }, attempted: false } });
    expect(untouched).not.toContain(esc(LIVE_COPY.backupChoiceUnchosen));
    const said: TouchedState[] = [
      { touched: { warning: true }, attempted: false },
      { touched: {}, attempted: true },
    ];
    for (const touched of said) {
      expect(renderWriteForm({ touched })).toContain(esc(LIVE_COPY.backupChoiceUnchosen));
    }
  });

  it("marks the input-blocked press aria-disabled, so a press can count as an attempt", () => {
    const html = renderWriteForm({
      backupChoice: "card",
      state: { tag: "write" } as SealState,
    });
    const tag = sealButtonTag(html);
    expect(tag).toContain('aria-disabled="true"');
    expect(tag).not.toMatch(/ disabled=""/);
  });

});

describe("Seal_Page panel", () => {
  const css = readFileSync(join(DIR, "live.module.css"), "utf8");
  const panel = /\.panel\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

  it("keeps the paper background and padding", () => {
    expect(panel).toMatch(/background-color:\s*var\(--paper\)/);
    expect(panel).toMatch(/padding:/);
  });

  it("has no outer border", () => {
    expect(panel).not.toMatch(/\bborder\s*:/);
    expect(panel).not.toContain("gold-leaf");
  });
});

describe("WriteForm — the required opening date", () => {
  const readyExceptDate = {
    backupChoice: "card" as const,
    text: "A letter",
    metricIds: [SERIES[0]!.metricId],
    warningTicked: true,
    realDate: {
      value: null,
      min: "2027-01-01",
      timeZoneFallback: false,
      onChange: () => {},
    },
  };

  it("blocks the press while no date is chosen, and lets it through with one", () => {
    expect(sealButtonTag(renderWriteForm(readyExceptDate))).toContain(
      'aria-disabled="true"',
    );
    const ready = {
      ...readyExceptDate,
      realDate: { ...readyExceptDate.realDate, value: "2027-06-01" },
    };
    const readyTag = sealButtonTag(renderWriteForm(ready));
    expect(readyTag).toContain("data-seal-button");
    // The Seal_Button always carries aria-disabled; "false" lets the press through.
    expect(readyTag).not.toContain('aria-disabled="true"');
  });

  it("shows the missing-date message only after a seal attempt", () => {
    expect(renderWriteForm(readyExceptDate)).not.toContain(
      esc(REAL_COPY.dateMissing),
    );
    expect(
      renderWriteForm({
        ...readyExceptDate,
        touched: { touched: {}, attempted: true },
      }),
    ).toContain(esc(REAL_COPY.dateMissing));
  });
});

describe("WriteForm — figures request state", () => {
  const failed = {
    series: [],
    text: "A letter",
    metricIds: [],
    warningTicked: true,
    cryptoLoaded: true,
  };

  it("does not disable the Seal step's press when the request failed (spec 11, X2.9)", () => {
    const tag = sealButtonTag(renderWriteForm({ ...failed }));
    expect(tag).toContain("data-seal-button");
    expect(tag).not.toMatch(/disabled=""/);
  });
});
