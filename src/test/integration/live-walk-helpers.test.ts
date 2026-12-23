import { describe, expect, it } from "vitest";

import { PASSKEY_INIT_SCRIPT } from "./live-walk-helpers";

/** Run the init script against a fake `window` with a `navigator.credentials` double. */
function runPasskeyScript(credentials: Record<string, unknown> | null) {
  const win: Record<string, unknown> = {
    navigator: credentials === null ? {} : { credentials },
  };
  win.window = win;
  // The script refers to `window` and `navigator` as free identifiers.
  new Function("window", "navigator", PASSKEY_INIT_SCRIPT)(win, win.navigator);
  return win;
}

describe("PASSKEY_INIT_SCRIPT (passkey prompt counter)", () => {
  it("records create and get calls and still returns the real result", async () => {
    const creds = {
      create: async (opts: unknown) => `created:${String(opts)}`,
      get: async () => "assertion",
    };
    const win = runPasskeyScript(creds);
    expect(win.__passkeyCalls).toEqual([]);
    await expect(creds.create("a")).resolves.toBe("created:a");
    await (creds as unknown as { get: () => Promise<string> }).get();
    expect(win.__passkeyCalls).toEqual(["create", "get"]);
  });

  it("counts a rejected prompt as well", async () => {
    const creds = {
      create: async () => {
        throw new Error("NotAllowedError");
      },
    };
    const win = runPasskeyScript(creds);
    await expect(creds.create()).rejects.toThrow("NotAllowedError");
    expect(win.__passkeyCalls).toEqual(["create"]);
  });

  it("sets an empty list and does not throw without navigator.credentials", () => {
    const win = runPasskeyScript(null);
    expect(win.__passkeyCalls).toEqual([]);
  });
});
