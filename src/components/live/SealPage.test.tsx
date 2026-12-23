import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { LIVE_COPY, REAL_COPY } from "./copy";
import { DESK_COPY } from "./desk/copy";
import { shortUnit } from "./desk/figure-row-text";
import { figuresResponseFrom } from "@/components/reveal/figures-stub.test-data";
import { displayFigureValue } from "@/components/reveal/display-figure";
import { DEMO_FIGURES } from "@/lib/figures/demo";
import { DEFAULT_QUESTION } from "./occasions";
import { sealReducer, INITIAL_SEAL_STATE, type SealEvent, type SealState } from "./seal-machine";

// The seal state the mocked flow reports. Each test sets it; the default is write.
const flowStub = vi.hoisted(() => ({
  state: { tag: "write" } as SealState,
  keyText: null as string | null,
}));

vi.mock("./useSealFlow", () => ({
  useSealFlow: () => ({
    state: flowStub.state,
    onCreatePress: () => {},
    onConfirmPress: () => {},
    onFallbackStart: () => {},
    onBackupOnlyStart: () => true,
    onFallbackSealPress: () => {},
    onFallbackDecline: () => {},
    onRetry: () => {},
    getBackupKeyText: () => flowStub.keyText,
  }),
}));

vi.mock("./useCryptoModule", () => ({
  useCryptoModule: () => null,
}));

// Show the PRF_Hint so the Write step renders it (R16.1).
vi.mock("./prf-hint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./prf-hint")>()),
  usePrfHint: () => "missing",
}));

// The figures response and the stepper step are set per test. Left null, the
// page behaves as before: no response yet, and the real stepper on Write.
const pageStub = vi.hoisted(() => ({
  figures: null as import("@/components/reveal/figures-api").FiguresState | null,
  step: null as null | import("./stepper/live-steps").StepperStep,
}));

vi.mock("@/components/reveal/figures-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/reveal/figures-api")>()),
  useFigures: () => pageStub.figures ?? { status: "loading" },
}));

vi.mock("./stepper/LiveStepper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./stepper/LiveStepper")>();
  return {
    ...actual,
    LiveStepper: (props: import("./stepper/LiveStepper").LiveStepperProps) => {
      if (pageStub.step === null) return actual.LiveStepper(props);
      // Show one step directly, so the picker renders in SSR (no clicks here).
      return props.renderStep({
        step: pageStub.step,
        draft: props.state.draft,
        dispatchDraft: () => {},
        next: () => {},
        back: () => {},
        canGoBack: false,
      });
    },
  };
});

// The leave guard's argument is recorded, since effects do not run in SSR. The
// starting draft is set per test. Left null, the page starts with its own.
const guardStub = vi.hoisted(() => ({
  active: [] as boolean[],
  draft: null as import("./write-draft").WriteDraft | null,
}));

vi.mock("./seal-step/leave-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./seal-step/leave-guard")>()),
  useLeaveGuard: (active: boolean) => {
    guardStub.active.push(active);
  },
}));

vi.mock("./stepper/live-steps", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./stepper/live-steps")>();
  return {
    ...actual,
    initialStepperState: (step?: import("./stepper/live-steps").StepperStep) => {
      const state = actual.initialStepperState(step);
      return guardStub.draft === null ? state : { ...state, draft: guardStub.draft };
    },
  };
});

import { SealPage } from "./SealPage";
import { INITIAL_WRITE_DRAFT } from "./write-draft";

describe("SealPage on first load", () => {
  it("puts the Write step's occasion control inside the data-seal-mode root", () => {
    const html = renderToStaticMarkup(
      createElement(SealPage, {
        rpId: "letters.example",
        appOrigin: "https://letters.example",
      }),
    );
    // The QA walks read this marker, so it stays on the page root.
    const root = html.indexOf('data-seal-mode="real"');
    expect(root).toBeGreaterThanOrEqual(0);
    const occasions = html.search(/<fieldset class="[^"]*occasions[^"]*"/);
    expect(occasions).toBeGreaterThan(root);
    // The Write step is the desk (spec 14, W1): its root carries data-write-desk.
    expect(html).toContain('data-write-desk=""');
  });

  it("holds no validation message, including the date (spec 09, A4.4)", () => {
    const html = renderToStaticMarkup(
      createElement(SealPage, {
        rpId: "letters.example",
        appOrigin: "https://letters.example",
      }),
    );
    expect(html).not.toContain(esc(LIVE_COPY.letterEmpty));
    expect(html).not.toContain(esc(LIVE_COPY.nothingToTestify));
    expect(html).not.toContain(esc(LIVE_COPY.warningUnticked));
    expect(html).not.toContain(esc(REAL_COPY.dateMissing));
  });
});

/** React escapes quotes and ampersands in static markup. */
function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

describe("the Sealing_Flow step order", () => {
  // The happy path goes Write, creating (passkey 1), created, confirming
  // (passkey 2), preparing, sealing, sealed. The figures and PRF_Check come
  // before the passkey on the Write step and are not reducer states.
  it("walks Write, passkey, confirm, prepare, seal, sealed in order", () => {
    const events: SealEvent[] = [
      { type: "CREATE_PRESS" },
      { type: "CREATED" },
      { type: "CONFIRM_PRESS" },
      { type: "CONFIRMED" },
      { type: "PREPARED" },
      {
        type: "SEALED",
        letterId: "wom_test",
        sealedAt: "2026-11-06T10:00:00.000Z",
        opensAt: "2026-12-06T00:00:00.000Z",
        offsetMs: 0,
        factors: "passkey",
        envelopeHash: "a".repeat(64),
      } as SealEvent,
    ];
    const tags: string[] = [INITIAL_SEAL_STATE.tag];
    let state: SealState = INITIAL_SEAL_STATE;
    for (const event of events) {
      state = sealReducer(state, event);
      tags.push(state.tag);
    }
    expect(tags).toEqual([
      "write",
      "creating",
      "created",
      "confirming",
      "preparing",
      "sealing",
      "sealed",
    ]);
  });
});

describe("SealPage has exactly one h1 per step", () => {
  const base = {
    rpId: "letters.example",
    appOrigin: "https://letters.example",
  };

  afterEach(() => {
    pageStub.step = null;
  });

  it("holds the step name in a focusable h1 on Write and Seal", () => {
    for (const step of ["write", "seal"] as const) {
      pageStub.step = step;
      const html = renderToStaticMarkup(createElement(SealPage, base));
      // Write's h1 is the desk heading (spec 14, W2.3); Seal's h1 is the Seal
      // step's own heading (spec 14, S3.2).
      const name =
        step === "write" ? DESK_COPY.heading : "Press the seal\\.";
      expect(html, step).toMatch(
        new RegExp(
          `<h1[^>]*data-step-heading=""[^>]*tabindex="-1"[^>]*>${name}</h1>`,
        ),
      );
      expect(html.split("<h1").length - 1, step).toBe(1);
    }
  });
});

describe("SealPage passes each figure's value and source into the picker", () => {
  afterEach(() => {
    pageStub.figures = null;
    pageStub.step = null;
  });

  it("shows the published value and source of every official series in the receipts on the Write step", () => {
    const response = figuresResponseFrom(DEMO_FIGURES);
    pageStub.figures = { status: "ready", figures: response };
    pageStub.step = "write";

    const html = renderToStaticMarkup(
      createElement(SealPage, {
        rpId: "letters.example",
        appOrigin: "https://letters.example",
      }),
    );

    expect(html).toContain("data-receipt-panel");
    let checked = 0;
    for (const entry of response.series) {
      const figure = entry.figure;
      if (figure === null || figure.kind !== "official") continue;
      checked += 1;
      const shown = displayFigureValue(figure.value, figure.unit, figure.region);
      // The desk row shows the value and its short unit together (spec 14, W11).
      expect(html).toContain(esc(`${shown.text} ${shortUnit(shown.unit)}`));
      expect(html).toContain(esc(`As published: ${figure.value} ${figure.unit}`));
      // The source name sits in the details list, one tap away (spec 11, W7).
      expect(html).toContain(`<dd>${esc(figure.source)}</dd>`);
      expect(html).toContain(esc(figure.source_url));
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("leaves a series with no figure out of the picker", () => {
    const response = figuresResponseFrom(DEMO_FIGURES);
    const first = response.series[0]!;
    const emptied = {
      ...response,
      series: [{ ...first, figure: null }, ...response.series.slice(1)],
    };
    pageStub.figures = { status: "ready", figures: emptied as typeof response };
    pageStub.step = "write";

    const html = renderToStaticMarkup(
      createElement(SealPage, {
        rpId: "letters.example",
        appOrigin: "https://letters.example",
      }),
    );

    expect(html).not.toContain(`id="figure-${first.metric.id}"`);
  });
});

describe("SealPage Write step wording (spec 11, L4.3)", () => {
  const base = { rpId: "letters.example", appOrigin: "https://letters.example" };

  it("carries no retired starter phrase or time word on the Write step", () => {
    const html = renderToStaticMarkup(createElement(SealPage, base));
    // Placeholder text is display text in the author's voice, not a question
    // or a line of the letter (spec 14, Decisions), so it is left out of this
    // scan. The rest of the Write step still has to pass.
    //
    // The default Occasion question "What is on my mind right now?" is the one
    // place "right now" may appear on the Write step. Spec 15 Requirement 8.2
    // allows it, and nothing else on the Write step may use it. Only that exact
    // question text inside a textarea is removed before the scan. The
    // intro and the sign-off are still scanned for "right now".
    const questionText = new RegExp(
      `(<textarea[^>]*>)${DEFAULT_QUESTION.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(</textarea>)`,
      "g",
    );
    const lower = html
      .replace(/placeholder="[^"]*"/g, "")
      .replace(questionText, "$1$2")
      .toLowerCase();
    for (const phrase of [
      "right now, the thing on my mind is",
      "what was on your mind most days?",
      "what were you looking forward to?",
    ]) {
      expect(lower, phrase).not.toContain(phrase);
    }
    for (const word of ["right now", "currently"]) {
      expect(lower, word).not.toContain(word);
    }
    // The intro and the sign-off are the desk's own copy (spec 14, W2.4, W4.4),
    // so "today" is allowed there. No question text may use it (tone.md).
    const questionTexts = [
      ...html.matchAll(
        /<textarea[^>]*class="[^"]*(?:textarea|qInput)[^"]*"[^>]*>([^<]*)<\/textarea>/g,
      ),
    ].map((m) => (m[1] ?? "").toLowerCase());
    expect(questionTexts.length).toBeGreaterThan(0);
    for (const text of questionTexts) {
      expect(text).not.toMatch(/\btoday\b/);
    }
  });
});

describe("SealPage backup-only seal (spec 06, Part A)", () => {
  afterEach(() => {
    flowStub.state = { tag: "write" };
    flowStub.keyText = null;
    pageStub.step = null;
  });

  it("the write step offers Backup_Only_Start on the Seal step", () => {
    pageStub.step = "seal";
    flowStub.state = { tag: "write" };
    const html = renderToStaticMarkup(
      createElement(SealPage, {
        rpId: "letters.example",
        appOrigin: "https://letters.example",
      }),
    );
    expect(html).toContain("data-backup-only-start");
  });

  it("the fallback_key screen has exactly one h1, from either origin", () => {
    flowStub.keyText = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGG";
    for (const origin of ["seal_step", "cannot_lock"] as const) {
      pageStub.step = origin === "seal_step" ? "seal" : null;
      flowStub.state = { tag: "fallback_key", origin, passkeyCreated: false };
      const html = renderToStaticMarkup(
        createElement(SealPage, {
          rpId: "letters.example",
          appOrigin: "https://letters.example",
          }),
      );
      expect(html.split("<h1").length - 1, origin).toBe(1);
    }
  });
});

describe("SealPage shows the Seal_Button only on the Press the seal step (spec 20, Part C)", () => {
  const sealedState: SealState = {
    tag: "sealed",
    letterId: "letter-1",
    sealedAt: "2026-11-16T10:00:00.000Z",
    opensAt: "2027-02-16T00:00:00.000Z",
    offsetMs: 0,
    factors: "both",
    envelopeHash: "a".repeat(64),
  };

  function render(state: SealState, step: null | import("./stepper/live-steps").StepperStep = "seal"): string {
    flowStub.state = state;
    flowStub.keyText = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGG";
    pageStub.step = step;
    return renderToStaticMarkup(
      createElement(SealPage, {
        rpId: "letters.example",
        appOrigin: "https://letters.example",
      }),
    );
  }

  afterEach(() => {
    flowStub.state = { tag: "write" };
    flowStub.keyText = null;
    pageStub.step = null;
  });

  it("renders the Seal_Button on the Press the seal step in the write state", () => {
    expect(render({ tag: "write" })).toContain("data-seal-button");
  });

  it("renders no Seal_Button on cannot_lock", () => {
    expect(render({ tag: "cannot_lock", passkeyCreated: false })).not.toContain("data-seal-button");
  });

  it("renders no Seal_Button on cancelled", () => {
    expect(render({ tag: "cancelled" })).not.toContain("data-seal-button");
  });

  it("renders no Seal_Button on failed", () => {
    expect(render({ tag: "failed", kind: "network", passkeyCreated: false })).not.toContain(
      "data-seal-button",
    );
  });

  it("renders no Seal_Button on fallback_key", () => {
    expect(
      render({ tag: "fallback_key", origin: "cannot_lock", passkeyCreated: false }),
    ).not.toContain("data-seal-button");
  });

  it("renders no Seal_Button once the letter is sealed", () => {
    expect(render(sealedState)).not.toContain("data-seal-button");
  });
});

describe("SealPage Not now drops the frozen figures (spec 20, Part A)", () => {
  // The handler needs a click, and this suite renders static markup only, so
  // the handler body is read from the source. The browser walk checks the
  // behaviour live.
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, "SealPage.tsx"), "utf8");
  const start = source.indexOf("const onFallbackDecline = useCallback(");
  const end = source.indexOf("}, [fallbackOrigin, flowFallbackDecline]);", start);
  const body = source.slice(start, end);

  it("finds the onFallbackDecline handler in SealPage.tsx", () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
  });

  it("returns before touching the figures unless the fallback came from the Seal step", () => {
    const guard = body.indexOf('if (origin !== "seal_step") return;');
    expect(guard).toBeGreaterThan(-1);
    expect(body.indexOf("setPressedFigures(null)")).toBeGreaterThan(guard);
  });

  it("moves focus to the step heading in a frame after Not now from the Seal step", () => {
    expect(body).toContain("window.requestAnimationFrame");
    expect(body).toContain("[data-step-heading]");
  });
});

describe("SealPage asks before unsaved writing is lost", () => {
  const written = { ...INITIAL_WRITE_DRAFT, text: "Dear me" };

  /** The value the page passes to useLeaveGuard on its first render. */
  function guardFor(state: SealState, draft = written): boolean | undefined {
    flowStub.state = state;
    flowStub.keyText = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGG";
    guardStub.draft = draft;
    guardStub.active = [];
    renderToStaticMarkup(
      createElement(SealPage, {
        rpId: "letters.example",
        appOrigin: "https://letters.example",
      }),
    );
    return guardStub.active.at(-1);
  }

  afterEach(() => {
    flowStub.state = { tag: "write" };
    flowStub.keyText = null;
    pageStub.step = null;
    guardStub.draft = null;
    guardStub.active = [];
  });

  it("guards a written draft on Write and on Press the seal", () => {
    for (const step of ["write", "seal"] as const) {
      pageStub.step = step;
      expect(guardFor({ tag: "write" }), step).toBe(true);
    }
  });

  it("guards a written draft on every failure and fallback screen", () => {
    pageStub.step = "seal";
    const states: SealState[] = [
      { tag: "cancelled" },
      { tag: "failed", kind: "network", passkeyCreated: false },
      { tag: "cannot_lock", passkeyCreated: false },
      { tag: "fallback_key", origin: "cannot_lock", passkeyCreated: false },
    ];
    for (const state of states) expect(guardFor(state), state.tag).toBe(true);
  });

  it("does not guard an untouched draft", () => {
    expect(guardFor({ tag: "write" }, INITIAL_WRITE_DRAFT)).toBe(false);
  });

  const sealed: Extract<SealState, { tag: "sealed" }> = {
    tag: "sealed",
    letterId: "letter-1",
    sealedAt: "2026-11-16T10:00:00.000Z",
    opensAt: "2027-02-16T00:00:00.000Z",
    offsetMs: 0,
    factors: "passkey",
    envelopeHash: "a".repeat(64),
  };

  it("does not guard once a passkey-only letter is sealed", () => {
    expect(guardFor(sealed)).toBe(false);
    expect(guardStub.active).not.toContain(true);
  });

  it("hands over to the Keep step's guard on the first sealed render with a held key", () => {
    for (const factors of ["backup", "both"] as const) {
      expect(guardFor({ ...sealed, factors }), factors).toBe(true);
      // The page's own draft guard is off. Only the Keep step's is on.
      expect(guardStub.active, factors).toEqual([false, true]);
    }
  });
});
