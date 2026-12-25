import { afterEach, describe, expect, it, vi } from "vitest";

import { markLettersOpened, resetVisitForTests } from "@/components/letters/visit";

import { startsWithExistingPasskey } from "./starting-passkey";

afterEach(() => {
  resetVisitForTests();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("startsWithExistingPasskey", () => {
  it("is off for a writer who has not opened Your letters", () => {
    vi.stubGlobal("window", {});
    expect(startsWithExistingPasskey()).toBe(false);
  });

  it("is on after Your letters was opened, however often it is read", () => {
    vi.stubGlobal("window", {});
    markLettersOpened();
    expect(startsWithExistingPasskey()).toBe(true);
    expect(startsWithExistingPasskey()).toBe(true);
  });

  it("is off again after a reload, which loads the modules anew", async () => {
    vi.stubGlobal("window", {});
    markLettersOpened();
    vi.resetModules();
    const reloaded = await import("./starting-passkey");
    expect(reloaded.startsWithExistingPasskey()).toBe(false);
  });

  it("is off on the server, where one module serves every visitor", () => {
    markLettersOpened();
    expect(startsWithExistingPasskey()).toBe(false);
  });
});
