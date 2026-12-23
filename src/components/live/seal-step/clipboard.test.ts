import { describe, expect, it, vi } from "vitest";

import { clearClipboard, copyText } from "./clipboard";

const KEY = "ABCD-EFGH-JKMN-PQRS-TVWX-YZ23-456";

describe.each([
  { name: "copyText", write: (c: Parameters<typeof copyText>[0]) => copyText(c, KEY), text: KEY },
  { name: "clearClipboard", write: clearClipboard, text: "" },
])("$name", ({ write, text }) => {
  it("writes once, never reads, and returns true", async () => {
    const clipboard = { writeText: vi.fn(async () => undefined), readText: vi.fn(), read: vi.fn() };
    expect(await write(clipboard)).toBe(true);
    expect(clipboard.writeText).toHaveBeenCalledExactlyOnceWith(text);
    expect(clipboard.readText).not.toHaveBeenCalled();
    expect(clipboard.read).not.toHaveBeenCalled();
  });

  it("returns false when the write is rejected", async () => {
    expect(await write({ writeText: () => Promise.reject(new Error("denied")) })).toBe(false);
  });

  it("returns false when the write throws", async () => {
    const writeText = () => {
      throw new Error("blocked");
    };
    expect(await write({ writeText })).toBe(false);
  });

  it("returns false when the browser has no clipboard", async () => {
    expect(await write(undefined)).toBe(false);
  });
});
