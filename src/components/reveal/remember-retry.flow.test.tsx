import type * as ReactModule from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A letter walked through Remember (spec 22) with the real flow hook, reducer,
 * record building and `postOpening`, and `CeremonyFlow` choosing the view. Only
 * the network (`fetch`) and the encryption of the record are stubbed.
 *
 * The first post fails. "Try again" posts again, and the test proves that:
 * - the two request bodies are the same bytes, and the record is encrypted once;
 * - the screen stays on the same question, with the answers as typed;
 * - nothing sealed is on the page until the post has succeeded.
 *
 * The repo has no DOM test environment, so React's hooks run on the stand-ins
 * in `fake-hooks.test-data` (as in `open/Remember.test.tsx`).
 */

vi.mock("react-dom", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReact(
    await original<typeof ReactModule>(),
  ),
);

vi.mock("@/components/wax/Wax", () => ({
  Wax: (props: { state: string }) => <span data-wax={props.state} />,
}));

const fixture = vi.hoisted(() => {
  const letterId = "AAAAAAAAAAAAAAAAAAAAAA"; // 16 zero bytes: made up, in the real shape
  const authorQuestion = "What worries me most right now?";
  const numberQuestion = "What do you think a gallon of gas cost then?";
  const sealedAnswer = "SEALED_ANSWER_SECRET the sealed answer must stay hidden.";
  const letterText = "LETTER_BODY_SECRET the letter text must stay hidden.";
  const opened = {
    letterId,
    header: { sealedAt: "2025-12-20T10:00:00.000Z", opensAt: "2026-12-20T00:00:00.000Z" },
    openingKey: {} as CryptoKey,
    envelopeHash: "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334",
    payload: {
      format_version: 3,
      letter_text: letterText,
      metrics: [
        {
          id: "fuel",
          display_name: "Regular gasoline",
          unit: "USD per gallon",
          region: "U.S. city average",
          source: "U.S. EIA",
          series_id: "TEST_SERIES",
        },
      ],
      figures: [
        {
          kind: "official",
          metric_id: "fuel",
          value: "9.876",
          unit: "USD per gallon",
          region: "U.S. city average",
          period: "2025-07",
          source: "U.S. EIA",
          series_id: "TEST_SERIES",
          retrieved_at: "2025-12-20T09:00:00Z",
          source_url: "https://example.test/series",
        },
      ],
      recall_questions: [
        { id: "a1", answer_type: "text", text: authorQuestion, sealed_answer: sealedAnswer },
        { id: "q1", answer_type: "number", text: numberQuestion, metric_id: "fuel" },
      ],
    },
  };
  return { letterId, authorQuestion, numberQuestion, sealedAnswer, letterText, opened };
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
import { Button } from "@/components/shell/Button";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { runScreen, type Element } from "@/components/write/fake-hooks.test-data";

import { CeremonyFlow } from "./CeremonyFlow";
import { useOpeningFlow, type OpeningFlow } from "./useOpeningFlow";

/** The request bodies `fetch` was given, as sent. */
const bodies: string[] = [];
const statuses: number[] = [];

beforeEach(() => {
  bodies.length = 0;
  encryptOpeningRecord.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body));
      return new Response(null, { status: statuses.shift() ?? 500 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Runs the letter page from Remember on, as `OpeningFlow` draws it after the key. */
function walk() {
  let flow: OpeningFlow | null = null;
  let element: Element | null = null;
  const running = runScreen(() => {
    flow = useOpeningFlow(fixture.letterId);
    element = CeremonyFlow({ flow, letterId: fixture.letterId }) as Element;
    if (element.type !== Remember) return null;
    return (Remember as (props: RememberProps) => ReactModule.ReactNode)(
      element.props as unknown as RememberProps,
    );
  }, [Page, Button, TextButton]);
  const state = () => (flow as unknown as OpeningFlow).state;
  const heading = () =>
    (running.find("heading", ({ type }) => type === "h1").children as Element).props.children;
  const field = () => running.find("field", ({ props }) => props.name === "remember");
  /** True when any drawn element has a string prop or child that holds `text`. */
  const shows = (text: string) =>
    running.has(({ props }) =>
      Object.values(props)
        .flat()
        .some((value) => typeof value === "string" && value.includes(text)),
    );
  return { ...running, state, heading, field, shows, element: () => element as Element | null };
}

describe("Remember in the opening flow: a failed post, then Try again", () => {
  it("posts the same bytes twice and keeps the question and the answers", async () => {
    statuses.push(500, 201);
    const page = walk();

    expect(page.state().tag).toBe("recall");
    expect(page.heading()).toBe(fixture.authorQuestion);
    page.fill("remember", "A quieter year.");
    page.press(OPEN_COPY.next);
    expect(page.heading()).toBe(fixture.numberQuestion);
    page.fill("remember", "3.50");
    page.press(OPEN_COPY.breakTheSeal);

    await vi.waitFor(() => expect(page.state().tag).toBe("submit_failed"));
    expect(bodies).toHaveLength(1);

    // Still Remember, on the same question, with what was typed.
    expect(page.element()?.type).toBe(Remember);
    expect(page.heading()).toBe(fixture.numberQuestion);
    expect(page.field().value).toBe("3.50");
    expect(page.shows(fixture.numberQuestion)).toBe(true);
    expect(page.has(({ props }) => props.children === OPEN_COPY.recordFailed)).toBe(true);
    const drafts = (page.state() as { drafts: Record<string, { text: string }> }).drafts;
    expect(drafts.a1?.text).toBe("A quieter year.");
    expect(drafts.q1?.text).toBe("3.50");
    // Nothing sealed is on the page before the record is stored.
    for (const secret of [fixture.sealedAnswer, fixture.letterText, "9.876", "Jul 2025"]) {
      expect(page.shows(secret), secret).toBe(false);
    }

    page.press(OPEN_COPY.tryAgain);
    await vi.waitFor(() => expect(page.state().tag).toBe("reveal"));

    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toBe(bodies[0]);
    expect(JSON.parse(bodies[0] ?? "")).toEqual({
      letterId: fixture.letterId,
      ciphertext: "Y2lwaGVydGV4dA",
      nonce: "bm9uY2U",
    });
    // The record was built and encrypted once; the retry sent the stored bytes.
    expect(encryptOpeningRecord).toHaveBeenCalledTimes(1);
    expect(page.element()?.type).not.toBe(Remember);
    page.unmount();
  });

  it("stores the same no_answer entry for I don't remember and for No answer", async () => {
    statuses.push(201);
    const page = walk();
    page.press(OPEN_COPY.dontRemember);
    page.press(OPEN_COPY.next);
    page.press(OPEN_COPY.noAnswer);
    page.press(OPEN_COPY.breakTheSeal);
    await vi.waitFor(() => expect(page.state().tag).toBe("reveal"));
    const [, , record] = encryptOpeningRecord.mock.calls[0] as unknown as [unknown, unknown, unknown];
    expect(record).toEqual({
      version: 2,
      answers: [
        { question_id: "a1", kind: "no_answer" },
        { question_id: "q1", kind: "no_answer" },
      ],
    });
    page.unmount();
  });
});
