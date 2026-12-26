import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REVEAL_COPY } from "./copy";
import { OPEN_COPY } from "@/components/open/copy";
import { CEREMONY_COPY } from "@/components/ceremony/copy";
import { LIVE_COPY } from "@/components/live/copy";
import { UI_COPY } from "@/components/ui/copy";
import type {
  FlowState,
  Opened,
  OpenFailedKind,
} from "./opening-machine";
import type { RecallRecordV2, Draft } from "@/lib/recall";
import type { OpenedPayload } from "@/components/reveal/opened-payload";

/**
 * Markup tests for the Opening_Flow view selector.
 * Rendered with `renderToStaticMarkup` and `createElement` — no DOM library and
 * no JSX.
 *
 * `OpeningFlow` calls `useOpeningFlow` once and renders exactly one view for the
 * current `state.tag`. Effects do not run during static render, so the real
 * hook would be pinned at `loading`. To render every view, the hook is MOCKED
 * here: `setState(state)` fixes which `FlowState` the selector sees, so each
 * tag's view can be rendered and scanned without a browser or any I/O.
 *
 * Every screen of the letter page has the spec 22 look (`data-look="22"`), the
 * Reveal included (#137): no Ceremony root and no Scene. This file still mocks
 * `@/components/ceremony/motion` and `@/components/ceremony/skip` with
 * pass-throughs, so a test can set the motion mode and prove that no screen
 * draws a motion control or a Ceremony attribute with either mode.
 *
 * A fetch guard fails any call to `global.fetch`: the selector must never fetch
 * (the real hook's effects, which do fetch, are stubbed out), so a render that
 * reaches the network is a defect.
 *
 * These tests enforce the non-negotiable gates:
 * - a failed/verification-failed open renders no letter text, question or
 *   figure;
 * - `submit_failed` shows the retry control and no reveal;
 * - nothing from inside the letter shows before the reveal, which is entered
 *   only after the record is stored;
 * - an unknown state renders safely (nothing, no throw).
 */

// --- the mock hook -----------------------------------------------------------
//
// `useOpeningFlow` is replaced by a stub that returns a fixed state and no-op
// handlers. `setState` picks the state the next render will see. The import of
// `OpeningFlow` below binds to this mock.
//
// The stub also records the `letterId` it was called with, so a test can prove
// which letter id reaches the hook.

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
    return {
      state: currentState,
      live: { unlock: {} },
      ...handlers,
    };
  },
}));

// --- the mocked ceremony providers ------------------------------------------
//
// Once the root is the Ceremony root, `OpeningFlow` mounts the motion
// and skip providers. The real `MotionProvider` always resolves `full` on the
// server/first render, so a static render can never reach `calm`
// through it; mocking `useMotion` lets the test render both modes. The
// providers are kept as pass-throughs so the tree mounts exactly as on a real
// page.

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
import { OpeningFlow, loadCeremonyFlow, loadKeyStep } from "./OpeningFlow";

// Remember and the reveal (CeremonyFlow) and the Unlock screen are
// loaded on demand. Loading them first lets a static render show them.
await Promise.all([loadCeremonyFlow(), loadKeyStep()]);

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

/** Remember, drawn in the new look (spec 22). */
const RECALL: FlowState = { tag: "recall", opened: OPENED, drafts: DRAFTS, invalid: [] };

/** Reveal stage 1, the first state still drawn in the old look. */
const REVEAL_1: FlowState = { tag: "reveal", opened: OPENED, record: RECORD, stage: 1 };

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
    createElement(OpeningFlow, { letterId: "letter-1" }),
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

// --- tests -------------------------------------------------------------------

describe("OpeningFlow view selection", () => {
  it("gives the Reveal one heading, the letter's name, as a -1 tab stop so it can take focus", () => {
    const html = render(REVEAL_1);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<h1[^>]*tabindex="-1"[^>]*>${OPEN_COPY.yourLetter}<`));
  });

  it.each([
    ["recall", RECALL],
    [
      "submitting",
      { tag: "submitting", opened: OPENED, drafts: DRAFTS, record: RECORD, sealed: { ciphertext: "c", nonce: "n" } },
    ],
    [
      "submit_failed",
      { tag: "submit_failed", opened: OPENED, drafts: DRAFTS, record: RECORD, sealed: { ciphertext: "c", nonce: "n" } },
    ],
  ] as const)("draws Remember for %s in the new look, outside the Scene and the Ceremony region", (_name, state) => {
    const html = render(state as FlowState);
    expect(html).toContain('data-look="22"');
    expect(html).toContain('data-screen="remember"');
    expect(html).not.toContain("data-ceremony");
    expect(html).not.toContain("data-topbar");
    expect(html).not.toContain('role="region"');
  });

  it.each([1, 2, 3] as const)("draws the Reveal at stage %i in the new look, outside the Scene", (stage) => {
    const html = render({ ...REVEAL_1, stage } as FlowState);
    expect(html).toContain('data-look="22"');
    expect(html.match(/data-screen="[^"]*"/g)).toEqual(['data-screen="reveal"']);
    expect(html).not.toContain("data-ceremony");
    expect(html).not.toContain("data-topbar");
    expect(html).not.toContain('role="region"');
    expect(html).not.toContain(CEREMONY_COPY.sealButton);
  });

  it("hands over from Remember to the Reveal with one screen's hooks at a time", () => {
    // The layout walk picks its driver from these hooks, so a page must never
    // carry both sets, or neither.
    const before = render(RECALL);
    expect(before.match(/data-screen="[^"]*"/g)).toEqual(['data-screen="remember"']);
    expect(before.match(/name="remember"/g)).toHaveLength(1);
    expect(before.match(/data-primary/g)).toHaveLength(1);
    expect(before).not.toContain("data-ceremony");

    const after = render(REVEAL_1);
    expect(after.match(/data-screen="[^"]*"/g)).toEqual(['data-screen="reveal"']);
    expect(after).not.toContain('name="remember"');
    expect(after).toContain(`>${OPEN_COPY.saveCopy}<`);
  });

  it("shows a new-look status line while loading or fetching the secret (spec 22)", () => {
    const loading = render({ tag: "loading" });
    expect(loading).toContain('data-look="22"');
    expect(loading).toContain(OPEN_COPY.oneMoment);
    expect(loading).toContain(OPEN_COPY.lookingUp);
    const openable = render({ tag: "openable", envelope: {}, envelopeHash: "h" });
    expect(openable).toContain('data-look="22"');
    expect(openable).toContain(OPEN_COPY.gettingReady);
  });

  it("shows the new Still sealed screen for the sealed state (date, no contents)", () => {
    const html = render({
      tag: "sealed",
      opensAt: "2024-11-05T00:00:00.000Z",
    });
    expect(html).toContain('data-look="22"');
    expect(html).toContain('data-screen="waiting"');
    expect(html).toContain(OPEN_COPY.stillSealed);
    // No Ceremony root, only the hidden marker the tools/qa walk waits for.
    expect(html).not.toContain("data-ceremony-motion");
    expect(html.match(/data-ceremony="[^"]*"/g)).toEqual(['data-ceremony="sealed"']);
    expect(html).not.toContain("data-topbar");
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html, `sealed must not leak "${needle}"`).not.toContain(needle);
    }
  });

  it("has no pick-up step: the opening leads straight to the recall question (spec 10 C1)", () => {
    // The first question renders from `recall` with no reader action between
    // the opening and the question. No pick-up control sits in front of it.
    // Remember's lead line sits above the question.
    const html = render({
      tag: "recall",
      opened: OPENED,
      drafts: DRAFTS,
      invalid: [],
    });
    expect(html).toContain(OPENED.payload.recall_questions[0].text);
    expect(html).not.toContain("Pick up the letter");
    // The lead is split into one line per sentence, so read it without tags.
    expect(html.replace(/<[^>]*>/g, "")).toContain(OPEN_COPY.stillUnbroken);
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
      // The new look (spec 22): no Ceremony root and no Scene around it.
      expect(html).toContain('data-look="22"');
      expect(html).not.toContain("data-ceremony");
      expect(html).not.toContain("data-topbar");
    },
  );

  it("shows Remember for recall, with the first question but no sealed figure (R16.4)", () => {
    const html = render({
      tag: "recall",
      opened: OPENED,
      drafts: DRAFTS,
      invalid: [],
    });
    // Remember shows the first question only, and no count for one question.
    expect(html).toContain(OPENED.payload.recall_questions[0].text);
    expect(html).not.toContain(" of 1<");
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html, `recall must not leak "${needle}"`).not.toContain(needle);
    }
  });

  it("shows Remember with the main control disabled while submitting", () => {
    const html = render({
      tag: "submitting",
      opened: OPENED,
      drafts: DRAFTS,
      record: RECORD,
      sealed: { ciphertext: "c", nonce: "n" },
    });
    expect(html).toContain(OPEN_COPY.recording);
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
    // The submit-failed notice and "Try again", which stores the same record.
    expect(html).toContain(esc(OPEN_COPY.recordFailed));
    expect(html).toContain(`>${OPEN_COPY.tryAgain}<`);
    expect(html).not.toContain(`>${OPEN_COPY.breakTheSeal}<`);
    // No reveal has happened: stage 1's heading and the letter are both absent.
    expect(html).not.toContain(REVEAL_COPY.stage1Title);
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html, `submit_failed must not leak "${needle}"`).not.toContain(
        needle,
      );
    }
  });

  it("shows the broken wax, the letter and the sealed figure once the record is stored (R8.1, R11)", () => {
    // `reveal` is entered only after POST_OK, so everything sealed shows.
    const html = render(REVEAL_1);
    expect(html).toContain('data-wax="broken"');
    expect(html).toContain(OPENED.payload.letter_text);
    expect(html).toContain("3.412");
    expect(html).toContain(esc(OPEN_COPY.letterUnchanged.replace("{date}", "1 October 2024")));
    // The page asks nothing more: no Break the seal button, no stage pacing.
    expect(html).not.toContain(CEREMONY_COPY.sealButton);
    expect(html).not.toContain(CEREMONY_COPY.skipToReceipts);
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
    expect(render({ tag: "not_placed" })).toContain(esc(LIVE_COPY.letterNotFound));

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
    expect(html).not.toContain("data-screen");
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html).not.toContain(needle);
    }
  });

  it("never fetches during render (the guard would throw otherwise)", () => {
    // Render one view of each broad category; the beforeEach guard fails any
    // fetch. Reaching here without a throw proves the selector is I/O-free.
    render({ tag: "loading" });
    render({ tag: "openable", envelope: {}, envelopeHash: "h" });
    render({ tag: "reveal", opened: OPENED, record: RECORD, stage: 1 });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("OpeningFlow passes the letter id through unchanged", () => {
  it("uses the given letterId for the flow hook", () => {
    render({ tag: "loading" });
    expect(lastLetterId).toBe("letter-1");
  });

});

describe("OpeningFlow on the Reveal (spec 22)", () => {
  it.each(["full", "calm"] as const)(
    "draws no Ceremony root and no motion attribute with motion %s: the wax owns the only motion",
    (mode) => {
      setMotionMode(mode);
      const html = render(REVEAL_1);
      expect(html).not.toContain("data-ceremony-motion");
      expect(html).not.toContain('role="region"');
    },
  );
});

// --- the motion control -------
//
// Counting the button text, not the copy, keeps the check on the rendered
// controls.

function countCalmButtons(html: string): number {
  return html.split(`>${CEREMONY_COPY.calmOn}<`).length - 1;
}

/** The letter page: the flow alone is the page's content. */
function renderLetterPage(state: FlowState): string {
  return render(state);
}

describe("OpeningFlow motion controls (spec 22)", () => {
  it("shows no motion control on the Reveal: reduced motion turns the break into a cut", () => {
    setMotionMode("full");
    const html = renderLetterPage(REVEAL_1);
    expect(countCalmButtons(html)).toBe(0);
    expect(html).not.toContain(`>${CEREMONY_COPY.skip}<`);
  });

  it("shows no motion control on Remember, where nothing moves (spec 22)", () => {
    setMotionMode("full");
    expect(countCalmButtons(renderLetterPage(RECALL))).toBe(0);
  });

  it("shows no motion control on Still sealed, where nothing moves (spec 22)", () => {
    setMotionMode("full");
    const html = renderLetterPage({ tag: "sealed", opensAt: "2024-11-05T00:00:00.000Z" });
    expect(countCalmButtons(html)).toBe(0);
  });
});

// The integrity check on a real letter stays after the tamper showpiece went: a letter that fails it says so and shows nothing from inside.
describe("OpeningFlow: a real letter that fails its check", () => {
  const FAILURES: readonly [string, FlowState, string][] = [
    ["tampered", { tag: "open_failed", kind: "tampered" }, REVEAL_COPY.tampered],
    ["verification_failed", { tag: "verification_failed" }, REVEAL_COPY.verificationFailed],
  ];

  it.each(FAILURES)("%s shows its message and no letter content", (_name, state, message) => {
    setState(state);
    const html = renderToStaticMarkup(
      createElement(OpeningFlow, { letterId: "letter-1" }),
    );
    expect(html).toContain(esc(message));
    expect(html).not.toContain("data-letter-text");
    expect(html).not.toContain(OPENED.payload.recall_questions[0].text);
    for (const needle of SEALED_PAYLOAD_STRINGS) {
      expect(html).not.toContain(needle);
    }
  });
});

describe("OpeningFlow focus target on Remember", () => {
  it("makes Remember's heading a -1 tab stop, so it can take focus (A1.3)", () => {
    const html = render({
      tag: "recall",
      opened: OPENED,
      drafts: DRAFTS,
      invalid: [],
    });
    expect(html).toMatch(/<h1[^>]*tabindex="-1"/);
  });
});
