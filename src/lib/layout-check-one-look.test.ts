// The layout check with one look (GitHub issue #142; spec 22 design.md, "Check hooks and new
// layout rules"). Pure parts only: no browser and no app. The browser walks are in
// layout-check-one-look-walks.test.ts.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_SIZES,
  makeReport,
  OPENING_WALKS,
  qaLetter,
  qaSeed,
  screenStages,
  SEAL_PATHS,
  sealSetupWarning,
  sealWalkChoices,
  sealWalkClient,
  shotName,
} from "../../tools/qa/layout-check.mjs";
import { S22_SIZES } from "../../tools/qa/layout-rules-22.mjs";

const REPO = resolve(__dirname, "../..");
const QA = join(REPO, "tools/qa");
const read = (file: string) => readFileSync(join(QA, file), "utf8");
const LAYOUT_FILES = ["layout-check.mjs", "layout-gate.mjs", "layout-scope.mjs", "layout-baseline.mjs", "layout-screens-22.mjs", "layout-rules-22.mjs"];

describe("one look", () => {
  it("has no old look rules file", () => {
    expect(existsSync(join(QA, "layout-rules-17.mjs"))).toBe(false);
    expect(readdirSync(QA).filter((f) => /^layout-rules-/.test(f))).toEqual(["layout-rules-22.mjs"]);
  });

  it("scopes no rule by data-look in any layout file", () => {
    for (const file of LAYOUT_FILES) expect(read(file), file).not.toMatch(/data-look|isLook22|lookGate|OLD_LOOK|skipOldLook/);
  });

  it("walks no ghost, soil, desk or old reveal stage", () => {
    const source = read("layout-check.mjs") + read("layout-screens-22.mjs");
    for (const hook of ["[data-ceremony]", "[data-ghost-box]", "[data-soil-strip]", "[data-live-step]", "[data-seal-step]", "[data-fold-button]", "[data-topbar]", "[data-stage-content]"]) {
      expect(source, hook).not.toContain(hook);
    }
    expect(source).not.toMatch(/newRememberToReveal|marksToClose|Break the seal|checkDeskRows|checkSoil|--font-serif/);
  });

  it("runs at the spec 22 sizes by default", () => {
    expect(DEFAULT_SIZES).toEqual(S22_SIZES);
  });
});

describe("the seal paths", () => {
  it("seal with a passkey, with a passkey and the card, and with the backup key only", () => {
    expect(SEAL_PATHS.map((p: { key: string; passkey: boolean; card: string }) => [p.key, p.passkey, p.card])).toEqual([
      ["passkey", true, "none"],
      ["passkey-card", true, "offer"],
      ["backup-only", false, "none"],
    ]);
  });

  it("keep the backup key for the card and the backup key only paths, and never reuse a passkey", () => {
    expect(SEAL_PATHS.map((p: object) => sealWalkChoices(p))).toEqual([
      { passkey: true, backup: false, backupCard: false, existingPasskey: false, letter: expect.any(String) },
      { passkey: true, backup: true, backupCard: true, existingPasskey: false, letter: expect.any(String) },
      { passkey: false, backup: true, backupCard: false, existingPasskey: false, letter: expect.any(String) },
    ]);
  });

  it("each send their own TEST-NET-2 address", () => {
    expect(sealWalkClient(1)).toBe("198.51.100.2");
    expect(sealWalkClient(254)).toBe("198.51.100.1");
  });
});

describe("sealSetupWarning", () => {
  const url = "http://localhost:3000";

  it("is null when /seal shows the sealing flow", () => {
    expect(sealSetupWarning('<div data-seal-mode="real">', url)).toBeNull();
  });

  it("says RP_ID is missing when /seal shows its unavailable panel", () => {
    expect(sealSetupWarning('<h1 id="live-unavailable-heading">', url)).toMatch(/no RP_ID.*RP_ID=localhost APP_ORIGIN=http:\/\/localhost:3000/);
  });

  it("says the flow is missing otherwise", () => {
    expect(sealSetupWarning("<h1>Not found</h1>", url)).toMatch(/does not show the sealing flow/);
  });
});

describe("stage names", () => {
  it("are the walk's key and the screen, with a count for a screen seen again", () => {
    const stage = screenStages("qa-figures");
    expect(["unlock", "remember", "remember", "reveal"].map(stage)).toEqual(["qa-figures/unlock", "qa-figures/remember", "qa-figures/remember 2", "qa-figures/reveal"]);
  });

  it("make safe file names", () => {
    expect(shotName("qa-figures/remember 2")).toBe("qa-figures_remember 2");
    expect(shotName("passkey/sealed with the card")).toBe("passkey_sealed with the card");
  });
});

describe("the opening walks", () => {
  it("open the letter with figures and the letter without", () => {
    expect(OPENING_WALKS.map((p: { key: string; fixture: string }) => [p.key, p.fixture])).toEqual([
      ["qa-figures", "figures"],
      ["qa-questions", "questions"],
    ]);
  });
});

describe("sealing the QA letters", () => {
  const ctx = () => {
    const rep = makeReport(() => {});
    const c = { size: "390x844", stage: null, rep };
    rep.setContext(c);
    return c;
  };
  const letter = { fixture: "figures", id: "a", link: "/l/a", sealedAt: "2026-01-01T00:00:00.000Z", opensAt: "2027-01-01T00:00:00.000Z", backupKey: "KEY" };
  const letters = { database: "efterhand_qa", backupKey: "KEY", letters: [letter] };

  it("gives the letter with its backup key and records no failure", async () => {
    qaSeed.on = true;
    qaSeed.failures.clear();
    try {
      await expect(qaLetter(ctx(), "figures", async () => letters)).resolves.toEqual(letter);
      expect([...qaSeed.failures]).toEqual([]);
    } finally {
      qaSeed.on = false;
    }
  });

  it("makes the run fail when sealing fails", async () => {
    qaSeed.on = true;
    qaSeed.failures.clear();
    try {
      await expect(qaLetter(ctx(), "figures", async () => Promise.reject(new Error("refused")))).rejects.toThrow("refused");
      await expect(qaLetter(ctx(), "still-sealed", async () => letters)).rejects.toThrow(/no "still-sealed" letter/);
      expect([...qaSeed.failures]).toEqual(["the QA letters could not be sealed: refused", 'the QA letters could not be sealed: the QA helper sealed no "still-sealed" letter']);
    } finally {
      qaSeed.on = false;
      qaSeed.failures.clear();
    }
  });

  it("records nothing without --seed-letters", async () => {
    qaSeed.failures.clear();
    await expect(qaLetter(ctx(), "figures", async () => letters)).rejects.toThrow(/--seed-letters/);
    expect([...qaSeed.failures]).toEqual([]);
  });
});
