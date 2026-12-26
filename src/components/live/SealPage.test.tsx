import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LIVE_COPY } from "./copy";
import { figuresResponseFrom } from "@/components/reveal/figures-stub.test-data";
import { WRITE_COPY } from "@/components/write/copy";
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
    onExistingPress: () => {},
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

// A static render has no router.
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

// The figures response and the step are set per test. Left null, the page has
// no response yet and starts on Letter.
const pageStub = vi.hoisted(() => ({
  figures: null as import("@/components/reveal/figures-api").FiguresState | null,
  step: null as null | import("./stepper/live-steps").StepperStep,
}));

vi.mock("@/components/reveal/figures-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/reveal/figures-api")>()),
  useFigures: () => pageStub.figures ?? { status: "loading" },
}));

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
      const state = actual.initialStepperState(pageStub.step ?? step);
      return guardStub.draft === null ? state : { ...state, draft: guardStub.draft };
    },
  };
});

import { SealPage } from "./SealPage";
import { INITIAL_WRITE_DRAFT } from "./write-draft";

const BASE = {
  rpId: "letters.example",
  appOrigin: "https://letters.example",
};

const render = () => renderToStaticMarkup(createElement(SealPage, BASE));

const WRITING = ["letter", "questions", "numbers"] as const;

describe("SealPage on first load", () => {
  it("puts the Letter screen inside the data-seal-mode root", () => {
    const html = render();
    // The QA walks read this marker, so it stays on the page root.
    const root = html.indexOf('data-seal-mode="real"');
    expect(root).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('data-screen="letter"')).toBeGreaterThan(root);
  });

  it("holds no validation message, including the date (spec 09, A4.4)", () => {
    for (const step of WRITING) {
      pageStub.step = step;
      const html = render();
      expect(html).not.toContain(esc(LIVE_COPY.letterEmpty));
      expect(html).not.toContain(esc(WRITE_COPY.answerMissing.split("{n}")[1] ?? "?"));
      expect(html).not.toContain(esc(WRITE_COPY.ownUnfinished));
    }
    pageStub.step = "seal";
    guardStub.draft = { ...INITIAL_WRITE_DRAFT, text: "Dear me", answers: ["The move"] };
    const seal = render();
    expect(seal).not.toContain(esc(WRITE_COPY.understandFirst));
    expect(seal).not.toContain(esc(WRITE_COPY.dateFirst));
    expect(seal).not.toContain(esc(WRITE_COPY.openingTooSoon.split("{date}")[0] ?? "?"));
    guardStub.draft = null;
    pageStub.step = null;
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
        onShelf: true,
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

describe("SealPage puts the failure screens on the Scene shell, and Seal in the new look", () => {
  afterEach(() => {
    pageStub.step = null;
  });

  it("has the backdrop, the Calm control, no Demo chip and no sound around a failure", () => {
    pageStub.step = "seal";
    flowStub.state = { tag: "failed", kind: "network", passkeyCreated: false };
    const html = render();
    flowStub.state = { tag: "write" };
    expect(html).toContain("data-soil-strip");
    expect(html).toContain('data-topbar-slot="calm"');
    expect(html).not.toContain('data-topbar-slot="chip"');
    expect(html).not.toContain('data-topbar-slot="sound"');
    expect(html).not.toContain("data-look");
    expect(html).toMatch(/<h1[^>]*data-step-heading=""[^>]*tabindex="-1"[^>]*>Press the seal<\/h1>/);
  });

  it("gives every failure one heading that can take the focus", () => {
    pageStub.step = "seal";
    flowStub.keyText = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGG";
    for (const state of [
      { tag: "cannot_lock", passkeyCreated: false },
      { tag: "cancelled" },
      { tag: "failed", kind: "network", passkeyCreated: false },
      { tag: "fallback_key", origin: "cannot_lock", passkeyCreated: false },
    ] satisfies SealState[]) {
      flowStub.state = state;
      expect(render().match(/<h1[^>]*data-step-heading=""[^>]*tabindex="-1"/g), state.tag).toHaveLength(1);
    }
    flowStub.state = { tag: "write" };
    flowStub.keyText = null;
  });

  it("puts nothing of the old look around Seal", () => {
    pageStub.step = "seal";
    const html = render();
    expect(html.match(/data-look="22"/g)).toHaveLength(1);
    expect(html).not.toMatch(/data-soil-strip|data-live-stepper|data-topbar/);
  });

  it("puts nothing of the old look around This device cannot lock and Backup key only", () => {
    pageStub.step = "seal";
    flowStub.keyText = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGG";
    for (const [state, screen] of [
      [{ tag: "cannot_lock", passkeyCreated: false }, "failed"],
      [{ tag: "fallback_key", origin: "cannot_lock", passkeyCreated: false }, "backup-only"],
      [{ tag: "fallback_key", origin: "seal_step", passkeyCreated: false }, "backup-only"],
    ] satisfies [SealState, string][]) {
      flowStub.state = state;
      const html = render();
      expect(html.match(/data-look="22"/g), state.tag).toHaveLength(1);
      expect(html, state.tag).toContain(`data-look="22" data-screen="${screen}"`);
      expect(html, state.tag).not.toMatch(/data-soil-strip|data-live-stepper|data-topbar|data-scene/);
    }
    flowStub.state = { tag: "write" };
    flowStub.keyText = null;
  });

  it("keeps cancelled on the Scene shell", () => {
    pageStub.step = "seal";
    flowStub.state = { tag: "cancelled" };
    const html = render();
    flowStub.state = { tag: "write" };
    expect(html).toContain("data-soil-strip");
    expect(html).toContain("data-live-stepper");
    expect(html).not.toContain("data-look");
  });
});

describe("SealPage passes each figure's value and source to Numbers", () => {
  const response = figuresResponseFrom(DEMO_FIGURES);

  afterEach(() => {
    pageStub.figures = null;
    pageStub.step = null;
    guardStub.draft = null;
  });

  it("shows the value, unit, period and source of every official series", () => {
    pageStub.figures = { status: "ready", figures: response };
    pageStub.step = "numbers";
    let checked = 0;
    for (const { metric, figure } of response.series) {
      if (figure === null || figure.kind !== "official") continue;
      checked += 1;
      // A ticked figure is never behind "Show more".
      guardStub.draft = { ...INITIAL_WRITE_DRAFT, metricIds: [metric.id] };
      const html = render();
      const shown = displayFigureValue(figure.value, figure.unit, figure.region);
      expect(html).toContain(esc(shown.text));
      expect(html).toContain(`<dd>${esc(figure.source)}</dd>`);
      expect(html).toContain(esc(figure.source_url));
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("leaves a series with no figure out", () => {
    const first = response.series[0]!;
    const names = () => render().match(/<input[^>]*type="checkbox"/g)?.length;
    pageStub.step = "numbers";
    pageStub.figures = { status: "ready", figures: { ...response, series: [first] } };
    expect(names()).toBe(1);
    pageStub.figures = {
      status: "ready",
      figures: { ...response, series: [{ ...first, figure: null }] } as typeof response,
    };
    expect(names()).toBeUndefined();
  });

  it.each(["loading", "failed"] as const)("says so in one line while the figures are %s", (status) => {
    pageStub.figures = { status } as typeof pageStub.figures;
    pageStub.step = "numbers";
    const html = render();
    expect(html).toContain(esc(status === "loading" ? WRITE_COPY.figuresLoading : WRITE_COPY.figuresFailed));
    expect(html).toContain('name="own-value"');
  });
});

describe("SealPage writing screens' wording (spec 11, L2.7 and L4.3)", () => {
  afterEach(() => {
    pageStub.step = null;
  });

  it.each(WRITING)("carries no retired phrase or time word on %s", (step) => {
    pageStub.step = step;
    // The question a new letter starts with is the one place "right now" may
    // appear (spec 15, 8.2).
    const lower = render().replaceAll(`>${DEFAULT_QUESTION}</textarea>`, "").toLowerCase();
    for (const phrase of [
      "right now",
      "currently",
      "today, the thing i most want to remember is",
      "over the past few months, i have been",
      "what was on your mind most days?",
      "what were you looking forward to?",
      "start from one:",
      "answer them in your letter too",
    ]) {
      expect(lower, phrase).not.toContain(phrase);
    }
  });
});

describe("SealPage backup-only seal (spec 06, Part A)", () => {
  afterEach(() => {
    flowStub.state = { tag: "write" };
    flowStub.keyText = null;
    pageStub.step = null;
  });

  it("the fallback_key screen has exactly one h1, from either origin", () => {
    flowStub.keyText = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGG";
    for (const origin of ["seal_step", "cannot_lock"] as const) {
      pageStub.step = "seal";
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

describe("the wax button (spec 20, Part C)", () => {
  afterEach(() => {
    flowStub.state = { tag: "write" };
    flowStub.keyText = null;
    pageStub.step = null;
  });

  it("is on Seal until the letter is stored, and on no failure screen", () => {
    pageStub.step = "seal";
    flowStub.keyText = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGG";
    const shown = (state: SealState) => {
      flowStub.state = state;
      return render().includes('data-press=""');
    };
    expect(shown({ tag: "write" })).toBe(true);
    expect(shown({ tag: "sealing" })).toBe(true);
    expect(shown({ tag: "created" })).toBe(false);
    expect(shown({ tag: "cannot_lock", passkeyCreated: false })).toBe(false);
    expect(shown({ tag: "cancelled" })).toBe(false);
    expect(shown({ tag: "failed", kind: "network", passkeyCreated: false })).toBe(false);
    expect(shown({ tag: "fallback_key", origin: "cannot_lock", passkeyCreated: false })).toBe(false);
  });
});

describe("SealPage asks before unsaved writing is lost", () => {
  const written = { ...INITIAL_WRITE_DRAFT, text: "Dear me" };

  /** Whether the page turns any leave guard on in its first render. */
  function guardFor(state: SealState, draft = written): boolean {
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
    return guardStub.active.includes(true);
  }

  afterEach(() => {
    flowStub.state = { tag: "write" };
    flowStub.keyText = null;
    pageStub.step = null;
    guardStub.draft = null;
    guardStub.active = [];
  });

  it("guards a written draft on every writing screen and on Press the seal", () => {
    for (const step of [...WRITING, "seal"] as const) {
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

  it("guards a letter that only has a name", () => {
    expect(guardFor({ tag: "write" }, { ...INITIAL_WRITE_DRAFT, name: "Autumn" })).toBe(true);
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
    onShelf: true,
  };

  it("does not guard once a passkey-only letter is sealed", () => {
    expect(guardFor(sealed)).toBe(false);
    expect(guardStub.active).not.toContain(true);
  });

  it("guards a held backup key on the stored Seal screen, then leaves it to the Keep step", () => {
    for (const factors of ["backup", "both"] as const) {
      pageStub.step = "seal";
      expect(guardFor({ ...sealed, factors }), factors).toBe(true);
      // The draft's guard is off, and the key's is on.
      expect(guardStub.active, factors).toEqual([false, true]);
      pageStub.step = "sealed";
      expect(guardFor({ ...sealed, factors }), factors).toBe(true);
      // The page's two are off. Only the Keep step's is on.
      expect(guardStub.active, factors).toEqual([false, false, true]);
    }
  });
});
