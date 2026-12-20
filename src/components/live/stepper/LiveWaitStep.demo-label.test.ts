// The Wait step hides the Demo label on its backup key card (ticket #710, A5).
// The Wait step's own header already carries the Demo label, so a second one
// on the card is noise. The backup card only renders after a click, so this
// checks the wiring in the source: the BackupKeyCard element passes
// showDemoLabel={false}.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./LiveWaitStep.tsx", import.meta.url), "utf8");

describe("LiveWaitStep hides the Demo label on the backup key card", () => {
  it("renders BackupKeyCard with showDemoLabel={false}", () => {
    const element = source.match(/<BackupKeyCard\b[\s\S]*?\/>/)?.[0] ?? "";
    expect(element).not.toBe("");
    expect(element).toContain("showDemoLabel={false}");
  });
});

describe("the /seal Keep step backup key card is unchanged", () => {
  const sealedView = readFileSync(
    new URL("../SealedView.tsx", import.meta.url),
    "utf8",
  );

  it("keeps the Demo label on SealedView's card, controlled by real mode", () => {
    const element = sealedView.match(/<BackupKeyCard\b[\s\S]*?\/>/)?.[0] ?? "";
    expect(element).toContain("showDemoLabel={!real}");
  });
});
