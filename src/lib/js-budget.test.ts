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

  it("keeps a budget for every route it checked before", () => {
    for (const route of ["/", "/demo", "/demo/personas/[key]", "/demo/live", "/l/[id]"]) {
      expect(script).toContain(`route: "${route}"`);
    }
  });
});
