// The Apple touch icon route: its size export, its rendered PNG and the source
// that draws it (issue #4: the ghost only, no Revenant or Halloween text).

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import AppleIcon, { contentType, size } from "./apple-icon";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "apple-icon.tsx"), "utf8");

describe("apple-icon route", () => {
  it("exports a 180 x 180 size", () => {
    expect(size).toEqual({ width: 180, height: 180 });
  });

  it("serves a PNG", () => {
    expect(contentType).toBe("image/png");
  });

  it("renders a PNG response", async () => {
    const res = await AppleIcon();
    expect(res.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await res.arrayBuffer());
    // PNG signature: 0x89 'P' 'N' 'G'.
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });
});

describe("apple-icon source (issue #4)", () => {
  it("draws the shared ghost geometry", () => {
    expect(source).toContain("ghost-geometry");
  });

  it("names no Revenant, Halloween, Kiro, hackathon or judge", () => {
    expect(source).not.toMatch(/revenant|halloween|kiroween|kiro|hackathon|judge/i);
  });

  it("draws no text: no copy import and no text element", () => {
    expect(source).not.toMatch(/_COPY/);
    expect(source).not.toMatch(/<(span|p|text|h\d)\b/);
  });
});
