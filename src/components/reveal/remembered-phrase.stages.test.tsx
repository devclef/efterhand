import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Reveal, type RevealProps } from "./Reveal";
import { REVEAL_COPY } from "./copy";
import { MotionProvider } from "@/components/ceremony/motion";
import { SkipProvider } from "@/components/ceremony/skip";
import { LiveRegionProvider } from "@/components/ceremony/LiveRegion";
import { LocalViewProvider } from "@/components/ceremony/local-view";
import type { Opened } from "./opening-machine";
import type { OpenedPayload } from "@/components/reveal/opened-payload";
import type { RecallRecordV2 } from "@/lib/recall";
import { CATALOGUE } from "@/lib/figures/catalogue";
import { DEMO_FIGURES } from "@/lib/figures/demo";
import { thenAndNow } from "@/lib/figures/then-now";
import type {
  FigureV1,
  MetricDefinitionV1,
  PayloadV1,
} from "@/lib/seal-format";
import { figuresResponseFrom } from "./figures-stub";

vi.mock("./figures-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./figures-api")>()),
  useFigures: () => ({
    status: "ready" as const,
    figures: figuresResponseFrom(DEMO_FIGURES),
  }),
}));

/**
 * The reader's side on every reveal stage of a real letter and of a live letter
 * with figures (spec 16, task 6). Nothing shown on the break, Read or Receipts
 * may say "Your answer", on screen or to a screen reader.
 *
 * Figures come from the committed DEMO_FIGURES file through a mocked
 * `useFigures`, so the reveal makes no request.
 */

const STAGES = [1, 2, 3] as const;
const OPENS_AT = "2024-11-05T00:00:00.000Z";

const RECORD: RecallRecordV2 = { version: 2, answers: [] };

function metricFor(metricId: string): MetricDefinitionV1 {
  const series = CATALOGUE.find((s) => s.metric.id === metricId);
  if (series === undefined) {
    throw new Error(`test setup: no catalogue series for ${metricId}`);
  }
  return series.metric;
}

function openedWithFigures(
  letterId: string,
  writtenAsOf: string,
  opensAt: string,
  metricIds: readonly string[],
): Opened {
  const metrics = metricIds.map(metricFor);
  const figures: FigureV1[] = metricIds.map((metricId) => {
    const { then } = thenAndNow(metricId, writtenAsOf, DEMO_FIGURES);
    if (!then.found) {
      throw new Error(`test setup: no then figure for ${metricId}`);
    }
    return then.figure;
  });
  const payload = {
    format_version: 1,
    letter_text: "A short letter about the week.",
    written_as_of: writtenAsOf,
    metrics,
    figures,
    recall_questions: [],
  } satisfies PayloadV1;
  return {
    letterId,
    header: { sealedAt: `${writtenAsOf}T00:00:00.000Z`, opensAt },
    openingKey: {} as unknown as CryptoKey,
    envelopeHash:
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    payload: payload as unknown as OpenedPayload,
  };
}

function openedNoFigures(letterId: string): Opened {
  const payload: OpenedPayload = {
    letter_text: "A short letter with no figures in it.",
    metrics: [],
    figures: [],
    recall_questions: [],
  } satisfies OpenedPayload;
  return {
    letterId,
    header: {
      sealedAt: "2024-10-01T00:00:00.000Z",
      opensAt: OPENS_AT,
    },
    openingKey: {} as unknown as CryptoKey,
    envelopeHash:
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    payload,
  };
}

function renderAt(
  stage: (typeof STAGES)[number],
  extra: Partial<RevealProps>,
): string {
  return renderToStaticMarkup(
    createElement(
      MotionProvider,
      null,
      createElement(
        SkipProvider,
        null,
        createElement(
          LiveRegionProvider,
          null,
          createElement(
            LocalViewProvider,
            null,
            createElement(Reveal, {
              opened: openedNoFigures("letter-stages"),
              letterId: "letter-stages",
              record: RECORD,
              stage,
              onAdvance: () => {},
              onShowAll: () => {},
              phone: false,
              ...extra,
            } as RevealProps),
          ),
        ),
      ),
    ),
  );
}

const FUEL_METRIC_IDS = ["us-gasoline-regular", "us-diesel"];

describe("the Remembered_Phrase on a real letter and a live letter (spec 16, task 6)", () => {
  for (const stage of STAGES) {
    it(`shows no "Your answer" on a real letter at stage ${stage}`, () => {
      const html = renderAt(stage, {
        opened: openedNoFigures("letter-real"),
        close: { kind: "real" },
      });
      expect(html, `stage ${stage}`).not.toContain("Your answer");
    });

    it(`shows no "Your answer" on a live letter with figures at stage ${stage}`, () => {
      const html = renderAt(stage, {
        opened: openedWithFigures(
          "letter-live",
          "2024-10-01",
          OPENS_AT,
          FUEL_METRIC_IDS,
        ),
        close: { kind: "live" },
      });
      expect(html, `stage ${stage}`).not.toContain("Your answer");
    });
  }

  it("draws the Remembered_Phrase on the receipts, so the check above is not empty", () => {
    const html = renderAt(3, {
      opened: openedWithFigures(
        "letter-live",
        "2024-10-01",
        OPENS_AT,
        FUEL_METRIC_IDS,
      ),
      close: { kind: "live" },
    });
    expect(html).toContain(REVEAL_COPY.yourAnswer);
  });
});
