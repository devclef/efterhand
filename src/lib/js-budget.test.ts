import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = readFileSync(join(process.cwd(), "scripts", "check-js-budget.mjs"), "utf8");

describe("scripts/check-js-budget.mjs", () => {
  it("no longer describes the budgets as a hackathon build", () => {
    expect(script.toLowerCase()).not.toContain("hackathon");
  });

  it("states the margin and the date the budgets were measured", () => {
    expect(script).toContain("10 percent margin");
    expect(script).toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("has a budget for every new-look page and none for the removed demos", () => {
    for (const route of ["/", "/seal", "/letters", "/open", "/l/[id]"]) {
      expect(script).toContain(`route: "${route}"`);
    }
    expect(script).not.toContain('route: "/demo');
  });

  it("reads the short-prefix chunk names newer Next builds write", () => {
    expect(script).toContain("routeChunksIn");
    expect(script).toMatch(/p0 = "\/_next\/static\/chunks\/"/);
  });
});
