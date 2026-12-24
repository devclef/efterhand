// SceneHeadline's kept-together phrase comes from the brand copy module, not a
// literal in SceneHeadline.tsx, and it is the end of the Tagline (issue #31).

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { BRAND_COPY, TAGLINE_KEPT_TOGETHER } from "@/components/brand/copy";
import { splitTagline } from "./SceneHeadline";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "SceneHeadline.tsx"), "utf8");

describe("SceneHeadline kept-together phrase", () => {
  it("imports the phrase from the brand copy module", () => {
    expect(source).toMatch(
      /import \{ TAGLINE_KEPT_TOGETHER \} from "@\/components\/brand\/copy";/,
    );
  });

  it("holds no literal copy of the phrase and no local KEPT_TOGETHER", () => {
    expect(source).not.toContain(`"letter doesn't."`);
    expect(source).not.toMatch(/const KEPT_TOGETHER\b/);
  });

  it("uses a phrase that is a suffix of the Tagline", () => {
    expect(TAGLINE_KEPT_TOGETHER.length).toBeGreaterThan(0);
    expect(BRAND_COPY.tagline.endsWith(TAGLINE_KEPT_TOGETHER)).toBe(true);
  });

  it("keeps that phrase as the kept part, with a non-breaking space", () => {
    const { before, kept } = splitTagline(BRAND_COPY.tagline);
    expect(kept).toBe(TAGLINE_KEPT_TOGETHER.replace(" ", "\u00a0"));
    expect(before + TAGLINE_KEPT_TOGETHER).toBe(BRAND_COPY.tagline);
  });
});
