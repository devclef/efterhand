import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { LIVE_COPY, REAL_COPY } from "./copy";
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

// Show the PRF_Hint so the Write step renders it (R16.1).
vi.mock("./prf-hint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./prf-hint")>()),
  usePrfHint: () => "missing",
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
    for (const step of [...WRITING, "seal"] as const) {
      pageStub.step = step;
      const html = render();
      expect(html).not.toContain(esc(LIVE_COPY.letterEmpty));
      expect(html).not.toContain(esc(WRITE_COPY.answerMissing.split("{n}")[1] ?? "?"));
      expect(html).not.toContain(esc(WRITE_COPY.ownUnfinished));
      expect(html).not.toContain(esc(LIVE_COPY.warningUnticked));
      expect(html).not.toContain(esc(REAL_COPY.dateMissing));
    }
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

describe("SealPage puts the old steps, and only them, on the Scene shell", () => {
  afterEach(() => {
    pageStub.step = null;
  });

  it("has the backdrop, the Calm control, no Demo chip and no sound around Seal", () => {
    pageStub.step = "seal";
    const html = render();
    expect(html).toContain("data-soil-strip");
    expect(html).toContain('data-topbar-slot="calm"');
    expect(html).not.toContain('data-topbar-slot="chip"');
    expect(html).not.toContain('data-topbar-slot="sound"');
    expect(html).toMatch(
      /<h1[^>]*data-step-heading=""[^>]*tabindex="-1"[^>]*>Press the seal\.<\/h1>/,
    );
  });

  it("leaves the new look's mark off Seal, so the old look's rules hold there", () => {
    pageStub.step = "seal";
    expect(render()).not.toContain("data-look");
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

describe("SealPage shows the Seal_Button only on the Press the seal step (spec 20, Part C)", () => {
  const sealedState: SealState = {
    tag: "sealed",
    letterId: "letter-1",
    sealedAt: "2026-11-16T10:00:00.000Z",
    opensAt: "2027-02-16T00:00:00.000Z",
    offsetMs: 0,
    factors: "both",
    envelopeHash: "a".repeat(64),
    onShelf: true,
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

  it("hands over to the Keep step's guard on the first sealed render with a held key", () => {
    pageStub.step = "seal";
    for (const factors of ["backup", "both"] as const) {
      expect(guardFor({ ...sealed, factors }), factors).toBe(true);
      // The page's own draft guard is off. Only the Keep step's is on.
      expect(guardStub.active, factors).toEqual([false, true]);
    }
  });
});
