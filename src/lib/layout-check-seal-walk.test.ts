import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  parseArgs,
  planSections,
  sealSetupWarning,
  sealWalkClient,
  sealWalkOpensOn,
  SOIL_PAGES,
  WAIT_PATHS,
} from "../../tools/qa/layout-check.mjs";
import { uqFailures } from "../../tools/qa/layout-rules-17.mjs";
import { STAGE_GROUPS } from "../../tools/qa/layout-scope.mjs";

// The seal group (issue #39): the layout check walks /seal, the real sealing flow, in place
// of /demo/live. These tests read the check's source for the walks, since they need a browser.

const source = readFileSync(resolve(__dirname, "../../tools/qa/layout-check.mjs"), "utf8");
const URL_ARGS = ["--url", "http://localhost:3000"];

/** The source of one top-level function of layout-check.mjs, up to the next top-level closing brace. */
function body(name: string): string {
  const m = new RegExp(`(?:export )?async function ${name}\\([\\s\\S]*?\\n}\\n`).exec(source);
  expect(m, `function ${name}`).not.toBeNull();
  return m![0];
}

describe("the seal stage group", () => {
  it("exists and names Write, Press the seal and Keep", () => {
    expect(STAGE_GROUPS.seal).toMatch(/Write/);
    expect(STAGE_GROUPS.seal).toMatch(/Press the seal/);
  });

  it("holds the desk, Top_Bar step and spec 16 sections", () => {
    const names = planSections(parseArgs([...URL_ARGS, "--stages", "seal"])).map((s: { name: string }) => s.name);
    expect(names).toContain("desk rows 1055x900");
    expect(names).toContain("Top_Bar steps 390x844");
    expect(names).toContain("spec 16 rows 1440x900");
    expect(names.some((n: string) => n.startsWith("qa-"))).toBe(false);
  });

  it("measures the Soil strip on /seal", () => {
    expect(SOIL_PAGES).toContainEqual(["/seal", "seal"]);
  });
});

describe("the seal walks target /seal", () => {
  it("uses /seal as the sealing path and never /demo/live", () => {
    expect(source).toContain('const SEAL_PATH = "/seal";');
    // Comments may name the retired page; no string the code uses does.
    expect(source).not.toMatch(/["'`]\/demo\/live/);
    expect(source).not.toMatch(/\$\{ctx\.base\}\/demo/);
    expect(source).not.toContain("LIVE_PATH");
  });

  for (const name of ["s16LiveToSeal", "checkPressContrast", "checkPressEnvelope", "checkDeskRows", "checkTopBarSteps", "checkRuledBaseline"]) {
    it(`${name} opens SEAL_PATH and no /demo route`, () => {
      const fn = body(name);
      expect(fn).toMatch(/SEAL_PATH|s16LiveToSeal/);
      expect(fn).not.toMatch(/\/demo/);
    });
  }

  it("seals Keep with a virtual authenticator that supports PRF on the passkey paths", () => {
    const fn = body("walkWaitPath");
    expect(fn).toContain("WebAuthn.addVirtualAuthenticator");
    // PRF follows the path: on for the passkey paths, off for the backup key only path (#118),
    // so its prompt fails fast on the new Seal screen.
    expect(fn).toContain("hasPrf: path.passkey");
    expect(WAIT_PATHS.filter((p: { passkey: boolean }) => p.passkey).length).toBeGreaterThan(0);
    expect(fn).toContain("asOwnSealClient(page)");
    expect(fn).toContain("s16LiveToSeal(page, ctx.base");
  });

  it("picks the opening date before every press of the seal", () => {
    for (const name of ["driveWaitPasskey", "driveWaitVirtualCard", "driveWaitBackupOnly"]) {
      expect(body(name)).toContain("await fillOpeningDate(page);");
    }
  });

  it("no longer reads receipts after a seal: the 30-second demo walk is gone", () => {
    expect(source).not.toContain("s16LiveReceipts");
    expect(source).not.toContain("S16_LOCK_WAIT_MS");
  });
});

describe("sealWalkOpensOn", () => {
  it("picks a date a year away, past the 3-month minimum", () => {
    const now = Date.UTC(2026, 11, 22, 16, 0, 0);
    expect(sealWalkOpensOn(now)).toBe("2027-12-22");
    const days = (Date.parse(`${sealWalkOpensOn(now)}T00:00:00Z`) - now) / 86_400_000;
    expect(days).toBeGreaterThan(100);
  });
});

describe("sealWalkClient", () => {
  it("gives each walk its own TEST-NET-2 address", () => {
    const addresses = Array.from({ length: 10 }, (_, i) => sealWalkClient(i + 1));
    expect(new Set(addresses).size).toBe(10);
    for (const a of addresses) expect(a).toMatch(/^198\.51\.100\.(\d{1,3})$/);
  });
});

describe("sealSetupWarning", () => {
  const url = "http://localhost:4321";

  it("is null when /seal shows the real sealing flow", () => {
    expect(sealSetupWarning('<div data-seal-mode="real" data-live-step="write">', url)).toBeNull();
  });

  it("says REAL_SEALING is not on when /seal shows the not-found page", () => {
    const w = sealSetupWarning("<h1>Nothing here</h1>", url);
    expect(w).toMatch(/REAL_SEALING is not on/);
    expect(w).toContain(`REAL_SEALING=on RP_ID=localhost APP_ORIGIN=${url}`);
  });

  it("says RP_ID is missing when /seal shows its unavailable panel", () => {
    expect(sealSetupWarning('<h2 id="live-unavailable-heading">', url)).toMatch(/no RP_ID/);
  });
});

describe("UQ1 on the Keep step of /seal", () => {
  it("wants no Demo label on a real letter", () => {
    expect(uqFailures({ demoLabels: 0, seals: 1 }, { wantDemoLabels: 0 })).toEqual([]);
    expect(uqFailures({ demoLabels: 1, seals: 1 }, { wantDemoLabels: 0 })[0].message).toBe('UQ1 1 visible "Demo" labels, want 0.');
  });

  it("still wants one Demo label by default", () => {
    expect(uqFailures({ demoLabels: 1, seals: 1 })).toEqual([]);
  });
});
