import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { PickableSeries } from "./catalogue-list";
import { DESK_COPY } from "./desk/copy";
import { LIVE_COPY } from "./copy";
import { PRESS_COPY } from "./press/copy";
import { WriteForm, type WriteFormProps } from "./WriteForm";
import type { SealState } from "./seal-machine";

const SERIES: PickableSeries[] = [
  {
    metricId: "us-gasoline-regular",
    displayName: "Regular gasoline",
    unit: "USD per gallon",
    region: "U.S.",
    latestPeriod: "2026-10-26",
    periodType: "weekly",
    source: "U.S. Energy Information Administration (EIA), Weekly Retail Gasoline and Diesel Prices",
    isFixture: false,
  },
];

function props(overrides: Partial<WriteFormProps> = {}): WriteFormProps {
  return {
    series: SERIES,
    state: { tag: "write" } satisfies SealState,
    cryptoLoaded: true,
    text: "Dear me",
    metricIds: ["us-gasoline-regular"],
    warningTicked: true,
    backupCardTicked: false,
    onCreatePress: () => {},
    onConfirmPress: () => {},
    realDate: {
      value: "2027-06-01",
      min: "2027-01-01",
      timeZoneFallback: false,
      onChange: () => {},
    },
    ...overrides,
  };
}

const render = (overrides: Partial<WriteFormProps> = {}) =>
  renderToStaticMarkup(createElement(WriteForm, props(overrides)));

describe("the Seal step form (spec 09, D2)", () => {
  // L1.6: the figures step is gone, so Back is offered only from the seal step.
  it("offers Back on the seal section only when Back is passed", () => {
    // Back is a text link inside the Seal step (spec 14, S5.3). Without onBack it stays, disabled.
    const withBack = render({ onBack: () => {} });
    expect(withBack).toContain(LIVE_COPY.backToLetter);
    expect(withBack).toMatch(/data-back-to-letter=""(?! disabled)/);

    const noBack = render({});
    expect(noBack).toContain(LIVE_COPY.backToLetter);
    expect(noBack).toMatch(/data-back-to-letter="" disabled=""/);
  });

  it("the seal section holds the passkey explanation, the warning and the press, not the letter or the picker", () => {
    const html = render({ onBack: () => {} });
    expect(html).toContain('data-backup-choice');
    expect(html).toContain('id="live-backup-choice-card"');
    expect(html).toContain('id="live-backup-choice-skip"');
    expect(html).not.toContain('id="live-warning"');
    expect(html).not.toContain('id="live-backup-card"');
    // The Warning_Text stays as body text in the seal section, outside any details (P6.1, P6.2).
    expect(html).toContain(LIVE_COPY.warning);
    const warningAt = html.indexOf(LIVE_COPY.warning);
    const openDetails = html.lastIndexOf("<details", warningAt);
    const closeDetails = html.lastIndexOf("</details>", warningAt);
    expect(openDetails < 0 || closeDetails > openDetails).toBe(true);
    expect(html).toContain(LIVE_COPY.sealParagraph);
    expect(html).toContain(PRESS_COPY.name);
    expect(html).toContain(LIVE_COPY.backButton);
    expect(html).not.toContain('id="live-letter"');
    expect(html).not.toContain('data-card="live-figures"');
    expect(html).not.toContain(DESK_COPY.fold);
  });

  // P1 and P7: one press, the only orange control, and the Backup_Choice has
  // two radios with none checked.
  it("the seal section has one press, no primary button and two unchecked radios", () => {
    const html = render({ onBack: () => {} });
    expect(html.match(/aria-label="Press the seal"/g)).toHaveLength(1);
    expect(html).not.toContain(LIVE_COPY.createButton);
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html).not.toMatch(/checked=""/);
    // Backup_Choice comes before the press, which stays disabled until a choice.
    expect(html.indexOf("data-backup-choice")).toBeLessThan(
      html.indexOf("aria-label=\"Press the seal\""),
    );
    expect(html).toMatch(/aria-label="Press the seal"[^>]*aria-disabled="true"/);
  });

  // P5: the Setting_State press has one plain line and no confirm label.
  it("the Setting_State shows its plain line and no Confirm your passkey label", () => {
    const html = render({
      onBack: () => {},
      state: { tag: "created" } satisfies SealState,
      backupChoice: "skip",
    });
    expect(html).toContain(PRESS_COPY.setting);
    expect(html).not.toContain(LIVE_COPY.confirmButton);
    expect(html).not.toContain("Confirm your passkey");
  });
});
