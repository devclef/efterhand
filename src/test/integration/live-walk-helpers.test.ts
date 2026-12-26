import { describe, expect, it } from "vitest";

import { PASSKEY_INIT_SCRIPT, SEAL_ORDER_INIT_SCRIPT, startWalkDatabase } from "./live-walk-helpers";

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

describe("SEAL_ORDER_INIT_SCRIPT (the server's answer against the pattern)", () => {
  /** Run the script with a page double. `show` puts a pattern on the page. */
  function runOrderScript(ok: boolean) {
    let patterned = false;
    let changed = () => {};
    const win: Record<string, unknown> & { fetch: (input: string) => Promise<unknown> } = {
      fetch: async () => ({ ok }),
    };
    const doc = { querySelector: () => (patterned ? {} : null) };
    class Observer {
      constructor(callback: () => void) {
        changed = callback;
      }
      observe() {}
    }
    new Function("window", "document", "location", "MutationObserver", SEAL_ORDER_INIT_SCRIPT)(
      win,
      doc,
      { href: "http://localhost/seal" },
      Observer,
    );
    const show = () => {
      patterned = true;
      changed();
    };
    return { win, show };
  }

  it("records the answer, then the pattern once", async () => {
    const { win, show } = runOrderScript(true);
    await win.fetch("/api/letters/prepare");
    await win.fetch("/api/letters/seal");
    show();
    show();
    expect(win.__sealOrder).toEqual(["stored", "sealed"]);
  });

  it("shows a pattern that came too early, and no refused seal", async () => {
    const { win, show } = runOrderScript(false);
    show();
    await win.fetch("/api/letters/seal");
    expect(win.__sealOrder).toEqual(["sealed"]);
  });
});

describe("startWalkDatabase", () => {
  it("takes a throwaway database by its name", async () => {
    const url = "postgres://u:p@127.0.0.1:5432/walk_test";
    expect((await startWalkDatabase({ WALK_DATABASE_URL: url })).databaseUrl).toBe(url);
  });

  it("refuses any other database", async () => {
    await expect(
      startWalkDatabase({ WALK_DATABASE_URL: "postgres://u:p@127.0.0.1:5432/efterhand" }),
    ).rejects.toThrow(/must contain "test" or "qa"/);
  });
});
