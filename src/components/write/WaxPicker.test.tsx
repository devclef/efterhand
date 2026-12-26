import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { WAX_COLOURS } from "@/components/wax/params";

import { runScreen } from "./fake-hooks.test-data";
import { read } from "./source-files.test-data";
import { DEFAULT_WAX, WaxPicker } from "./WaxPicker";

const html = renderToStaticMarkup(<WaxPicker wax={DEFAULT_WAX} onChange={vi.fn()} />);
const inputs = html.match(/<input[^>]*>/g) ?? [];

describe("WaxPicker", () => {
  it("is one radio group named Wax colour, with native radios for the arrow keys", () => {
    expect(html).toMatch(/^<div role="radiogroup" aria-label="Wax colour"/);
    expect(inputs).toHaveLength(6);
    expect(new Set(inputs.map((input) => / name="([^"]+)"/.exec(input)?.[1])).size).toBe(1);
    for (const input of inputs) expect(input).toContain('type="radio"');
  });

  it("names each colour and says nothing else", () => {
    expect(inputs.map((input) => / aria-label="([^"]+)"/.exec(input)?.[1])).toEqual([
      "Red wax",
      "Blue wax",
      "Green wax",
      "Ochre wax",
      "Grey wax",
      "Bone wax",
    ]);
    expect(html.replace(/<[^>]*>/g, "")).toBe("");
  });

  it("starts at red", () => {
    expect(inputs.map((input) => input.includes("checked"))).toEqual([true, false, false, false, false, false]);
  });

  it("gives the picked colour", () => {
    const onChange = vi.fn();
    const picker = runScreen(() => WaxPicker({ wax: "red", onChange }), []);
    for (const colour of WAX_COLOURS) {
      const radio = picker.find(colour, ({ props }) => props.value === colour);
      (radio.onChange as () => void)();
    }
    expect(onChange.mock.calls).toEqual(WAX_COLOURS.map((colour) => [colour]));
  });

  it("has 52 px targets, 40 px discs and a ring in --ink on the picked one", () => {
    const css = read("components/write/WaxPicker.module.css");
    expect(css).toMatch(/\.radio \{[^}]*width: 52px;\s*height: 52px;/);
    expect(css).toMatch(/\.disc \{[^}]*width: 40px;\s*height: 40px;/);
    expect(css).toMatch(/\.radio:checked \{\s*border: 2px solid var\(--ink\);/);
  });
});
