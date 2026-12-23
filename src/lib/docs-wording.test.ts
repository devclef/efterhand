import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { CATALOGUE } from "./figures/catalogue";

// The Efterhand README (issue 30). Lives under src/lib (the platform-dev test
// path), not src/test.
const readDoc = (relative: string): string =>
  readFileSync(
    fileURLToPath(new URL(`../../${relative}`, import.meta.url)),
    "utf8",
  );

const README = readDoc("README.md");

const TAGLINE = "Memory drifts with time. A sealed letter doesn't.";

// Hackathon and demo wording the README must no longer carry. Matched without
// regard to case.
const RETIRED = [
  "Kiroween",
  "judge",
  "demo",
  "example letter",
  "rehearsal",
  "REAL_SEALING",
  "revenant.devclef.se",
  "ghcr.io/devclef/revenant",
  "PDF",
  "API key",
];

describe("README names Efterhand", () => {
  it("is titled Efterhand", () => {
    expect(README).toMatch(/^# Efterhand$/m);
  });

  it("carries the tagline", () => {
    expect(README).toContain(TAGLINE);
  });

  it("names the image ghcr.io/devclef/efterhand", () => {
    expect(README).toContain("ghcr.io/devclef/efterhand");
  });

  it("points to the chart README", () => {
    expect(README).toContain("deploy/helm/efterhand/README.md");
  });

  it("names DATABASE_URL as the only secret", () => {
    expect(README).toContain("The only secret the app reads is `DATABASE_URL`.");
  });
});

describe("README carries no hackathon or demo wording", () => {
  for (const term of RETIRED) {
    it(`contains no "${term}"`, () => {
      expect(README.toLowerCase()).not.toContain(term.toLowerCase());
    });
  }

  it("contains no 'Read the letter again' fold", () => {
    expect(README).not.toContain("Read the letter again");
  });
});

describe("README states the principles and the seal", () => {
  it("keeps the neutrality sentence", () => {
    expect(README).toContain("Efterhand never takes a political side.");
  });

  it("states figure provenance", () => {
    expect(README).toContain(
      "Every number has a source, period, unit and region.",
    );
  });

  it("names the canonical envelope hash and RFC 8785", () => {
    expect(README).toContain("SHA-256 hash of the canonical envelope");
    expect(README).toContain("RFC 8785");
  });
});

describe("README names the four fuel series", () => {
  it("has four series in the catalogue", () => {
    expect(CATALOGUE).toHaveLength(4);
  });

  for (const { metric } of CATALOGUE) {
    it(`names ${metric.id} with its unit and region`, () => {
      const row = README.split("\n").find((line) =>
        line.startsWith(`| ${metric.display_name} |`),
      );
      expect(row, metric.display_name).toBeDefined();
      expect(row).toContain(`| ${metric.unit} |`);
      expect(row).toContain(`| ${metric.region} |`);
    });
  }

  it("names both adapters", () => {
    expect(README).toContain("`eia`");
    expect(README).toContain("`oil-bulletin`");
  });
});
