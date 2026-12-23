import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { wh1Failures } from "../../tools/qa/layout-rules-17.mjs";

const source = readFileSync(resolve(__dirname, "../../tools/qa/layout-check.mjs"), "utf8");

// WH1 on the Wait step (GitHub issue #712). The fixtures call wh1Failures, the pure check the walk
// uses on the reading from readWh1Reading. An empty failure list is recorded as PASS and any
// failure as BLOCKER, so verdictOf maps a failure list to the verdict the walk would record.

type Verdict = "BLOCKER" | "PASS";

/** The verdict the walk records for a check: BLOCKER for any failure, PASS for none. */
function verdictOf(failures: unknown[]): Verdict {
  return failures.length > 0 ? "BLOCKER" : "PASS";
}

describe("WH1 on the Wait step", () => {
  it("gives a BLOCKER verdict when an h2 'Wait' at y 187 sits above the step content and the h1 at y 240 does not hold focus", () => {
    const reading = {
      h1Count: 1,
      h1Top: 240,
      activeIsH1: false,
      activeTag: "body",
      activeId: null,
      activeTop: null,
      contentTop: 260,
      h2Before: { text: "Wait", top: 187 },
    };
    const failures = wh1Failures(reading);
    expect(verdictOf(failures)).toBe("BLOCKER");
    expect(failures.every((f) => f.id === "WH1")).toBe(true);
    expect(failures.some((f) => f.message.includes('"Wait" at y 187'))).toBe(true);
  });

  it("gives a PASS verdict for one h1 that holds focus with no h2 above the step content", () => {
    const reading = {
      h1Count: 1,
      h1Top: 240,
      activeIsH1: true,
      activeTag: "h1",
      activeId: null,
      activeTop: 240,
      contentTop: 260,
      h2Before: null,
    };
    expect(verdictOf(wh1Failures(reading))).toBe("PASS");
  });

  it("walks the sealed-step paths with a virtual passkey or the backup key, never Simulated_Mode", () => {
    const paths = /const WAIT_PATHS = \[([\s\S]*?)\n\];/.exec(source)![1];
    expect(paths).toContain("driveWaitPasskey");
    expect(paths).toContain("driveWaitVirtualCard");
    expect(paths).toContain("driveWaitBackupOnly");
    expect(paths).not.toMatch(/simulat/i);
    expect(source).not.toContain("data-simulate-control");
    expect(source).not.toContain("driveWaitSimulated");
  });

  it("runs WH1 on the three Wait paths at 1440x900 and 390x844", () => {
    const sizes = /export const WAIT_RULE_SIZES = (\[[^\]]*\]);/.exec(source);
    expect(sizes?.[1]).toBe('["1440x900", "390x844"]');

    const paths = /const WAIT_PATHS = \[([\s\S]*?)\n\];/.exec(source);
    expect(paths).not.toBeNull();
    const entries = paths![1].split("\n").filter((line) => line.includes("drive:"));
    expect(entries).toHaveLength(3);

    const walk = /async function walkWaitPath\([\s\S]*?\n}\n/.exec(source);
    expect(walk).not.toBeNull();
    expect(walk![0]).toContain("readWh1Reading(page)");
    expect(walk![0]).toContain("wh1Failures(");
    expect(walk![0]).toContain('ctx.rep.add("blocker", "WH1"');

    const run = /async function checkWaitRules\([\s\S]*?\n}\n/.exec(source);
    expect(run![0]).toContain("for (const path of WAIT_PATHS) await walkWaitPath(browser, ctx, path);");
  });
});
