// Issue #31: no string in the site copy modules names the hackathon it came
// from. Every string in the landing, brand, how, ui and scene copy modules is
// checked for "judge", "Kiro", "hackathon" and "Kiroween", case-insensitive.

import { describe, expect, it } from "vitest";

import { BRAND_COPY, TAGLINE_KEPT_TOGETHER } from "@/components/brand/copy";
import { SCENE_COPY } from "@/components/ceremony/scene/copy";
import { HOW_COPY } from "@/components/how/copy";
import { LANDING_COPY, LANDING_SECTION_COPY } from "@/components/landing/copy";
import { UI_COPY } from "@/components/ui/copy";

const RETIRED = /judge|kiro|hackathon|kiroween/i;

/** Every string inside a value, with its path, walking objects and arrays. */
function strings(value: unknown, path: string): Array<{ path: string; text: string }> {
  if (typeof value === "string") return [{ path, text: value }];
  if (typeof value === "function") {
    // Copy helpers that build a sentence: check what they return for a sample.
    const out = (value as (...args: unknown[]) => unknown)("1", "1", "1");
    return strings(out, `${path}()`);
  }
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${path}[${i}]`));
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => strings(v, `${path}.${k}`));
  }
  return [];
}

const MODULES: Record<string, unknown> = {
  BRAND_COPY,
  TAGLINE_KEPT_TOGETHER,
  SCENE_COPY,
  HOW_COPY,
  LANDING_COPY,
  LANDING_SECTION_COPY,
  UI_COPY,
};

describe("copy modules name no hackathon words (issue #31)", () => {
  it("walks some strings in every module", () => {
    for (const [name, value] of Object.entries(MODULES)) {
      expect(strings(value, name).length, name).toBeGreaterThan(0);
    }
  });

  it.each(Object.entries(MODULES))("%s has no judge, Kiro, hackathon or Kiroween", (name, value) => {
    const hits = strings(value, name).filter((s) => RETIRED.test(s.text));
    expect(hits).toEqual([]);
  });
});
