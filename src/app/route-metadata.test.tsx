// Feature: 08-judge-polish (R19)
//
// Checks the per-route metadata that the pages export. Every route that has
// its own title must have a different one, so a browser tab and a link preview
// name each page. The two not-found pages are the exception: both use
// "Not found". The Open Graph image must be 1200 x 630.

import { describe, expect, it, vi } from "vitest";
import type { Metadata } from "next";

// The /seal page imports the feature flags, which import `server-only`. The
// metadata is plain data, so the test only needs that import to load.
vi.mock("server-only", () => ({}));

import { size as ogSize } from "./opengraph-image";
import { metadata as liveMetadata } from "./demo/live/page";
import { metadata as sealMetadata } from "./seal/page";
import { metadata as howMetadata } from "./how-it-is-sealed/page";
import { generateMetadata as letterMetadata } from "./l/[id]/page";
import { metadata as letterNotFoundMetadata } from "./l/[id]/not-found";
import { metadata as notFoundMetadata } from "./not-found";

function titleOf(meta: Metadata): string {
  if (typeof meta.title !== "string") {
    throw new Error("expected a plain string title");
  }
  return meta.title;
}

describe("route titles", () => {
  it("gives each non-not-found route its own unique title", async () => {
    const titles = [
      titleOf(liveMetadata),
      titleOf(sealMetadata),
      titleOf(howMetadata),
      titleOf(await letterMetadata({ params: Promise.resolve({ id: "x" }) })),
    ];

    expect(new Set(titles).size).toBe(titles.length);
    expect(titles).toEqual([
      "Seal a demo letter",
      "Seal a letter",
      "How a letter is sealed",
      "Your letter",
    ]);
  });

  it("gives /seal its own title and description", () => {
    expect(titleOf(sealMetadata)).toBe("Seal a letter");
    expect(sealMetadata.description).toBe(
      "Write a letter to your future self, seal it, and open it on the date you choose.",
    );
  });

  it("gives both not-found pages the shared 'Not found' title", () => {
    expect(titleOf(letterNotFoundMetadata)).toBe("Not found");
    expect(titleOf(notFoundMetadata)).toBe("Not found");
  });

  it("points both not-found pages at the home page, not at a deleted route", () => {
    expect(letterNotFoundMetadata.openGraph?.url).toBe("/");
    expect(notFoundMetadata.openGraph?.url).toBe("/");
  });
});

describe("Open Graph image size", () => {
  it("exports a 1200 x 630 size", () => {
    expect(ogSize).toEqual({ width: 1200, height: 630 });
  });
});
