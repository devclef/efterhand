import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WRITE_COPY } from "@/components/write/copy";
import card from "@/lib/cards/card.module.css";

import {
  PREPARE_PATH,
  SEAL_PATH,
  sealApi,
} from "./api";
import { LIVE_COPY, REAL_COPY } from "./copy";
import type { SealState } from "./seal-machine";
import type { SealDeps } from "./seal-runner";
import {
  initialStepperState,
  reduceStepper,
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
/** The data-screen of each failure. All are whole pages of the new look. */
const FAILURE_SCREENS: Record<string, string> = {
  cannot_lock: "failed",
  cancelled: "failed",
  failed: "failed",
  fallback_key: "backup-only",
};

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
    h1: tag === "created" ? WRITE_COPY.confirmHeading : WRITE_COPY.sealHeading,
  })),
  {
    name: "seal / cannot_lock",
    step: "seal",
    state: { tag: "cannot_lock", passkeyCreated: false },
    h1: WRITE_COPY.failedHeading,
  },
  {
    name: "seal / cancelled",
    step: "seal",
    state: { tag: "cancelled" },
    h1: WRITE_COPY.failedHeading,
  },
  {
    name: "seal / cancelled (asked for a passkey the writer has)",
    step: "seal",
    state: { tag: "cancelled", askedForExisting: true },
    h1: WRITE_COPY.failedHeading,
  },
  {
    name: "seal / failed",
    step: "seal",
    state: { tag: "failed", kind: "network", passkeyCreated: false },
    h1: WRITE_COPY.failedHeading,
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
    name: "seal / sealed",
    step: "seal",
    state: SEALED,
    h1: WRITE_COPY.sealedUntil,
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

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  stub.calls = [];
  stub.keyText = "test-backup-key";
});

for (const pair of PAIRS) {
  describe(`Real_Mode, ${pair.name}`, () => {
    it("shows one page: a screen of the new look, or the Live_Stepper in the Scene", () => {
      const html = renderReal(pair.step, pair.state);
      const isOld = pair.step === "sealed";
      const screen =
        pair.state.tag === "created" ? "confirm" : (FAILURE_SCREENS[pair.state.tag] ?? pair.step);
      expect(countOf(html, 'data-look="22"')).toBe(isOld ? 0 : 1);
      expect(countOf(html, `data-screen="${screen}"`)).toBe(isOld ? 0 : 1);
      for (const old of ["data-live-stepper", "data-topbar=", "data-soil-strip"]) {
        expect(countOf(html, old), old).toBe(isOld ? 1 : 0);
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
  it("has the date, the wax colours, the backup box and the passkey switch until it is stored", () => {
    for (const tag of SEAL_FORM_TAGS.filter((value) => value !== "created")) {
      const html = renderReal("seal", { tag } as SealState);
      for (const part of ['name="opens-on"', 'name="backup"', 'type="radio"', "data-existing-passkey"]) {
        expect(html, `${tag} ${part}`).toContain(part);
      }
    }
    expect(renderReal("seal", SEALED)).not.toMatch(/<input|data-existing-passkey/);
  });

  it("puts one key on the backup key screen, and the same key on one card for print", () => {
    stub.keyText = "ABCD-EFGH-JKM";
    const html = renderReal("seal", { tag: "fallback_key", origin: "cancelled", passkeyCreated: false });
    expect(countOf(html, "data-live-key=")).toBe(1);
    expect(countOf(html, `${card.card} ${card.page}`)).toBe(1);
    const printed = html.slice(html.indexOf("data-live-print-card"));
    for (const group of ["ABCD", "EFGH", "JKM"]) expect(printed).toContain(`>${group}</span>`);
    expect(printed).not.toMatch(/<svg|\/l\/|#k=/);
  });

  it("offers Back on Seal while the tag is write, and on Backup key only", () => {
    const back = `>${WRITE_COPY.back}</button>`;
    for (const { step, state } of PAIRS.filter((pair) => pair.step === "seal")) {
      expect(renderReal(step, state).includes(back), state.tag).toBe(["write", "fallback_key"].includes(state.tag));
    }
  });

  it("says a letter is sealed only once it is stored", () => {
    for (const tag of SEAL_FORM_TAGS) {
      const html = renderReal("seal", { tag } as SealState);
      expect(html, tag).not.toContain(WRITE_COPY.sealedUntil);
    }
    expect(renderReal("seal", SEALED)).toContain(WRITE_COPY.sealedUntil);
  });
});

describe("Real_Mode writing screens", () => {
  it.each(WRITING_STEPS)("have no opening date and no old line ($step)", ({ step }) => {
    const html = renderReal(step, { tag: "write" });
    expect(html).not.toContain('name="opens-on"');
    expect(html).not.toContain(REAL_COPY.intro);
    expect(html).not.toContain("Seal your own letter");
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
    it(`shows ${tag} as its own page, with no wax button and no step track`, () => {
      const pair = PAIRS.find((candidate) => candidate.state.tag === tag);
      if (pair === undefined) throw new Error(`no pair for ${tag}`);
      const html = renderReal(pair.step, pair.state);
      expect(html).not.toContain("data-press");
      expect(html).not.toContain('data-state="current"');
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
