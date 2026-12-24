import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { KEYBOARD_INSET } from "./above-keyboard";
import { BottomBar } from "./BottomBar";
import { Button } from "./Button";
import { Page } from "./Page";

const read = (name: string) =>
  readFileSync(join(process.cwd(), "src/components/shell", name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = read("BottomBar.module.css");

const STEPS = [
  { id: "a", label: "First" },
  { id: "b", label: "Second" },
  { id: "c", label: "Third" },
] as const;

const bar = (current: "a" | "b" | "c") => (
  <BottomBar
    steps={STEPS}
    current={current}
    stepsLabel="Where you are"
    action={<Button variant="filled">Go</Button>}
  />
);

describe("BottomBar", () => {
  it("lists the steps in order under the given name", () => {
    const html = renderToStaticMarkup(bar("a"));
    expect(html).toMatch(/<ol aria-label="Where you are"/);
    expect([...html.matchAll(/<li[^>]*>([^<]*)<\/li>/g)].map((m) => m[1])).toEqual(["First", "Second", "Third"]);
  });

  it.each([
    ["a", "First"],
    ["b", "Second"],
    ["c", "Third"],
  ] as const)("marks only step %s as the current one", (id, label) => {
    const html = renderToStaticMarkup(bar(id));
    expect([...html.matchAll(/<li[^>]*aria-current="step"[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual([label]);
    expect(html.match(/aria-current/g)).toHaveLength(1);
  });

  it("does not take a step that is not in the list", () => {
    // @ts-expect-error "z" is not one of the steps
    const wrong = <BottomBar steps={STEPS} current="z" stepsLabel="x" action={null} />;
    expect(renderToStaticMarkup(wrong)).not.toContain("aria-current");
  });

  it("holds the action after the steps, and no words of its own", () => {
    const html = renderToStaticMarkup(bar("a"));
    expect(html.indexOf("<button")).toBeGreaterThan(html.indexOf("</ol>"));
    expect(html.replace(/<[^>]*>/g, " ").trim().split(/\s+/)).toEqual(["First", "Second", "Third", "Go"]);
  });

  it("comes after the content in the page, so it does not cover the end of it", () => {
    const html = renderToStaticMarkup(
      <Page screen="letter" layout="writing" bottomBar={bar("a")}>
        x
      </Page>,
    );
    expect(html.indexOf("<ol")).toBeGreaterThan(html.indexOf("</main>"));
    expect(css + read("Page.module.css")).not.toMatch(/position: (?:fixed|absolute)/);
  });
});

describe("BottomBar styles", () => {
  it("shows the current step in --ink and the others in --muted", () => {
    expect(css).toMatch(/\.step \{[^}]*color: var\(--muted\);/);
    expect(css).toMatch(/\.step\[aria-current="step"\] \{\s*color: var\(--ink\);\s*\}/);
  });

  it("keeps clear of the safe area, and the page lifts it by the keyboard inset", () => {
    expect(css).toMatch(/padding-bottom: max\([^;]*env\(safe-area-inset-bottom, 0px\)/);
    expect(read("Page.module.css")).toContain(`bottom: var(${KEYBOARD_INSET}, 0px);`);
  });

  it("wraps at every level and fixes no width, height or single line", () => {
    for (const name of ["bar", "steps", "action"]) {
      expect(css).toMatch(new RegExp(`\\.${name} \\{[^}]*flex-wrap: wrap;`));
    }
    expect(css).toMatch(/\.step \{[^}]*overflow-wrap: anywhere;/);
    expect(css).not.toMatch(/nowrap|overflow: hidden|[\s;](?:width|height|min-width: [1-9])/);
  });
});
