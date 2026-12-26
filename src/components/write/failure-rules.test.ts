import { describe, expect, it } from "vitest";

import { RECALL_SUBJECTS } from "@/components/live/recall-subjects";
import type { SealState } from "@/components/live/seal-machine";
import { CATALOGUE } from "@/lib/figures/catalogue";

import { failureView, isFailure, seriesName, type FailureState } from "./failure-rules";

const failed = (kind: Extract<FailureState, { tag: "failed" }>["kind"], metricId?: string) =>
  failureView({ tag: "failed", kind, passkeyCreated: false, ...(metricId ? { metricId } : {}) });

describe("isFailure", () => {
  it("is true for the three failure states only", () => {
    const states: [SealState, boolean][] = [
      [{ tag: "cannot_lock", passkeyCreated: false }, true],
      [{ tag: "cancelled" }, true],
      [{ tag: "cancelled", askedForExisting: true }, true],
      [{ tag: "failed", kind: "busy", passkeyCreated: false }, true],
      [{ tag: "write" }, false],
      [{ tag: "sealing" }, false],
      [{ tag: "fallback_key", origin: "cancelled", passkeyCreated: false }, false],
    ];
    for (const [state, expected] of states) expect(isFailure(state), state.tag).toBe(expected);
  });
});

describe("seriesName", () => {
  it("prefers the recall subject", () => {
    expect(seriesName("us-gasoline-regular")).toBe(RECALL_SUBJECTS["us-gasoline-regular"]);
  });

  it("uses the catalogue's name for a series without one, and the id for an unknown series", () => {
    for (const { metric } of CATALOGUE.filter(({ metric: { id } }) => !(id in RECALL_SUBJECTS))) {
      expect(seriesName(metric.id)).toBe(metric.display_name);
    }
    expect(seriesName("unknown-series")).toBe("unknown-series");
  });
});

describe("failureView", () => {
  it("fills in the series of a missing figure, and never shows the placeholder", () => {
    expect(failed("missing_then", "us-diesel").text).toContain("a gallon of diesel");
    expect(failed("missing_then", "$&").text).toContain("for $&.");
    expect(failed("missing_then").text).not.toContain("{name}");
  });

  it("says the same for a network and a server failure, and keeps their causes apart", () => {
    const { cause, ...network } = failed("network");
    const { cause: serverCause, ...server } = failed("server");
    expect(network).toEqual(server);
    expect([cause, serverCause]).toEqual(["failed-network", "failed-server"]);
  });
});
