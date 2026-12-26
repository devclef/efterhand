import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The opening flow from Remember to the Reveal (spec 22, #137), with the real
 * flow hook, reducer and `CeremonyFlow`. Only the network (`fetch`) and the
 * encryption of the record are stubbed.
 *
 * - A fresh opening goes from Remember to `open/Reveal`, and the seal breaks
 *   once: the wax parts as the Reveal first mounts, and drawing again does not
 *   start the parting over.
 * - A finished opening drawn again (the Reveal mounting afresh, with the flow
 *   past its first stage) shows the wax already broken, with no motion.
 * - Letters in formats 1 and 2 still open on the new Reveal.
 *
 * The repo has no DOM test environment, so React's hooks run on the stand-ins
 * in `fake-hooks.test-data` (as in `remember-retry.flow.test.tsx`).
 */

vi.mock("react-dom", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReact(
    await original<typeof ReactModule>(),
  ),
);

vi.mock("@/components/wax/Wax", async (original) => ({
  ...(await original<object>()),
  Wax: (props: { state: string }) => <span data-wax={props.state} />,
}));

const fixture = vi.hoisted(() => {
  const letterId = "AAAAAAAAAAAAAAAAAAAAAA"; // 16 zero bytes: made up, in the real shape
  const question = "What worries me most right now?";
  const sealedAnswer = "SEALED_ANSWER the answer written on the sealing day.";
  const letterText = "LETTER_BODY the letter text, shown in the Reveal.";
  const opened = {
    letterId,
    header: { sealedAt: "2025-12-20T10:00:00.000Z", opensAt: "2026-12-20T00:00:00.000Z" },
    openingKey: {} as CryptoKey,
    envelopeHash: "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334",
    payload: {
      format_version: 3,
      name: "The winter letter",
      letter_text: letterText,
      metrics: [],
      figures: [],
      recall_questions: [
        { id: "a1", answer_type: "text", text: question, sealed_answer: sealedAnswer },
      ],
    },
  };
  return { letterId, question, sealedAnswer, letterText, opened };
});

// The flow starts at Remember, as it does right after the key opened the letter.
vi.mock("./opening-machine", async (original) => ({
  ...(await original<object>()),
  INITIAL_STATE: { tag: "recall", opened: fixture.opened, drafts: {}, invalid: [] },
}));

const encryptOpeningRecord = vi.fn(async () => ({ ciphertext: "Y2lwaGVydGV4dA", nonce: "bm9uY2U" }));
vi.mock("@/lib/crypto", () => ({ encryptOpeningRecord }));

import { OPEN_COPY } from "@/components/open/copy";
import { Remember, type RememberProps } from "@/components/open/Remember";
import { Reveal, type RevealProps } from "@/components/open/Reveal";
import { Button } from "@/components/shell/Button";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { runScreen, type Element } from "@/components/write/fake-hooks.test-data";
import type { RecallRecordV2 } from "@/lib/recall";

import { CeremonyFlow } from "./CeremonyFlow";
import { reduce, type FlowState, type Opened } from "./opening-machine";
import { useOpeningFlow, type OpeningFlow } from "./useOpeningFlow";

const statuses: number[] = [];

beforeEach(() => {
  encryptOpeningRecord.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: statuses.shift() ?? 500 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * Runs what `CeremonyFlow` draws for `flow()`: Remember as the reader sees it,
 * or the screen around the Reveal, whose `Reveal` element is kept to be read.
 */
function run(flow: () => OpeningFlow, { drawReveal = true } = {}) {
  let reveal: Element | null = null;
  let current: OpeningFlow | null = null;
  const running = runScreen(() => {
    current = flow();
    reveal = null;
    const element = CeremonyFlow({ flow: current, letterId: fixture.letterId }) as Element | null;
    if (element === null) return null;
    if (element.type === Remember) {
      return (Remember as (props: RememberProps) => ReactModule.ReactNode)(
        element.props as unknown as RememberProps,
      );
    }
    // The screen around the Reveal: a component with hooks, run as a function.
    // The stand-in hooks keep slots by position, so it is not run in the same
    // screen as Remember, whose slots it would read.
    if (!drawReveal) return null;
    const screen = (element.type as (props: object) => Element)(element.props);
    if (screen.type === Reveal) reveal = screen;
    return null;
  }, [Page, Button, TextButton]);
  return {
    ...running,
    state: () => (current as unknown as OpeningFlow).state,
    reveal: () => reveal as Element | null,
    revealProps: () => (reveal as unknown as Element).props as unknown as RevealProps,
    markup: () => renderToStaticMarkup(reveal as unknown as Element),
  };
}

/** A flow already in `reveal`, as when a finished opening's Reveal mounts. */
function revealFlow(stage: 1 | 2 | 3, opened: Opened, record: RecallRecordV2) {
  const showAll = vi.fn();
  const state: FlowState = { tag: "reveal", opened, record, stage };
  const flow = {
    state,
    look: { wax: null, envelopeHash: opened.envelopeHash },
    showAll,
  } as unknown as OpeningFlow;
  return { flow, showAll };
}

describe("from Remember to the new Reveal", () => {
  it("breaks the seal once on a fresh opening", async () => {
    statuses.push(201);
    const page = run(() => useOpeningFlow(fixture.letterId), { drawReveal: false });
    expect(page.state().tag).toBe("recall");
    expect(page.reveal()).toBeNull();

    page.fill("remember", "A quieter year.");
    page.press(OPEN_COPY.breakTheSeal);
    await vi.waitFor(() => expect(page.state().tag).toBe("reveal"));
    const stored = page.state();
    expect(stored).toMatchObject({ tag: "reveal", stage: 1 });
    page.unmount();

    // The Reveal screen mounts as a new component, from the state the real
    // flow reached, with the real reducer behind `showAll`.
    let state = stored;
    let shown: ReturnType<typeof run> | null = null;
    const showAll = vi.fn(() => {
      state = reduce(state, { type: "SHOW_ALL" });
      shown?.render();
    });
    const flow = () => ({ state, look: { wax: null, envelopeHash: null }, showAll }) as unknown as OpeningFlow;
    shown = run(flow);

    // The Reveal is on the page, and its wax parts: the break was not seen yet.
    expect(shown.reveal()?.type).toBe(Reveal);
    expect(shown.revealProps().breakSeen).toBe(false);
    expect(shown.revealProps().focusOnMount).toBe(true);
    // The mount moved the flow past its first stage, once, so a later mount knows.
    expect(showAll).toHaveBeenCalledTimes(1);
    expect(state).toMatchObject({ tag: "reveal", stage: 3 });

    // Drawing again in the same mount keeps the parting going: it never restarts.
    shown.render();
    expect(shown.revealProps().breakSeen).toBe(false);
    expect(showAll).toHaveBeenCalledTimes(1);

    const html = shown.markup();
    expect(html).toContain('data-screen="reveal"');
    expect(html.match(/data-wax="broken"/g)).toHaveLength(1);
    expect(html).not.toContain("data-break-seen");
    expect(html).toContain("A quieter year.");
    expect(html).toContain(fixture.sealedAnswer);
    expect(html).toContain(fixture.letterText);
    expect(encryptOpeningRecord).toHaveBeenCalledTimes(1);
    shown.unmount();
  });

  it("moves the flow on exactly once when the Reveal first mounts", () => {
    const { flow, showAll } = revealFlow(1, fixture.opened as unknown as Opened, {
      version: 2,
      answers: [{ question_id: "a1", kind: "no_answer" }],
    });
    const page = run(() => flow);
    page.render();
    page.render();
    expect(showAll).toHaveBeenCalledTimes(1);
    expect(page.revealProps().breakSeen).toBe(false);
    page.unmount();
  });
});

describe("a finished opening drawn again", () => {
  it("shows the broken wax with no break motion and asks for no break", () => {
    const { flow, showAll } = revealFlow(3, fixture.opened as unknown as Opened, {
      version: 2,
      answers: [{ question_id: "a1", kind: "text", value: "A quieter year." }],
    });
    const page = run(() => flow);
    expect(page.revealProps().breakSeen).toBe(true);
    expect(page.revealProps().focusOnMount).toBe(false);
    expect(showAll).not.toHaveBeenCalled();

    const html = page.markup();
    expect(html).toContain('data-wax="broken"');
    expect(html).toContain("data-break-seen");
    expect(html).not.toContain(`>${OPEN_COPY.breakTheSeal}<`);
    page.unmount();
  });
});

describe("old formats on the new Reveal", () => {
  const base = {
    letterId: fixture.letterId,
    header: { sealedAt: "2019-06-01T12:00:00.000Z", opensAt: "2020-06-01T00:00:00.000Z" },
    openingKey: {} as CryptoKey,
    envelopeHash: fixture.opened.envelopeHash,
  };

  it("opens a format 1 letter: no name, and a question with no sealed answer stands alone", () => {
    const opened = {
      ...base,
      payload: {
        format_version: 1,
        letter_text: "FORMAT_1 letter text.",
        written_as_of: "2019-06-01",
        metrics: [],
        figures: [],
        recall_questions: [{ id: "a1", answer_type: "text", text: "What worries me most?" }],
      },
    } as unknown as Opened;
    const { flow } = revealFlow(3, opened, {
      version: 2,
      answers: [{ question_id: "a1", kind: "text", value: "Work." }],
    });
    const page = run(() => flow);
    expect(page.revealProps().wax).toBeNull();
    const html = page.markup();
    expect(html).toMatch(new RegExp(`<h1[^>]*>${OPEN_COPY.yourLetter}</h1>`));
    expect(html).toContain("FORMAT_1 letter text.");
    expect(html).toContain(`>${OPEN_COPY.youRemembered}<`);
    expect(html).not.toContain(`>${OPEN_COPY.youWrote}<`);
    expect(html).toContain('data-wax="broken"');
    page.unmount();
  });

  it("opens a format 2 letter: each question with what was remembered and what was written", () => {
    const opened = {
      ...base,
      payload: {
        format_version: 2,
        letter_text: "FORMAT_2 letter text.",
        metrics: [],
        figures: [],
        recall_questions: [
          { id: "a1", answer_type: "text", text: "What do I hope for?", sealed_answer: "A quiet year." },
          { id: "a2", answer_type: "text", text: "Who do I call most?", sealed_answer: "My sister." },
        ],
      },
    } as unknown as Opened;
    const { flow } = revealFlow(3, opened, {
      version: 2,
      answers: [
        { question_id: "a1", kind: "text", value: "Rest." },
        { question_id: "a2", kind: "no_answer" },
      ],
    });
    const page = run(() => flow);
    const html = page.markup();
    expect(html).toMatch(new RegExp(`<h1[^>]*>${OPEN_COPY.yourLetter}</h1>`));
    expect(html).toContain("FORMAT_2 letter text.");
    expect(html).toContain("A quiet year.");
    expect(html).toContain("My sister.");
    expect(html).toContain("Rest.");
    expect(html.match(/data-wax="broken"/g)).toHaveLength(1);
    page.unmount();
  });
});
