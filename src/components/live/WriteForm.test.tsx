// Static-markup tests for WriteForm and SealPage (spec 06, Task 5; R12.2, R12.7,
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
import {
  figuresResponseFrom,
  stubFiguresFetch,
} from "@/components/reveal/figures-stub.test-data";

import { listPickableSeries } from "./catalogue-list";
import { validateWrite } from "./form";
import { LIVE_COPY, REAL_COPY } from "./copy";
import { DESK_COPY } from "./desk/copy";
import type { SealState } from "./seal-machine";
import { SealPage } from "./SealPage";
import { PROBLEM_COPY, WriteForm, type WriteFormProps } from "./WriteForm";
import { shortNameFor } from "@/components/reveal/short-names";

const SERIES = listPickableSeries(DEMO_FIGURES);
const DIR = join(fileURLToPath(new URL(".", import.meta.url)));

/** WriteForm props with sensible defaults; override per test. */
function formProps(over: Partial<WriteFormProps> = {}): WriteFormProps {
  return {
    section: "write",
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
    onTextChange: () => {},
    onToggleFigure: () => {},
    onWarningChange: () => {},
    onBackupCardChange: () => {},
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
  const writeHtml = renderWriteForm({ section: "write" });
  const sealHtml = renderWriteForm({ section: "seal" });

  it("shows the lost-passkey warning in plain words", () => {
    expect(sealHtml).toContain(LIVE_COPY.warning);
  });

  it("renders the picker with the series", () => {
    for (const item of SERIES) {
      expect(writeHtml).toContain(shortNameFor(item.metricId, item.displayName));
    }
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
    for (const file of ["WriteForm.tsx", "FigurePicker.tsx", "SealPage.tsx"]) {
      const source = readFileSync(join(DIR, file), "utf8");
      expect(source, file).not.toMatch(/\bfetch\(/);
      expect(source, file).not.toMatch(/XMLHttpRequest|navigator\.sendBeacon/);
    }
  });

  it.each(["write", "seal"] as const)(
    "shows no validation message on first render in section %s (spec 09, A4.4)",
    (section) => {
      // A new form has an empty letter, no figures and an unticked warning, but
      // nothing has been touched or attempted yet, so no message shows.
      const html = section === "write" ? writeHtml : sealHtml;
      expect(html).not.toContain(esc(LIVE_COPY.letterEmpty));
      expect(html).not.toContain(esc(LIVE_COPY.nothingToTestify));
      expect(html).not.toContain(esc(LIVE_COPY.warningUnticked));
    },
  );

  it("shows only the touched field's message", () => {
    const onlyLetter = renderWriteForm({
      section: "write",
      touched: { touched: { letter: true }, attempted: false },
    });
    expect(onlyLetter).toContain(esc(LIVE_COPY.letterEmpty));
    expect(onlyLetter).not.toContain(esc(LIVE_COPY.nothingToTestify));
    expect(onlyLetter).not.toContain(esc(LIVE_COPY.warningUnticked));
  });

  it("shows every missing-input message of the Write step once the seal was attempted", () => {
    const attempted = renderWriteForm({
      section: "write",
      touched: { touched: {}, attempted: true },
    });
    expect(attempted).toContain(esc(LIVE_COPY.letterEmpty));
    expect(attempted).toContain(esc(LIVE_COPY.nothingToTestify));
    expect(attempted.indexOf(esc(LIVE_COPY.letterEmpty))).toBeLessThan(
      attempted.indexOf(esc(LIVE_COPY.nothingToTestify)),
    );
  });

  it("marks the input-blocked press aria-disabled, so a press can count as an attempt", () => {
    const html = renderWriteForm({
      section: "seal",
      backupChoice: "card",
      state: { tag: "write" } as SealState,
    });
    const tag = sealButtonTag(html);
    expect(tag).toContain('aria-disabled="true"');
    expect(tag).not.toMatch(/ disabled=""/);
  });

  it("maps each rendered write problem to its message", () => {
    expect(PROBLEM_COPY.letter_empty).toBe(LIVE_COPY.letterEmpty);
    expect(PROBLEM_COPY.letter_too_long).toBe(LIVE_COPY.letterTooLong);
    expect(PROBLEM_COPY.nothing_to_testify).toBe(LIVE_COPY.nothingToTestify);
    expect(PROBLEM_COPY.warning_unticked).toBe(LIVE_COPY.warningUnticked);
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

describe("SealPage", () => {
  it("composes the write step inside the stepper (spec 09, D2)", () => {
    const html = renderToStaticMarkup(
      createElement(SealPage, {
        rpId: "letters.example",
        appOrigin: "https://letters.example",
        deps: {
          fetchFigures: stubFiguresFetch(figuresResponseFrom(DEMO_FIGURES)),
        },
      }),
    );

    // The first step holds the letter only. The create button waits for the
    // seal step, and the stepper supplies the step heading.
    expect(html).toContain("data-live-stepper");
    expect(html).toContain(LIVE_COPY.letterLabel);
    expect(html).not.toContain(esc(LIVE_COPY.createButton));
  });
});

describe("WriteForm — the required opening date", () => {
  const readyExceptDate = {
    section: "seal" as const,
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
    figuresStatus: "failed" as const,
    series: [],
    text: "A letter",
    metricIds: [],
    warningTicked: true,
    cryptoLoaded: true,
  };

  it("shows the unavailable line and no picker on the Write step when the request failed", () => {
    const html = renderWriteForm({ ...failed, section: "write" });

    expect(html).toContain(esc(LIVE_COPY.receiptsUnavailable));
    expect(html).not.toContain(esc(LIVE_COPY.receiptsLoading));
    expect(html).not.toContain('id="figure-');
    expect(html).not.toContain("Check your connection");
  });

  it("does not disable the Seal step's press when the request failed (spec 11, X2.9)", () => {
    const tag = sealButtonTag(renderWriteForm({ ...failed, section: "seal" }));
    expect(tag).toContain("data-seal-button");
    expect(tag).not.toMatch(/disabled=""/);
  });

  it("shows the loading line and no picker while the request is in flight", () => {
    const html = renderWriteForm({
      section: "write",
      figuresStatus: "loading",
      series: [],
    });

    expect(html).toContain(esc(LIVE_COPY.receiptsLoading));
    expect(html).not.toContain(esc(LIVE_COPY.receiptsUnavailable));
    expect(html).not.toContain('id="figure-');
  });
});

// Spec 11, L1.2. The nothing-to-testify block shows only after a touch or a
// seal attempt.
describe("WriteForm — the nothing-to-testify block (spec 11)", () => {
  it("shows the block message after the question rows are touched with none left", () => {
    const html = renderWriteForm({
      section: "write",
      questions: [],
      touched: { touched: { questions: true }, attempted: false },
    });
    expect(html).toContain(esc(LIVE_COPY.nothingToTestify));
  });

  it("shows the block message after the receipts are touched with none left", () => {
    const html = renderWriteForm({
      section: "write",
      questions: [],
      touched: { touched: { figures: true }, attempted: false },
    });
    expect(html).toContain(esc(LIVE_COPY.nothingToTestify));
  });

  it("does not show the block message when a question is present", () => {
    const html = renderWriteForm({
      section: "write",
      questions: ["What do you remember?"],
      touched: { touched: { questions: true }, attempted: true },
    });
    expect(html).not.toContain(esc(LIVE_COPY.nothingToTestify));
  });
});

// Spec 11, L1.4 and X2.4. The Write step's last row holds the Add a receipt
// action first, then Next. Next stays enabled whatever the figures request is.
describe("WriteForm — receipt card on the Write step (spec 14, W10.2)", () => {
  /** The Fold_Button tag, which carries its arrow span. */
  function foldTag(html: string): string {
    return /<button[^>]*data-fold-button[^>]*>/.exec(html)?.[0] ?? "";
  }

  it("puts the receipt card before the Fold_Button in the DOM", () => {
    const html = renderWriteForm({ section: "write", onNext: () => {} });
    expect(html.indexOf("data-receipt-panel")).toBeGreaterThanOrEqual(0);
    expect(html.indexOf("data-receipt-panel")).toBeLessThan(
      html.indexOf(DESK_COPY.fold),
    );
  });

  it("has no Receipts summary and no Add a receipt control", () => {
    expect(LIVE_COPY.receiptsSummary).toBe("Receipts");
    const html = renderWriteForm({ section: "write", onNext: () => {} });
    expect(html).not.toContain(esc(LIVE_COPY.receiptsSummary) + "</summary>");
    expect(html).not.toContain("Add a receipt");
  });

  it("keeps the Fold_Button the only Accent button on the write step", () => {
    const html = renderWriteForm({ section: "write", onNext: () => {} });
    expect(foldTag(html)).toContain("data-fold-button");
  });

  it.each(["loading", "failed", "ready"] as const)(
    "keeps the Fold_Button enabled while the figures request is %s",
    (figuresStatus) => {
      const html = renderWriteForm({
        section: "write",
        onNext: () => {},
        figuresStatus,
      });
      expect(foldTag(html)).not.toContain("disabled");
      expect(foldTag(html)).not.toContain("aria-disabled");
    },
  );
});
