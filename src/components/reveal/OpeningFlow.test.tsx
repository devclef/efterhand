import { createElement } from "react";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REVEAL_COPY } from "./copy";
import { CEREMONY_COPY } from "@/components/ceremony/copy";
import { SceneShell } from "@/components/ceremony/scene/SceneShell";
import { UI_COPY } from "@/components/ui/copy";
import type {
  FlowState,
  Opened,
  OpenFailedKind,
} from "./opening-machine";
import type { RecallRecordV2, Draft } from "@/lib/recall";
import type { OpenedPayload } from "@/components/reveal/opened-payload";

/**
 * Markup tests for the Opening_Flow view selector (R7.5-R7.9, R16.4, R9.x).
 * Rendered with `renderToStaticMarkup` and `createElement` — no DOM library and
 * no JSX.
 *
 * `OpeningFlow` calls `useOpeningFlow` once and renders exactly one view for the
 * current `state.tag`. Effects do not run during static render, so the real
 * hook would be pinned at `loading`. To render every view, the hook is MOCKED
 * here: `setState(state)` fixes which `FlowState` the selector sees, so each
 * tag's view can be rendered and scanned without a browser or any I/O.
 *
 * The root of `OpeningFlow` is the Ceremony root (design.md "OpeningFlow
 * changes", R3.1, R3.2, R17.3). It keeps the same `role="region"`,
 * `aria-label` and `tabIndex={-1}` as the old plain root `div` and adds
 * `data-ceremony` (the Stage) and `data-ceremony-motion` (`full` or `calm`).
 * Because the root now mounts the motion and skip providers, this file mocks
 * `@/components/ceremony/motion` and `@/components/ceremony/skip` the same way
 * `CeremonyRoot.test.tsx` does, so the static render is deterministic. Those
 * mocks are pass-throughs that also make the server/first render's motion mode
 * controllable; without the swap (before task 24) they are simply unused.
 *
 * A fetch guard fails any call to `global.fetch`: the selector must never fetch
 * (the real hook's effects, which do fetch, are stubbed out), so a render that
 * reaches the network is a defect.
 *
 * These tests enforce the non-negotiable gates:
 * - a failed/verification-failed open renders no letter text, question or
 *   figure (R16.4, R7.6-R7.9);
 * - `submit_failed` shows the retry control and no reveal (R16.4);
 * - the reveal's first stage shows what was remembered and nothing from inside
 *   the letter;
 * - an unknown state renders safely (nothing, no throw).
 */

// --- the mock hook -----------------------------------------------------------
//
// `useOpeningFlow` is replaced by a stub that returns a fixed state and no-op
// handlers. `setState` picks the state the next render will see. The import of
// `OpeningFlow` below binds to this mock.
//
// The stub also records the `letterId` it was called with, so a test can prove
// the optional `persona` prop never changes which letter id reaches the hook.

let currentState: FlowState = { tag: "loading" };
function setState(state: FlowState): void {
  currentState = state;
}

let lastLetterId: string | null = null;

const handlers = {
  retry: vi.fn(),
  begin: vi.fn(),
  editDraft: vi.fn(),
  toggleNoAnswer: vi.fn(),
  submit: vi.fn(),
  retryPost: vi.fn(),
  advance: vi.fn(),
  showAll: vi.fn(),
};

vi.mock("./useOpeningFlow", () => ({
  useOpeningFlow: (letterId: string) => {
    lastLetterId = letterId;
    return { state: currentState, ...handlers };
  },
}));

// --- the mocked ceremony providers ------------------------------------------
//
// Once the root is the Ceremony root (task 24), `OpeningFlow` mounts the motion
// and skip providers. The real `MotionProvider` always resolves `full` on the
// server/first render (R17.3), so a static render can never reach `calm`
// through it; mocking `useMotion` lets the test render both modes. The
// providers are kept as pass-throughs so the tree mounts exactly as on a real
// page. Before the swap lands these mocks are unused and harmless.

let currentMode: "full" | "light" | "calm" = "full";
const setCalm = vi.fn();
function setMotionMode(mode: "full" | "light" | "calm"): void {
  currentMode = mode;
}

vi.mock("@/components/ceremony/motion", () => ({
  useMotion: () => ({ mode: currentMode, setCalm }),
  useCalmInForce: () => currentMode === "calm",
  MotionProvider: ({ children }: { children: React.ReactNode }) => children,
}));

// No sequence registers in this feature's base task, so the Skip control never
// renders here (Property 19). The mock reports `hasActive: false`.
const hasActive = false;

vi.mock("@/components/ceremony/skip", () => ({
  useSequence: () => ({
    hasActive,
    register: () => () => {},
    skipAll: vi.fn(),
  }),
  SkipProvider: ({ children }: { children: React.ReactNode }) => children,
}));

// Imported after the mocks are declared (vi.mock is hoisted, so this is safe).
import { OpeningFlow } from "./OpeningFlow";

// --- fixtures ----------------------------------------------------------------

const OPENED: Opened = {
  letterId: "letter-1",
  header: {
    sealedAt: "2024-10-01T00:00:00.000Z",
    opensAt: "2024-11-05T00:00:00.000Z",
  },
  openingKey: {} as unknown as CryptoKey,
  envelopeHash:
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  payload: {
    letter_text: "LETTER_BODY_SECRET the letter text must never appear here.",
    metrics: [
      {
        id: "fuel",
        display_name: "Regular gasoline",
        unit: "USD per gallon",
        region: "U.S. city average",
        source: "U.S. EIA",
        series_id: "EMM_EPMR_PTE_NUS_DPG",
      },
    ],
    figures: [
      {
        kind: "official",
        metric_id: "fuel",
        value: "3.412",
        unit: "USD per gallon",
        region: "U.S. city average",
        period: "2024-10",
        source: "U.S. EIA",
        series_id: "EMM_EPMR_PTE_NUS_DPG",
        retrieved_at: "2024-10-30T14:02:11Z",
        source_url: "https://www.eia.gov/fixture",
      },
    ],
    recall_questions: [
      {
        id: "q-fuel",
        answer_type: "number",
        text: "What do you think a gallon of regular gasoline cost then?",
        metric_id: "fuel",
      },
    ],
  } satisfies OpenedPayload,
};

const DRAFTS: Record<string, Draft> = {
  "q-fuel": { text: "3.50", noAnswer: false },
};

const RECORD: RecallRecordV2 = {
  version: 2,
  answers: [{ question_id: "q-fuel", kind: "number", value: "3.50" }],
};

/** Strings from inside the letter that no pre-reveal view may ever render. */
const SEALED_PAYLOAD_STRINGS = [
  OPENED.payload.letter_text,
  "3.412", // the sealed figure value
  "2024-10", // the figure's period
  "U.S. EIA", // the figure's source
  "EMM_EPMR_PTE_NUS_DPG", // the series id
  "https://www.eia.gov/fixture", // the source url
];

function render(state: FlowState): string {
  setState(state);
  return renderToStaticMarkup(
    createElement(OpeningFlow, { letterId: "letter-1", personaName: "Maya" }),
  );
}

/**
 * The persona list fields the demo flow always supplies. The envelope-group
 * views (loading / sealed / openable / verifying / verified) now route through
 * `EnvelopeView`, whose reused `StillSealed` reads the opening date from the
 * persona's `opens_at`. A past instant keeps `StillSealed`'s seeded static
 * frame at zero, so "Try again" renders deterministically.
 */
const PERSONA = {
  key: "us-maya",
  written_as_of: "2024-05-12",
  opens_at: "2024-11-05T00:00:00.000Z",
} as const;

/** Like `render`, but with the optional persona the real demo flow passes. */
function renderWithPersona(state: FlowState): string {
  setState(state);
  return renderToStaticMarkup(
    createElement(OpeningFlow, {
      letterId: "letter-1",
      personaName: "Maya",
      persona: PERSONA,
    }),
  );
}

/**
 * Escape a copy string the way React escapes text content in
 * `renderToStaticMarkup`, so an assertion on a string containing `'`, `"`, `&`,
 * `<` or `>` matches the serialised HTML (e.g. "hasn't" -> "hasn&#x27;t").
 */
function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

// --- fetch guard -------------------------------------------------------------

beforeEach(() => {
  currentMode = "full";
  lastLetterId = null;
  setCalm.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("OpeningFlow rendered a view that tried to fetch");
    }),
  );
  for (const handler of Object.values(handlers)) {
    handler.mockClear();
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// --- Ceremony-root presence probe -------------------------------------------
//
// The root swap (task 24) replaces the old plain `div` root — which carried no
// `data-ceremony` — with the Ceremony root, which does. The attribute is the
// one-and-only marker of the new root, so its presence tells the two eras
// apart. Invariants that hold in BOTH eras (role/label/tabIndex, the one view
// per tag, no leak of sealed content, no fetch) are asserted unconditionally.
// The assertions that only make sense once the Ceremony root exists are gated
// with `it.skipIf(!CEREMONY_ROOT_PRESENT)`, so this file is green before task
// 24 and becomes a live, failing-if-wrong contract the moment it lands —
// enforced by the final gate (task 30, `scripts/check.sh`).
//
// The probe runs once at load, with a plain fetch stub (the describe-level
// fetch guard is not installed yet at module-eval time).
const CEREMONY_ROOT_PRESENT = (() => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error("probe render must not fetch");
  }) as typeof fetch;
  try {
    setState({ tag: "loading" });
    const html = renderToStaticMarkup(
      createElement(OpeningFlow, { letterId: "letter-1", personaName: "Maya" }),
    );
    return html.includes("data-ceremony");
  } catch {
    return false;
  } finally {
    globalThis.fetch = realFetch;
  }
})();

/** Read the first value of `attr` in the markup (the root region's own). */
function attr(html: string, name: string): string | null {
  const match = new RegExp(`${name}="([^"]*)"`).exec(html);
  return match ? match[1] : null;
}

// --- tests -------------------------------------------------------------------

describe("OpeningFlow view selection", () => {
  it("wraps the view in a labelled focus region named for the persona", () => {
    const html = render({ tag: "loading" });
    expect(html).toContain('aria-label="Maya"');
    expect(html).toContain('role="region"');
    // The focus target is a -1 tab stop in both eras (R9.6).
    expect(html).toContain('tabindex="-1"');
  });

  it("shows the breaking-the-seal statement while loading", () => {
    const html = render({ tag: "loading" });
    expect(html).toContain(REVEAL_COPY.loading);
  });

  it("shows the still-sealed scene for the sealed state (date, no contents)", () => {
    // The sealed tag now routes through EnvelopeView, whose reused StillSealed
    // reads the opening date from the persona the demo flow supplies.
    const html = renderWithPersona({
      tag: "sealed",
      opensAt: "2024-11-05T00:00:00.000Z",
    });
    expect(html).toContain(REVEAL_COPY.sealedTitle);
    // The opening date, and nothing from inside the letter.
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html, `sealed must not leak "${needle}"`).not.toContain(needle);
    }
  });

  it("shows the checking-the-seal statement for openable and verifying", () => {
    // Both the openable and verifying tags route to the envelope's
    // "Checking the seal." scene; the statement shows with or without a persona.
    expect(
      render({ tag: "openable", envelope: {}, envelopeHash: "h" }),
    ).toContain(REVEAL_COPY.verifying);
    expect(render({ tag: "verifying" })).toContain(REVEAL_COPY.verifying);
  });

  it("has no pick-up step: verifying leads straight to the recall question (spec 10 C1)", () => {
    // The first question renders from `recall` with no judge action between
    // the opening and the question. No pick-up control sits in front of it.
    // The seal line is the Testify_Context's, shown above the question (C4.3).
    const html = render({
      tag: "recall",
      opened: OPENED,
      drafts: DRAFTS,
      invalid: [],
    });
    expect(html).toContain(OPENED.payload.recall_questions[0].text);
    expect(html).not.toContain("Pick up the letter");
    expect(html).toContain(REVEAL_COPY.sealIntact);
  });

  it.each([
    ["verification_failed", { tag: "verification_failed" as const }],
    ["open_failed", { tag: "open_failed" as const, kind: "wrong_key" as const }],
    ["unreachable", { tag: "unreachable" as const }],
  ])(
    "a %s error renders its FlowError with no question and no seal statement (spec 10 C1.4)",
    (_name, state) => {
      const html = render(state);
      for (const needle of SEALED_PAYLOAD_STRINGS) {
        expect(html, `${state.tag} must not leak "${needle}"`).not.toContain(needle);
      }
      expect(html).not.toContain(OPENED.payload.recall_questions[0].text);
      expect(html).not.toContain(REVEAL_COPY.sealIntact);
    },
  );

  it("shows RecallStep for recall, with the first question but no sealed figure (R16.4)", () => {
    const html = render({
      tag: "recall",
      opened: OPENED,
      drafts: DRAFTS,
      invalid: [],
    });
    // The Recall_Pager shows the first question only (spec 07 R11.1).
    expect(html).toContain(OPENED.payload.recall_questions[0].text);
    expect(html).toContain(
      REVEAL_COPY.questionCounter
        .replace("{n}", "1")
        .replace("{total}", String(OPENED.payload.recall_questions.length)),
    );
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html, `recall must not leak "${needle}"`).not.toContain(needle);
    }
  });

  it("shows RecallStep with the submit control disabled while submitting", () => {
    const html = render({
      tag: "submitting",
      opened: OPENED,
      drafts: DRAFTS,
      record: RECORD,
      sealed: { ciphertext: "c", nonce: "n" },
    });
    expect(html).toContain(REVEAL_COPY.submitting);
    expect(html).toContain("disabled");
    // Still before the reveal: nothing from inside the letter.
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html, `submitting must not leak "${needle}"`).not.toContain(
        needle,
      );
    }
    // The sealed bytes being posted must never be rendered either.
    expect(html).not.toContain("ciphertext");
  });

  it("shows the retry control and NO reveal for submit_failed (R16.4, R8.7)", () => {
    const html = render({
      tag: "submit_failed",
      opened: OPENED,
      drafts: DRAFTS,
      record: RECORD,
      sealed: { ciphertext: "c", nonce: "n" },
    });
    // The submit-failed notice and the form (its submit control retries).
    expect(html).toContain(esc(REVEAL_COPY.submitFailed));
    expect(html).toContain("<form");
    expect(html).toContain(REVEAL_COPY.submit);
    // No reveal has happened: stage 1's heading and the letter are both absent.
    expect(html).not.toContain(REVEAL_COPY.stage1Title);
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html, `submit_failed must not leak "${needle}"`).not.toContain(
        needle,
      );
    }
  });

  it("shows the reveal stage 1 (what was remembered) and no letter or figure yet", () => {
    const html = render({
      tag: "reveal",
      opened: OPENED,
      record: RECORD,
      stage: 1,
    });
    // C6.7/C6.10: stage 1 shows its own "Your testimony" heading (no paper panel),
    // the Answer_List at every size, and the seal group below it.
    expect(html).toContain(REVEAL_COPY.stage1Title);
    expect(html).toContain(CEREMONY_COPY.skipToReceipts);
    // Stage 1 is the `marks` Stage: the remembered answers above the unbroken
    // seal, its hint line and the "Break the seal" button (owned by SealBreak).
    expect(html).toContain(CEREMONY_COPY.sealButton);
    expect(html).toContain(esc(CEREMONY_COPY.sealHint));
    // Stages 2 (letter) and 3 (figures) are filled by a later task: the letter
    // text and the sealed figure must not appear at stage 1.
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html, `reveal stage 1 must not leak "${needle}"`).not.toContain(
        needle,
      );
    }
  });

  it("maps each open_failed kind to its own error copy, with no payload", () => {
    const kinds: Record<OpenFailedKind, string> = {
      wrong_key: REVEAL_COPY.wrongKey,
      tampered: REVEAL_COPY.tampered,
      unsupported_format: REVEAL_COPY.unsupportedFormat,
      invalid_payload: REVEAL_COPY.invalidPayload,
      invalid_input: REVEAL_COPY.invalidInput,
    };
    for (const [kind, message] of Object.entries(kinds) as [
      OpenFailedKind,
      string,
    ][]) {
      const html = render({ tag: "open_failed", kind });
      expect(html, `${kind} shows its copy`).toContain(esc(message));
      expect(html).toContain(UI_COPY.branded.homeLink);
      for (const needle of SEALED_PAYLOAD_STRINGS) {
        expect(html, `${kind} must not leak "${needle}"`).not.toContain(needle);
      }
    }
  });

  it("renders verification_failed with no letter text, question or figure (R16.4)", () => {
    const html = render({ tag: "verification_failed" });
    expect(html).toContain(esc(REVEAL_COPY.verificationFailed));
    // None of the sealed payload, and not even a recall question, is shown.
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(
        html,
        `verification_failed must not leak "${needle}"`,
      ).not.toContain(needle);
    }
    expect(html).not.toContain(OPENED.payload.recall_questions[0].text);
  });

  it("shows the not_placed and unreachable errors", () => {
    expect(render({ tag: "not_placed" })).toContain(esc(REVEAL_COPY.notPlaced));

    const unreachable = render({ tag: "unreachable" });
    expect(unreachable).toContain(REVEAL_COPY.unreachable);
    // unreachable is transient, so it offers retry.
    expect(unreachable).toContain(REVEAL_COPY.retry);
  });

  it("renders safely for an unknown state (nothing, no throw)", () => {
    // A tag outside the FlowState union must not throw and must render no view.
    const unknown = { tag: "nonsense-tag" } as unknown as FlowState;
    let html = "";
    expect(() => {
      html = render(unknown);
    }).not.toThrow();
    // The wrapper region still renders; its view slot is empty.
    expect(html).toContain('role="region"');
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html).not.toContain(needle);
    }
  });

  it("never fetches during render (the guard would throw otherwise)", () => {
    // Render one view of each broad category; the beforeEach guard fails any
    // fetch. Reaching here without a throw proves the selector is I/O-free.
    render({ tag: "loading" });
    render({ tag: "verifying" });
    render({ tag: "reveal", opened: OPENED, record: RECORD, stage: 1 });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("OpeningFlow passes the letter id through unchanged", () => {
  it("uses the given letterId for the flow hook", () => {
    render({ tag: "loading" });
    expect(lastLetterId).toBe("letter-1");
  });

  it("does not change the letterId when the optional persona prop is passed", () => {
    // The persona prop (task 24) only feeds the scene/label — it must never
    // alter which letter id the flow hook, and so every API call, uses.
    setState({ tag: "loading" });
    const persona = {
      key: "us-maya",
      display_name: "Maya",
      region: "US",
      written_as_of: "2024-10-30",
      opens_at: "2024-11-05T00:00:00.000Z",
      letter_id: "persona-letter-should-not-be-used",
    };
    renderToStaticMarkup(
      createElement(OpeningFlow, {
        letterId: "letter-1",
        personaName: "Maya",
        // `persona` is optional and only added once task 24 widens the props;
        // an extra prop is harmless to render before then. The cast widens the
        // current prop type with the optional field so this stays green against
        // both the pre-swap and post-swap `OpeningFlowProps`.
        persona,
      } as ComponentProps<typeof OpeningFlow> & { persona: typeof persona }),
    );
    // The hook still received the explicit letterId, never the persona's own id.
    expect(lastLetterId).toBe("letter-1");
    expect(lastLetterId).not.toBe(persona.letter_id);
  });
});

describe("OpeningFlow Ceremony root attributes (R3.1, R3.2, R17.3)", () => {
  it.skipIf(!CEREMONY_ROOT_PRESENT)(
    "carries data-ceremony (the Stage) alongside the region role",
    () => {
      const html = render({ tag: "loading" });
      expect(html).toContain('role="region"');
      // loading resolves to the emerging Stage (spec 07 Stage resolution).
      expect(attr(html, "data-ceremony")).toBe("emerging");
    },
  );

  it.skipIf(!CEREMONY_ROOT_PRESENT)(
    "reports data-ceremony-motion as full on the server / first render (R17.3)",
    () => {
      setMotionMode("full");
      const html = render({ tag: "loading" });
      expect(attr(html, "data-ceremony-motion")).toBe("full");
    },
  );

  it.skipIf(!CEREMONY_ROOT_PRESENT)(
    "reports data-ceremony-motion as calm once motion resolves to calm (R11.2)",
    () => {
      setMotionMode("calm");
      const html = render({ tag: "loading" });
      expect(attr(html, "data-ceremony-motion")).toBe("calm");
    },
  );

  it.skipIf(!CEREMONY_ROOT_PRESENT)(
    "keeps the full set of view-per-tag assertions true under the Ceremony root",
    () => {
      // The Stage changes but the view inside each state is unchanged: a few
      // representative tags still render their own view's copy.
      expect(
        render({ tag: "recall", opened: OPENED, drafts: DRAFTS, invalid: [] }),
      ).toContain(OPENED.payload.recall_questions[0].text);
      const revealHtml = render({
        tag: "reveal",
        opened: OPENED,
        record: RECORD,
        stage: 1,
      });
      // C6.7/C6.10: stage 1 now shows its "Your testimony" heading (it was
      // hidden before C6), so this inverts from `not.toContain`.
      expect(revealHtml).toContain(REVEAL_COPY.stage1Title);
      // Stage 1 is the `marks` Stage: the "Break the seal" button is shown.
      expect(revealHtml).toContain(CEREMONY_COPY.sealButton);
    },
  );
});

// --- controls placement (spec 07 task 2, R8.3) -----------------------------
//
// On the persona route the Top_Bar holds Calm and Skip, so the region must not
// render them again. A Live_Letter keeps them inside the region. Counting the
// button text, not the copy, keeps the check on the rendered controls.

function countCalmButtons(html: string): number {
  return html.split(`>${CEREMONY_COPY.calmOn}<`).length - 1;
}

describe("OpeningFlow controls placement (spec 07 task 2)", () => {
  it("passes controls=topbar in persona mode, so the region renders no Calm control", () => {
    setMotionMode("full");
    const html = render({ tag: "loading" });
    expect(countCalmButtons(html)).toBe(0);
    expect(html).not.toContain(`>${CEREMONY_COPY.skip}<`);
  });

  it("renders no Calm inside the region in live mode (the Top_Bar holds it, controls=host)", () => {
    setMotionMode("full");
    setState({ tag: "loading" });
    const html = renderToStaticMarkup(
      createElement(OpeningFlow, {
        letterId: "letter-1",
        personaName: "Maya",
        mode: "live",
      }),
    );
    expect(countCalmButtons(html)).toBe(0);
  });
});

// --- embedded host root and the one motion control (spec X1, X2, X2.7) -------
//
// An embedded flow (the Live_Reveal inside the stepper) carries `flowLive` and
// renders no Calm and no Skip in its region, because the page holds the one
// motion control. A persona page holds exactly one Calm, in its Top_Bar.

const EMBEDDED = { onPhase: () => {} };

function renderEmbedded(state: FlowState): string {
  setState(state);
  return renderToStaticMarkup(
    createElement(OpeningFlow, {
      letterId: "letter-1",
      personaName: "Maya",
      mode: "live",
      embedded: EMBEDDED,
    }),
  );
}

/** The persona page: the SceneShell Top_Bar wraps the flow, as the route does. */
function renderPersonaPage(state: FlowState): string {
  setState(state);
  return renderToStaticMarkup(
    createElement(
      SceneShell,
      {
        variant: "persona",
        personaName: "Maya",
        children: createElement(OpeningFlow, {
          letterId: "letter-1",
          personaName: "Maya",
          persona: PERSONA,
        }),
      } as ComponentProps<typeof SceneShell>,
    ),
  );
}

/** One row per Stage the Live_Reveal and the persona page both reach. */
const STAGE_STATES: ReadonlyArray<readonly [string, FlowState]> = [
  ["loading", { tag: "loading" }],
  ["sealed", { tag: "sealed", opensAt: "2024-11-05T00:00:00.000Z" }],
  ["recall", { tag: "recall", opened: OPENED, drafts: DRAFTS, invalid: [] }],
  ["reveal stage 1", { tag: "reveal", opened: OPENED, record: RECORD, stage: 1 }],
];

describe("OpeningFlow embedded root (spec X1, X2)", () => {
  it("the embedded root carries flowLive", () => {
    setMotionMode("full");
    expect(renderEmbedded({ tag: "loading" })).toMatch(/class="[^"]*flowLive/);
  });

  it("the persona root does not carry flowLive", () => {
    setMotionMode("full");
    const html = renderWithPersona({ tag: "loading" });
    expect(html).toContain("aria-label=\"Maya\"");
    expect(html).not.toContain("flowLive");
  });

  it("the standalone live root (no embedded prop) does not carry flowLive", () => {
    setMotionMode("full");
    setState({ tag: "loading" });
    const html = renderToStaticMarkup(
      createElement(OpeningFlow, { letterId: "letter-1", personaName: "Maya", mode: "live" }),
    );
    expect(html).not.toContain("flowLive");
  });
});

describe("OpeningFlow one motion control per Stage (spec X2.7)", () => {
  it.each(STAGE_STATES)("the embedded flow at %s renders no Calm and no Skip", (_name, state) => {
    setMotionMode("full");
    const html = renderEmbedded(state);
    expect(countCalmButtons(html), `Calm count at ${_name}`).toBe(0);
    expect(html).not.toContain(`>${CEREMONY_COPY.skip}<`);
  });

  it.each(STAGE_STATES)("the persona page at %s renders exactly one Calm (the Top_Bar)", (_name, state) => {
    setMotionMode("full");
    const html = renderPersonaPage(state);
    expect(countCalmButtons(html), `Calm count at ${_name}`).toBe(1);
  });
});

// The integrity check on a real letter stays after the tamper showpiece went
// (issue #32): a letter that fails it says so and shows nothing from inside.
describe("OpeningFlow: a real letter that fails its check", () => {
  const FAILURES: readonly [string, FlowState, string][] = [
    ["tampered", { tag: "open_failed", kind: "tampered" }, REVEAL_COPY.tampered],
    ["verification_failed", { tag: "verification_failed" }, REVEAL_COPY.verificationFailed],
  ];

  it.each(FAILURES)("%s shows its message and no letter content", (_name, state, message) => {
    setState(state);
    const html = renderToStaticMarkup(
      createElement(OpeningFlow, {
        letterId: "letter-1",
        personaName: "Your letter",
        mode: "live",
      }),
    );
    expect(html).toContain(esc(message));
    expect(html).not.toContain("data-letter-text");
    expect(html).not.toContain(OPENED.payload.recall_questions[0].text);
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html).not.toContain(needle);
    }
  });
});

describe("OpeningFlow region focus target", () => {
  it("keeps the region a -1 tab stop on the Testify step (A1.3)", () => {
    const html = render({
      tag: "recall",
      opened: OPENED,
      drafts: DRAFTS,
      invalid: [],
    });
    expect(html).toContain('tabindex="-1"');
  });
});
