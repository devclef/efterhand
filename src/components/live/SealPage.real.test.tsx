import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WRITE_COPY } from "@/components/write/copy";
import { DEMO_FIGURES } from "@/lib/figures/demo";

import {
  PREPARE_PATH,
  SEAL_PATH,
  sealApi,
} from "./api";
import { LIVE_COPY, REAL_COPY } from "./copy";
import type { SealState } from "./seal-machine";
import type { SealDeps } from "./seal-runner";
import { listPickableSeries } from "./catalogue-list";
import { SealStep } from "./seal-step/SealStep";
import { WriteForm, type WriteFormProps } from "./WriteForm";
import {
  initialStepperState,
  reduceStepper,
  stepName,
  type StepperStep,
} from "./stepper/live-steps";

// Real_Mode tests for SealPage. The file renders
// with renderToStaticMarkup, so the flow's state and the stepper's step are
// set per render through the stubs below.

const stub = vi.hoisted(() => ({
  flowState: { tag: "write" } as import("./seal-machine").SealState,
  step: null as null | import("./stepper/live-steps").StepperStep,
  calls: [] as Array<{ deps: unknown; draft: unknown }>,
  keyText: "test-backup-key" as string | null,
  crypto: { browserAuthenticatorPort: {} },
}));

vi.mock("./useSealFlow", () => ({
  useSealFlow: (deps: unknown, draft: unknown) => {
    stub.calls.push({ deps, draft });
    return {
      state: stub.flowState,
      onCreatePress: () => {},
      onConfirmPress: () => {},
      onExistingPress: () => {},
      onFallbackStart: () => {},
      onFallbackSealPress: () => {},
      onFallbackDecline: () => {},
      onRetry: () => {},
      getBackupKeyText: () => stub.keyText,
    };
  },
}));

vi.mock("./useCryptoModule", () => ({
  useCryptoModule: () => stub.crypto,
}));

vi.mock("./prf-hint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./prf-hint")>()),
  usePrfHint: () => "missing",
}));

vi.mock("@/components/reveal/figures-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/reveal/figures-api")>()),
  useFigures: () => ({ status: "loading" }),
}));

// A static render has no router.
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

// Starts the page on the step under test. Everything it shows is the real one.
vi.mock("./stepper/live-steps", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./stepper/live-steps")>();
  return {
    ...actual,
    initialStepperState: (step?: import("./stepper/live-steps").StepperStep) =>
      actual.initialStepperState(stub.step ?? step),
  };
});

import { SealPage } from "./SealPage";

const BASE = {
  rpId: "letters.example",
  appOrigin: "https://letters.example",
};

const SEALED: SealState = {
  tag: "sealed",
  letterId: "letter-1",
  sealedAt: "2026-11-24T10:00:00.000Z",
  opensAt: "2029-11-24T00:00:00.000Z",
  offsetMs: 0,
  factors: "passkey",
  envelopeHash: "a".repeat(64),
  onShelf: true,
};

const SEAL_FORM_TAGS = [
  "write",
  "creating",
  "using_existing",
  "created",
  "confirming",
  "preparing",
  "sealing",
] as const;
const FAILURE_TAGS = [
  "cannot_lock",
  "cancelled",
  "failed",
  "fallback_key",
] as const;

/** The text forbidden on every Real_Mode step and failure screen. */
const TEST_NOTICE =
  "This is a test site. A letter sealed here can only be opened here, or with its backup key.";
const FORBIDDEN_VISIBLE = [
  /demo/i,
  /rehearsal/i,
  /(?<!\d)30(?: seconds|-second)/i,
];
const FORBIDDEN_MARKUP = [
  LIVE_COPY.backToHome,
  "data-demo-label",
  "data-live-rehearsal",
  TEST_NOTICE,
];

interface Pair {
  name: string;
  step: StepperStep;
  state: SealState;
  /** The one h1 the step must hold, where the design fixes its text. */
  h1?: string;
}

/** The writing screens, which are whole pages of the new look. */
const WRITING_STEPS = [
  { step: "letter", h1: WRITE_COPY.nameLabel },
  { step: "questions", h1: WRITE_COPY.questionsHeading },
  { step: "numbers", h1: WRITE_COPY.numbersHeading },
] as const;

/** Every step and Seal_State pair of the Real_Mode table (design). */
export const PAIRS: Pair[] = [
  ...WRITING_STEPS.map(({ step, h1 }) => ({
    name: `${step} / write`,
    step,
    state: { tag: "write" } as SealState,
    h1,
  })),
  ...SEAL_FORM_TAGS.map((tag) => ({
    name: `seal / ${tag}`,
    step: "seal" as const,
    state: { tag } as SealState,
    h1: tag === "write" ? LIVE_COPY.sealHeading : undefined,
  })),
  {
    name: "seal / cannot_lock",
    step: "seal",
    state: { tag: "cannot_lock", passkeyCreated: false },
  },
  { name: "seal / cancelled", step: "seal", state: { tag: "cancelled" } },
  {
    name: "seal / failed",
    step: "seal",
    state: { tag: "failed", kind: "network", passkeyCreated: false },
    h1: stepName("seal"),
  },
  {
    name: "seal / fallback_key",
    step: "seal",
    state: { tag: "fallback_key", origin: "cannot_lock", passkeyCreated: false },
    h1: LIVE_COPY.fallbackTitle,
  },
  {
    name: "seal / fallback_key (seal_step origin)",
    step: "seal",
    state: { tag: "fallback_key", origin: "seal_step", passkeyCreated: false },
    h1: LIVE_COPY.fallbackTitle,
  },
  {
    name: "sealed / sealed",
    step: "sealed",
    state: SEALED,
    h1: REAL_COPY.stillSealed,
  },
];

function renderReal(step: StepperStep, state: SealState): string {
  stub.step = step;
  stub.flowState = state;
  try {
    return renderToStaticMarkup(createElement(SealPage, BASE));
  } finally {
    stub.step = null;
    stub.flowState = { tag: "write" };
  }
}

/** The visible text of the markup: scripts, styles and tags removed. */
function visibleText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ");
}

function countOf(html: string, needle: string): number {
  return html.split(needle).length - 1;
}

function h1Texts(html: string): string[] {
  return [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map(
    (match) => match[1] ?? "",
  );
}

function backButtonTag(html: string): string | undefined {
  return html.match(/<button[^>]*data-back-to-letter=""[^>]*>/)?.[0];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  stub.calls = [];
  stub.keyText = "test-backup-key";
});

for (const pair of PAIRS) {
  describe(`Real_Mode, ${pair.name}`, () => {
    it("shows one page: a writing screen, or the Live_Stepper in the Scene", () => {
      const html = renderReal(pair.step, pair.state);
      const writing = WRITING_STEPS.some(({ step }) => step === pair.step);
      expect(countOf(html, 'data-look="22"')).toBe(writing ? 1 : 0);
      expect(countOf(html, `data-screen="${pair.step}"`)).toBe(writing ? 1 : 0);
      for (const old of ["data-live-stepper", "data-topbar=", "data-soil-strip"]) {
        expect(countOf(html, old), old).toBe(writing ? 0 : 1);
      }
    });

    it("holds one main and one page header, and the root attributes tools/qa reads", () => {
      const html = renderReal(pair.step, pair.state);
      expect(countOf(html, "<main")).toBe(1);
      expect(html.slice(0, html.indexOf("<main")).match(/<header/g)).toHaveLength(1);
      expect(html).toMatch(
        new RegExp(
          '<div data-rp-id="letters.example" data-app-origin="https://letters.example" ' +
            `data-seal-mode="real" data-live-step="${pair.state.tag}">`,
        ),
      );
    });

    it("holds exactly one h1", () => {
      const html = renderReal(pair.step, pair.state);
      const headings = h1Texts(html);
      expect(headings).toHaveLength(1);
      if (pair.h1 !== undefined) expect(headings[0]).toContain(pair.h1);
    });

    it("carries no home link, demo label, rehearsal line or Test_Notice markup", () => {
      const html = renderReal(pair.step, pair.state);
      for (const marker of FORBIDDEN_MARKUP) {
        expect(html, marker).not.toContain(marker);
      }
    });

    it("shows no visible text that Requirement 4.11 forbids", () => {
      const text = visibleText(renderReal(pair.step, pair.state));
      for (const pattern of FORBIDDEN_VISIBLE) {
        expect(text, String(pattern)).not.toMatch(pattern);
      }
    });
  });
}

describe("Real_Mode Seal step", () => {
  for (const tag of SEAL_FORM_TAGS) {
    it(`shows the intro once, before the date picker, with the Backup_Choice and the press (${tag})`, () => {
      const html = renderReal("seal", { tag } as SealState);
      expect(countOf(html, REAL_COPY.intro)).toBe(1);
      const picker = html.indexOf('id="real-opens-on"');
      expect(picker).toBeGreaterThan(-1);
      expect(html.indexOf(REAL_COPY.intro)).toBeLessThan(picker);
      expect(html).toContain("data-backup-choice");
      expect(html).toContain("data-press-column");
    });
  }

  // The screens for it are later work (spec 22), so the path must stay unreachable.
  it("offers no control for a passkey the writer already has", () => {
    for (const { step, state } of PAIRS) {
      expect(visibleText(renderReal(step, state))).not.toMatch(/already have|existing passkey/i);
    }
    const source = readFileSync(new URL("./SealPage.tsx", import.meta.url), "utf8");
    expect(source).not.toContain("onExistingPress");
  });

  it("holds Back enabled only while the tag is write", () => {
    const enabled = backButtonTag(renderReal("seal", { tag: "write" }));
    expect(enabled).toBeDefined();
    expect(enabled).not.toContain("disabled");
    for (const tag of SEAL_FORM_TAGS.filter((value) => value !== "write")) {
      const disabled = backButtonTag(renderReal("seal", { tag } as SealState));
      expect(disabled, tag).toBeDefined();
      expect(disabled, tag).toContain("disabled");
    }
  });
});

describe("Real_Mode writing screens", () => {
  it.each(WRITING_STEPS)("have no opening date and no old line ($step)", ({ step }) => {
    const html = renderReal(step, { tag: "write" });
    expect(html).not.toContain('id="real-opens-on"');
    expect(html).not.toContain(REAL_COPY.intro);
    expect(html).not.toContain("Seal your own letter");
  });
});

describe("Real_Mode press with no opening date", () => {
  function renderSealStep(needsDate: boolean): string {
    return renderToStaticMarkup(
      createElement(SealStep, {
        tag: "write",
        backupChoice: "card",
        onBackupChoice: () => {},
        pressBlocked: needsDate,
        ready: true,
        mode: "write",
        questionCount: 0,
        prfMissing: false,
        onCreatePress: () => {},
        onConfirmPress: () => {},
        onAttempt: () => {},
        needsDate,
      }),
    );
  }

  /** The markup from the press column on: the press and its status line only. */
  function pressColumn(html: string): string {
    return html.slice(html.indexOf("data-press-column"));
  }

  it("blocks the press and says so on the status line", () => {
    const html = renderSealStep(true);
    expect(html).toContain(REAL_COPY.pressNeedsDate);
    expect(pressColumn(html)).toMatch(/aria-disabled="true"|disabled=""/);
  });

  it("does not block the press once a date is chosen", () => {
    const html = renderSealStep(false);
    expect(html).not.toContain(REAL_COPY.pressNeedsDate);
    expect(pressColumn(html)).not.toMatch(/aria-disabled="true"|disabled=""/);
  });
});

describe("Real_Mode Back from the Seal step", () => {
  it("returns to Questions with the draft unchanged", () => {
    const start = initialStepperState("seal");
    const back = reduceStepper(start, { type: "BACK" });
    expect(back.step).toBe("questions");
    expect(back.draft).toEqual(start.draft);
  });
});

describe("Real_Mode requests and failure screens", () => {
  it("hands every render the Real_Routes api", () => {
    for (const pair of PAIRS) renderReal(pair.step, pair.state);
    expect(stub.calls.length).toBeGreaterThan(0);
    for (const call of stub.calls) {
      expect((call.deps as SealDeps).api).toBe(sealApi);
    }
  });

  it("sends prepare and seal to the Real_Routes and nothing to a demo route", async () => {
    renderReal("letter", { tag: "write" });
    const deps = stub.calls[0]?.deps as SealDeps;
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await deps.api.prepare();
    await deps.api.seal({ letterId: "L", envelope: {}, envelopeHash: "h" });

    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls).toEqual([PREPARE_PATH, SEAL_PATH]);
    expect(urls.some((url) => url.includes("/demo"))).toBe(false);
  });

  for (const tag of FAILURE_TAGS) {
    it(`replaces the step content on ${tag} and keeps Press the seal current`, () => {
      const pair = PAIRS.find((candidate) => candidate.state.tag === tag);
      if (pair === undefined) throw new Error(`no pair for ${tag}`);
      const html = renderReal(pair.step, pair.state);
      expect(html).not.toContain("data-seal-intro");
      expect(html).toContain(stepName("seal"));
      expect(countOf(html, 'data-state="current"')).toBe(1);
    });
  }
});

describe("Real_Mode failure screens carry no demo or test-notice text", () => {
  for (const tag of FAILURE_TAGS) {
    it(`keeps every forbidden marker and phrase out of ${tag}`, () => {
      const pair = PAIRS.find((candidate) => candidate.state.tag === tag);
      if (pair === undefined) throw new Error(`no pair for ${tag}`);
      const html = renderReal(pair.step, pair.state);
      for (const marker of FORBIDDEN_MARKUP) {
        expect(html, marker).not.toContain(marker);
      }
      const text = visibleText(html);
      for (const pattern of FORBIDDEN_VISIBLE) {
        expect(text, String(pattern)).not.toMatch(pattern);
      }
    });

    it(`hands the ${tag} screen the Real_Routes api`, () => {
      const pair = PAIRS.find((candidate) => candidate.state.tag === tag);
      if (pair === undefined) throw new Error(`no pair for ${tag}`);
      stub.calls = [];
      renderReal(pair.step, pair.state);
      expect(stub.calls.length).toBeGreaterThan(0);
      for (const call of stub.calls) {
        expect((call.deps as SealDeps).api).toBe(sealApi);
      }
    });
  }
});

// The opening date is held by SealPage in its own state (`opensOn`), not in the
// stepper reducer. These checks do not press Back: clicks cannot run in this Node
// environment (no DOM library). They render the Seal step's picker with a chosen
// date and read SealPage's source for the state. The Back transition itself is
// untested here.
describe("Real_Mode opening date on the Seal step (Back not exercised)", () => {
  const CHOSEN = "2029-11-24";

  function renderSealStepWithDate(value: string | null): string {
    const props: WriteFormProps = {
      series: listPickableSeries(DEMO_FIGURES),
      state: { tag: "write" },
      cryptoLoaded: true,
      onCreatePress: () => {},
      onConfirmPress: () => {},
      text: "",
      metricIds: [],
      warningTicked: false,
      backupCardTicked: false,
      onBack: () => {},
      realDate: {
        value,
        min: "2027-01-01",
        timeZoneFallback: false,
        onChange: () => {},
      },
    };
    return renderToStaticMarkup(createElement(WriteForm, props));
  }

  it("the Seal step shows the chosen date in the picker", () => {
    const html = renderSealStepWithDate(CHOSEN);
    const input = html.match(/<input[^>]*id="real-opens-on"[^>]*>/)?.[0] ?? "";
    expect(input).toContain(`value="${CHOSEN}"`);
  });

  it("the Back control is enabled on the Seal step with a date chosen", () => {
    const back = backButtonTag(renderSealStepWithDate(CHOSEN));
    expect(back).toBeDefined();
    expect(back).not.toContain("disabled");
  });

  it("SealPage holds the date in its own state and passes it to the picker", () => {
    const source = readFileSync(new URL("./SealPage.tsx", import.meta.url), "utf8");
    expect(source).toContain("const [opensOn, setOpensOn] = useState<string | null>(null);");
    expect(source).toContain("value: opensOn,");
  });
});
