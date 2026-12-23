/**
 * Markup goldens for a real letter at every stage of the opening flow (issue
 * #32). They were recorded before the persona mode was removed, so they prove
 * that a real letter still renders byte for byte as it did. The live demo
 * letter and the flow embedded in the `/demo/live` stepper are pinned at the
 * stages where they differ.
 *
 * Run with RECORD_GOLDEN=1 to write the files again. Without it the test only
 * reads them. The hook is mocked (one state per case), the timezone is UTC, the
 * clock is frozen and every figure is made up for this test. React's useId
 * values depend on the shape of the component tree, not on the page, so they
 * are numbered in order before the comparison.
 */

// Set before any import, so Intl and Date read UTC for the whole file.
vi.hoisted(() => {
  process.env.TZ = "UTC";
});

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { FiguresResponseV1 } from "@/lib/figures";
import type { RecallRecordV2 } from "@/lib/recall";

import type { FiguresState } from "./figures-api";
import type { FlowState, Opened } from "./opening-machine";

const stub = vi.hoisted(() => ({ state: undefined as unknown, demo: false }));

vi.mock("./useOpeningFlow", () => ({
  useOpeningFlow: () => ({
    state: stub.state,
    retry: () => {},
    editDraft: () => {},
    toggleNoAnswer: () => {},
    submit: () => {},
    retryPost: () => {},
    advance: () => {},
    showAll: () => {},
    live: {
      demo: stub.demo,
      unlock: { ready: true, passkey: () => {}, backup: () => {} },
    },
  }),
}));

let readyState: FiguresState | null = null;

vi.mock("./figures-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./figures-api")>()),
  useFigures: (): FiguresState => {
    readyState ??= {
      status: "ready",
      figures: {
        format: "revenant-figures-v1",
        generated_at: "2026-11-24T00:00:00Z",
        source_mode: "file",
        series: [
          { metric: METRIC, period_type: "month", last_success_at: null, figure: NOW_FIGURE },
        ],
      } as unknown as FiguresResponseV1,
    };
    return readyState;
  },
}));

import { OpeningFlow } from "./OpeningFlow";

const NOW_MS = Date.parse("2026-11-24T14:00:00.000Z");
const LETTER_ID = "AAECAwQFBgcICQoLDA0ODw";
const HASH = "ab".repeat(32);

/** A made-up official series. The values are plainly not real prices. */
const METRIC = {
  id: "test.widget",
  display_name: "Test widget",
  unit: "USD per widget",
  region: "U.S.",
  source: "Test Source",
  series_id: "TEST-1",
};
const THEN_FIGURE = {
  kind: "official",
  metric_id: METRIC.id,
  value: "1.111",
  unit: METRIC.unit,
  region: METRIC.region,
  period: "2025-01",
  source: METRIC.source,
  series_id: METRIC.series_id,
  retrieved_at: "2026-10-30T14:02:11Z",
  source_url: "https://source.example/test-1",
};
const NOW_FIGURE = {
  ...THEN_FIGURE,
  value: "2.222",
  period: "2026-10",
  retrieved_at: "2026-11-23T06:00:00Z",
};

/** The reader's own number, which is never an official figure. */
const OWN_METRIC = {
  id: "self-reported.rent",
  display_name: "My rent",
  unit: "GBP per month",
  region: "Leeds",
  source: "self-reported",
  series_id: "self-reported",
};
const OWN_FIGURE = {
  kind: "self-reported",
  metric_id: OWN_METRIC.id,
  value: "700",
  unit: OWN_METRIC.unit,
  region: OWN_METRIC.region,
  period: "2026-10",
  source: "self-reported",
  series_id: "self-reported",
  retrieved_at: "2026-10-30T14:02:11Z",
};

function openedLetter(withFigures: boolean): Opened {
  const number = {
    id: "q-number",
    answer_type: "number",
    metric_id: METRIC.id,
    text: "What did this cost back then?",
  };
  return {
    letterId: LETTER_ID,
    header: {
      sealedAt: "2026-10-30T14:02:11.000Z",
      opensAt: "2026-11-24T00:00:00.000Z",
    },
    payload: {
      format_version: 2,
      letter_text: "The bins go out on Tuesdays.\n\nThe garden fence needs replacing.",
      metrics: withFigures ? [METRIC, OWN_METRIC] : [],
      figures: withFigures ? [THEN_FIGURE, OWN_FIGURE] : [],
      recall_questions: [
        {
          id: "q-text",
          answer_type: "text",
          text: "What worries me most right now?",
          sealed_answer: "The cost of the car repairs.",
        },
        ...(withFigures ? [number] : []),
      ],
    } as unknown as Opened["payload"],
    openingKey: {} as CryptoKey,
    envelopeHash: HASH,
  };
}

const OPENED = openedLetter(true);
const OPENED_WORDS = openedLetter(false);
const DRAFTS = {
  "q-text": { text: "The car.", noAnswer: false },
  "q-number": { text: "3.5", noAnswer: false },
};
const RECORD = {
  version: 2,
  answers: [
    { question_id: "q-text", kind: "text", value: "The car." },
    { question_id: "q-number", kind: "number", value: "3.5" },
  ],
} as unknown as RecallRecordV2;
const SEALED = { ciphertext: "x", nonce: "y" };
const KEY = {
  envelope: {},
  envelopeHash: HASH,
  unlock: { passkey: { rpId: "letters.example" }, backup: true },
};
const reveal = (opened: Opened, stage: 1 | 2 | 3): FlowState => ({
  tag: "reveal",
  opened,
  record: RECORD,
  stage,
});

/** The stages where the demo letter and the embedded flow are pinned too. */
const MAIN: Record<string, FlowState> = {
  loading: { tag: "loading" },
  recall: { tag: "recall", opened: OPENED, drafts: DRAFTS, invalid: [] },
  "reveal-1": reveal(OPENED, 1),
  "reveal-2": reveal(OPENED, 2),
  "reveal-3": reveal(OPENED, 3),
};

const REAL: Record<string, FlowState> = {
  ...MAIN,
  sealed: { tag: "sealed", opensAt: "2027-11-24T00:00:00.000Z" },
  openable: { tag: "openable", envelope: {}, envelopeHash: HASH },
  awaiting_key: { tag: "awaiting_key", ...KEY, notice: null },
  unlocking: { tag: "unlocking", ...KEY },
  submitting: {
    tag: "submitting",
    opened: OPENED,
    drafts: DRAFTS,
    record: RECORD,
    sealed: SEALED,
  },
  submit_failed: {
    tag: "submit_failed",
    opened: OPENED,
    drafts: DRAFTS,
    record: RECORD,
    sealed: SEALED,
  },
  "words-reveal-1": reveal(OPENED_WORDS, 1),
  "words-reveal-2": reveal(OPENED_WORDS, 2),
  not_placed: { tag: "not_placed" },
  unreachable: { tag: "unreachable" },
  verification_failed: { tag: "verification_failed" },
  open_failed: { tag: "open_failed", kind: "tampered" },
};

const GOLDEN_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "__golden__",
  "opening-flow",
);

/** Number React's useId values in order of first appearance. */
function stableIds(html: string): string {
  const seen = new Map<string, string>();
  return html.replace(/_R_\w*?_(?=[-") ])|_R_\w+/g, (id) => {
    if (!seen.has(id)) seen.set(id, `id${seen.size + 1}`);
    return seen.get(id) as string;
  });
}

function renderFlow(state: FlowState, demo: boolean, embedded: boolean): string {
  stub.state = state;
  stub.demo = demo;
  return renderToStaticMarkup(
    createElement(OpeningFlow, {
      letterId: LETTER_ID,
      ...(embedded ? { embedded: { onPhase: () => {} } } : {}),
    }),
  );
}

const CASES = [
  ...Object.entries(REAL).map(([name, state]) => ({
    file: `real--${name}.html`,
    render: () => renderFlow(state, false, false),
  })),
  ...Object.entries(MAIN).map(([name, state]) => ({
    file: `live--${name}.html`,
    render: () => renderFlow(state, true, false),
  })),
  ...Object.entries(MAIN).map(([name, state]) => ({
    file: `embedded--${name}.html`,
    render: () => renderFlow(state, true, true),
  })),
];

describe("OpeningFlow markup goldens for real and live letters (issue #32)", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW_MS);
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it.each(CASES)("matches the golden $file", ({ file, render }) => {
    const html = stableIds(render());
    const path = join(GOLDEN_DIR, file);
    if (process.env.RECORD_GOLDEN === "1") {
      mkdirSync(GOLDEN_DIR, { recursive: true });
      writeFileSync(path, html, "utf8");
      return;
    }
    expect(existsSync(path), `missing golden ${file}`).toBe(true);
    expect(html).toBe(readFileSync(path, "utf8"));
  });
});
