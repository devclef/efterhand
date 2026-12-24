import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BRAND } from "./brand";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

describe("BRAND", () => {
  it("names the product Efterhand in every form", () => {
    expect(BRAND.name).toBe("Efterhand");
    expect(BRAND.wordmark).toBe("efterhand");
    expect(BRAND.fileSlug).toBe("efterhand");
    expect(BRAND.passkey.rpName).toBe("Efterhand");
  });

  it("builds the real-letter passkey user name from the opening date", () => {
    expect(BRAND.passkey.userName("12 May 2027")).toBe("Efterhand letter · opens 12 May 2027");
  });

  it("builds the shared letters passkey user name from the day it was made", () => {
    expect(BRAND.passkey.lettersUserName("12 May 2027")).toBe(
      "Efterhand letters · made 12 May 2027",
    );
  });

  it("is frozen, including the passkey block", () => {
    expect(Object.isFrozen(BRAND)).toBe(true);
    expect(Object.isFrozen(BRAND.passkey)).toBe(true);
  });
});

describe("the product name stays out of brand-bearing source", () => {
  // Files that read the name from BRAND. Other role's files keep the old name
  // until their own tickets land, so they are not listed here.
  const files = [
    ...readdirSync(join(ROOT, "src/lib"))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => join("src/lib", f)),
    "src/app/layout.tsx",
  ];

  it.each(files)("%s does not contain the literal Revenant", (file) => {
    expect(readFileSync(join(ROOT, file), "utf8")).not.toContain("Revenant");
  });
});
