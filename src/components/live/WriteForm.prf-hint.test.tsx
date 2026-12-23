// Static-markup tests for the PRF_Hint on the Seal step (spec 08, R16.2, R16.6).
// The hint shows only on `missing`, and it blocks nothing: the press is the
// same with the hint on or off.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { PickableSeries } from "./catalogue-list";
import { LIVE_COPY } from "./copy";
import type { SealState } from "./seal-machine";
import { WriteForm, type WriteFormProps } from "./WriteForm";

const SERIES: PickableSeries = {
  metricId: "us-gasoline-regular",
  displayName: "Regular gasoline",
  unit: "USD per gallon",
  region: "U.S.",
  latestPeriod: "2026-10-26",
  periodType: "weekly",
  source:
    "U.S. Energy Information Administration (EIA), Weekly Retail Gasoline and Diesel Prices",
  isFixture: false,
};

function render(extra: Partial<WriteFormProps> = {}): string {
  const props: WriteFormProps = {
    section: "seal",
    backupChoice: "card",
    series: [SERIES],
    state: { tag: "write" } as unknown as SealState,
    cryptoLoaded: true,
    text: "Dear future me.",
    metricIds: [SERIES.metricId],
    warningTicked: true,
    backupCardTicked: false,
    onTextChange: () => undefined,
    onToggleFigure: () => undefined,
    onWarningChange: () => undefined,
    onBackupCardChange: () => undefined,
    onCreatePress: () => undefined,
    onConfirmPress: () => undefined,
    realDate: {
      value: "2027-06-01",
      min: "2027-01-01",
      timeZoneFallback: false,
      onChange: () => {},
    },
    ...extra,
  };
  return renderToStaticMarkup(createElement(WriteForm, props));
}

/** The opening tag of the Seal step's press button, or "" when it is absent. */
function pressTag(html: string): string {
  return /<button[^>]*data-seal-button[^>]*>/.exec(html)?.[0] ?? "";
}

describe("WriteForm PRF_Hint", () => {
  it("shows the prfHint copy on the Seal step when the hint is missing", () => {
    const html = render({ prfHint: "missing" });
    expect(html).toContain(LIVE_COPY.prfHint);
  });

  it("shows no prfHint copy when the hint is none", () => {
    expect(render({ prfHint: "none" })).not.toContain(LIVE_COPY.prfHint);
    expect(render()).not.toContain(LIVE_COPY.prfHint);
  });

  it("blocks nothing: the press is enabled with the hint missing", () => {
    const withHint = pressTag(render({ prfHint: "missing" }));
    const without = pressTag(render({ prfHint: "none" }));
    expect(withHint).toContain("data-seal-button");
    expect(withHint).toBe(without);
    expect(withHint).not.toContain('aria-disabled="true"');
    expect(withHint).not.toMatch(/ disabled=""/);
  });
});

describe("WriteForm backup-key option (D6.1)", () => {
  it("puts the backup option before the passkey press when prfHint is missing", () => {
    const html = render({ prfHint: "missing", onBackupStart: () => undefined });

    const backup = html.indexOf(LIVE_COPY.fallbackButton);
    const passkey = html.indexOf("data-seal-button");
    expect(backup).toBeGreaterThan(-1);
    expect(passkey).toBeGreaterThan(-1);
    expect(backup).toBeLessThan(passkey);
  });

  it("keeps the passkey press enabled, so the PRF_Check still runs on press", () => {
    const html = render({ prfHint: "missing", onBackupStart: () => undefined });

    const passkeyButton = pressTag(html);
    expect(passkeyButton).toContain("data-seal-button");
    expect(passkeyButton).not.toContain('aria-disabled="true"');
    expect(passkeyButton).not.toMatch(/ disabled=""/);
  });

  it("shows no backup option when no start handler is given", () => {
    const html = render({ prfHint: "missing" });

    expect(html).not.toContain(LIVE_COPY.fallbackButton);
  });
});
