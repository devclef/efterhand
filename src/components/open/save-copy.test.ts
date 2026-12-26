import { afterEach, describe, expect, it, vi } from "vitest";

import type { PayloadV1, PayloadV2, PayloadV3 } from "@/lib/seal-format";
import type { RecallRecordV2 } from "@/lib/recall";

import { OPEN_COPY } from "./copy";
import { buildCopyText, copyFileName, saveCopy, type SaveCopyInput } from "./save-copy";

// Every value below is invented test data from a made-up publisher.
const HASH = "0123456789abcdef".repeat(4);
const FINGERPRINT = "0123 4567 89ab cdef ".repeat(4).trim();
const HEADER = {
  sealedAt: "2026-10-30T09:15:00.000Z",
  opensAt: "2027-02-01T00:00:00.000Z",
};

const METRICS: PayloadV1["metrics"] = [
  {
    id: "test-fuel-us",
    display_name: "Test fuel, U.S.",
    unit: "USD per gallon",
    region: "U.S.",
    source: "Test publisher",
    series_id: "TEST_SERIES_US",
  },
  {
    id: "test-fuel-eu",
    display_name: "Test fuel, EU",
    unit: "EUR per 1,000 litres",
    region: "EU27, weighted average",
    source: "Test publisher",
    series_id: "TEST_SERIES_EU",
  },
  {
    id: "own-rent",
    display_name: "My rent",
    unit: "USD per month",
    region: "U.S.",
    source: "self-reported",
    series_id: "own-rent",
  },
];

const FIGURES: PayloadV1["figures"] = [
  {
    kind: "official",
    metric_id: "test-fuel-us",
    value: "1.234",
    unit: "USD per gallon",
    region: "U.S.",
    period: "2026-09",
    source: "Test publisher",
    series_id: "TEST_SERIES_US",
    retrieved_at: "2026-10-29T12:00:00Z",
    source_url: "https://example.test/series/us",
  },
  {
    kind: "official",
    metric_id: "test-fuel-eu",
    value: "1111.11",
    unit: "EUR per 1,000 litres",
    region: "EU27, weighted average",
    period: "2026-10-26",
    source: "Test publisher",
    series_id: "TEST_SERIES_EU",
    retrieved_at: "2026-10-29T12:00:00Z",
    source_url: "https://example.test/series/eu",
  },
  {
    kind: "self-reported",
    metric_id: "own-rent",
    value: "100",
    unit: "USD per month",
    region: "U.S.",
    period: "2026-10",
    source: "self-reported",
    series_id: "own-rent",
    retrieved_at: "2026-10-30T09:00:00Z",
  },
];

const LETTER = "Line one of the letter.\n\n  Indented line, kept as written.\n";

const V1: PayloadV1 = {
  format_version: 1,
  letter_text: LETTER,
  written_as_of: "2026-10-30",
  metrics: METRICS,
  figures: FIGURES,
  recall_questions: [
    { id: "a1", answer_type: "text", text: "What worries me most at the moment?" },
    { id: "n1", answer_type: "number", text: "What did fuel cost then?", metric_id: "test-fuel-us" },
    { id: "n2", answer_type: "number", text: "What did EU fuel cost then?", metric_id: "test-fuel-eu" },
  ],
};

const V2: PayloadV2 = {
  format_version: 2,
  letter_text: LETTER,
  metrics: [],
  figures: [],
  recall_questions: [
    {
      id: "a1",
      answer_type: "text",
      text: "What do I hope for this year?",
      sealed_answer: "A quiet year.",
    },
    {
      id: "a2",
      answer_type: "text",
      text: "Who do I call most?",
      sealed_answer: "My sister.",
    },
  ],
};

const V3: PayloadV3 = {
  format_version: 3,
  name: "The autumn letter",
  letter_text: LETTER,
  metrics: METRICS.slice(0, 1),
  figures: FIGURES.slice(0, 1),
  recall_questions: [
    {
      id: "a1",
      answer_type: "text",
      text: "What am I deciding?",
      sealed_answer: "Whether to move.",
    },
    { id: "n1", answer_type: "number", text: "What did fuel cost then?", metric_id: "test-fuel-us" },
  ],
};

function input(
  payload: SaveCopyInput["payload"],
  answers: RecallRecordV2["answers"],
): SaveCopyInput {
  return {
    payload,
    record: { version: 2, answers },
    header: HEADER,
    envelopeHash: HASH,
    timeZone: "UTC",
  };
}

const V1_INPUT = input(V1, [
  { question_id: "a1", kind: "text", value: "Work, I think." },
  { question_id: "n1", kind: "number", value: "1.5" },
  { question_id: "n2", kind: "no_answer" },
]);
const V2_INPUT = input(V2, [
  { question_id: "a1", kind: "text", value: "A calm one." },
  { question_id: "a2", kind: "no_answer" },
]);
const V3_INPUT = input(V3, [
  { question_id: "a1", kind: "text", value: "Something about a job." },
  { question_id: "n1", kind: "number", value: "1.25" },
]);

describe("buildCopyText", () => {
  it("writes a format 1 letter: no name, no sealed answer, every kind of figure", () => {
    expect(buildCopyText(V1_INPUT)).toBe(
      [
        "Your letter",
        "Sealed 30 October 2026",
        "Opening date 1 February 2027",
        "",
        "What worries me most at the moment?",
        "",
        "You remembered",
        "Work, I think.",
        "",
        "The letter, 30 October 2026. Unchanged since it was sealed.",
        "",
        LETTER,
        "",
        "Your numbers, then and now",
        "",
        "Test fuel, U.S.",
        "You remembered: 1.5 USD per gallon",
        "Then: 1.23 USD per gallon · Sept 2026 · U.S.",
        "Source: Test publisher, series TEST_SERIES_US",
        "Link: https://example.test/series/us",
        "",
        "Test fuel, EU",
        "You remembered: No answer",
        "Then: 1.11 EUR per litre · 26 Oct 2026 · EU27, weighted average",
        "As published: 1111.11 EUR per 1,000 litres",
        "Source: Test publisher, series TEST_SERIES_EU",
        "Link: https://example.test/series/eu",
        "",
        "My rent",
        "Then: 100 USD per month · Oct 2026 · U.S.",
        "Source: self-reported",
        "",
        `Fingerprint: ${FINGERPRINT}`,
        "",
      ].join("\n"),
    );
  });

  it("writes a format 2 letter with sealed answers and no figures", () => {
    expect(buildCopyText(V2_INPUT)).toBe(
      [
        "Your letter",
        "Sealed 30 October 2026",
        "Opening date 1 February 2027",
        "",
        "What do I hope for this year?",
        "",
        "You remembered",
        "A calm one.",
        "",
        "You wrote",
        "A quiet year.",
        "",
        "Who do I call most?",
        "",
        "You remembered",
        "I don't remember",
        "",
        "You wrote",
        "My sister.",
        "",
        "The letter, 30 October 2026. Unchanged since it was sealed.",
        "",
        LETTER,
        "",
        `Fingerprint: ${FINGERPRINT}`,
        "",
      ].join("\n"),
    );
  });

  it("writes a format 3 letter with its name and a figure", () => {
    expect(buildCopyText(V3_INPUT)).toBe(
      [
        "The autumn letter",
        "Sealed 30 October 2026",
        "Opening date 1 February 2027",
        "",
        "What am I deciding?",
        "",
        "You remembered",
        "Something about a job.",
        "",
        "You wrote",
        "Whether to move.",
        "",
        "The letter, 30 October 2026. Unchanged since it was sealed.",
        "",
        LETTER,
        "",
        "Your numbers, then and now",
        "",
        "Test fuel, U.S.",
        "You remembered: 1.25 USD per gallon",
        "Then: 1.23 USD per gallon · Sept 2026 · U.S.",
        "Source: Test publisher, series TEST_SERIES_US",
        "Link: https://example.test/series/us",
        "",
        `Fingerprint: ${FINGERPRINT}`,
        "",
      ].join("\n"),
    );
  });

  it("keeps the letter text exactly as sealed", () => {
    for (const each of [V1_INPUT, V2_INPUT, V3_INPUT]) {
      expect(buildCopyText(each)).toContain(`\n\n${LETTER}\n\n`);
    }
  });

  it("ends every copy with the fingerprint line", () => {
    for (const each of [V1_INPUT, V2_INPUT, V3_INPUT]) {
      const lines = buildCopyText(each).trimEnd().split("\n");
      expect(lines.at(-1)).toBe(`Fingerprint: ${FINGERPRINT}`);
    }
  });

  it("writes the dates in the reader's zone", () => {
    const text = buildCopyText({ ...V2_INPUT, timeZone: "Pacific/Kiritimati" });
    expect(text).toContain("Sealed 30 October 2026");
    expect(text).toContain("Opening date 1 February 2027");
    const west = buildCopyText({ ...V2_INPUT, timeZone: "America/Los_Angeles" });
    expect(west).toContain("Opening date 31 January 2027");
  });

  it("uses no word that grades what was remembered", () => {
    const grading = /\b(right|wrong|close|accurate|caught|off|match)\b/i;
    for (const each of [V1_INPUT, V2_INPUT, V3_INPUT]) {
      expect(buildCopyText(each)).not.toMatch(grading);
    }
    const revealCopy = [
      OPEN_COPY.youRemembered,
      OPEN_COPY.youWrote,
      OPEN_COPY.letterUnchanged,
      OPEN_COPY.letterSealedOn,
      OPEN_COPY.yourLetter,
      OPEN_COPY.saveCopy,
      OPEN_COPY.writeAnother,
      OPEN_COPY.yourNumbers,
      OPEN_COPY.copySealed,
      OPEN_COPY.copyOpens,
      OPEN_COPY.copyThen,
      OPEN_COPY.copyRemembered,
      OPEN_COPY.copyRememberedUnit,
      OPEN_COPY.copySource,
      OPEN_COPY.copySourceLink,
      OPEN_COPY.copySelfReported,
      OPEN_COPY.copyAsPublished,
      OPEN_COPY.copyFingerprint,
    ];
    for (const text of revealCopy) expect(text).not.toMatch(grading);
  });
});

describe("Reveal copy", () => {
  it("uses the words design.md quotes", () => {
    expect(OPEN_COPY.youRemembered).toBe("You remembered");
    expect(OPEN_COPY.youWrote).toBe("You wrote");
    expect(OPEN_COPY.letterUnchanged).toBe(
      "The letter, {date}. Unchanged since it was sealed.",
    );
    expect(OPEN_COPY.yourLetter).toBe("Your letter");
    expect(OPEN_COPY.dontRemember).toBe("I don't remember");
    expect(OPEN_COPY.saveCopy).toBe("Save a copy");
    expect(OPEN_COPY.writeAnother).toBe("Write another");
  });

  it("says Unchanged only in the line for a passed hash check", () => {
    expect(OPEN_COPY.letterSealedOn).not.toMatch(/Unchanged/);
  });
});

describe("copyFileName", () => {
  it("names the file after the sealing day", () => {
    expect(copyFileName(HEADER.sealedAt, "UTC")).toBe("efterhand-2026-10-30.txt");
  });

  it("takes the sealing day in the reader's zone", () => {
    expect(copyFileName("2026-10-30T23:30:00.000Z", "Europe/Stockholm")).toBe(
      "efterhand-2026-10-31.txt",
    );
  });
});

describe("saveCopy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function fakeEnv() {
    const link = {
      href: "",
      download: "",
      rel: "",
      click: vi.fn(),
      remove: vi.fn(),
    };
    const blobs: Blob[] = [];
    const env = {
      document: {
        createElement: vi.fn(() => link),
        body: { appendChild: vi.fn() },
      },
      URL: {
        createObjectURL: vi.fn((blob: Blob) => {
          blobs.push(blob);
          return "blob:test/1";
        }),
        revokeObjectURL: vi.fn(),
      },
    };
    return { env, link, blobs };
  }

  it("clicks a download link for the text and sends no request", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { env, link, blobs } = fakeEnv();

    saveCopy(V3_INPUT, env as unknown as Parameters<typeof saveCopy>[1]);

    expect(env.document.createElement).toHaveBeenCalledWith("a");
    expect(link.href).toBe("blob:test/1");
    expect(link.download).toBe("efterhand-2026-10-30.txt");
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(link.remove).toHaveBeenCalledTimes(1);
    expect(blobs).toHaveLength(1);
    expect(blobs[0].type).toBe("text/plain;charset=utf-8");
    expect(await blobs[0].text()).toBe(buildCopyText(V3_INPUT));

    vi.runAllTimers();
    expect(env.URL.revokeObjectURL).toHaveBeenCalledWith("blob:test/1");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
