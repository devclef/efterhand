import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Page, type PageLayout, type ScreenName } from "./Page";
import styles from "./Page.module.css";

const root = process.cwd();
const css = readFileSync(join(root, "src/components/shell/Page.module.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);
const design = readFileSync(join(root, ".kiro/specs/22-one-of-a-kind/design.md"), "utf8");

// A Record, so a name missing here or not in the type fails the type check.
const SCREENS: Record<ScreenName, true> = {
  home: true,
  letter: true,
  questions: true,
  numbers: true,
  seal: true,
  confirm: true,
  failed: true,
  "backup-only": true,
  sealed: true,
  "letters-locked": true,
  letters: true,
  open: true,
  waiting: true,
  unlock: true,
  remember: true,
  reveal: true,
  "not-found": true,
  how: true,
};

/** The declarations of the first rule with exactly this selector list. */
function rule(selector: string): string {
  for (const [, found, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (found?.replace(/\s+/g, " ").trim() === selector) return body ?? "";
  }
  throw new Error(`no rule for ${selector}`);
}

const openingTag = (html: string): string => /^<div[^>]*>/.exec(html)?.[0] ?? "";

describe("Page hooks", () => {
  it("knows exactly the screen names in the design.md hook table", () => {
    const row = design.split("\n").find((line) => line.startsWith("| `data-screen` |"));
    const names = [...(row?.split("|")[2] ?? "").matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(Object.keys(SCREENS).sort()).toEqual([...names].sort());
  });

  it("sets data-look and data-screen on the root element", () => {
    const tag = openingTag(
      renderToStaticMarkup(
        <Page screen="not-found" layout="phone">
          x
        </Page>,
      ),
    );
    expect(tag).toContain('data-look="22"');
    expect(tag).toContain('data-screen="not-found"');
  });

  it("sets data-fits only when asked", () => {
    const render = (fits?: boolean) =>
      openingTag(
        renderToStaticMarkup(
          <Page screen="seal" layout="phone" fits={fits}>
            x
          </Page>,
        ),
      );
    expect(render()).not.toContain("data-fits");
    expect(render(false)).not.toContain("data-fits");
    expect(render(true)).toContain('data-fits=""');
  });
});

describe("Page slots", () => {
  it("puts header, main, footer and bottom bar in that order", () => {
    const html = renderToStaticMarkup(
      <Page
        screen="letter"
        layout="writing"
        header={<i>top</i>}
        footer={<i>foot</i>}
        bottomBar={<i>bar</i>}
      >
        <i>middle</i>
      </Page>,
    );
    expect([...html.matchAll(/<i>(\w+)<\/i>/g)].map((m) => m[1])).toEqual([
      "top",
      "middle",
      "foot",
      "bar",
    ]);
    expect(html).toMatch(/<main[^>]*><i>middle<\/i><\/main>/);
  });

  it("renders nothing for an empty slot", () => {
    const html = renderToStaticMarkup(
      <Page screen="home" layout="home">
        x
      </Page>,
    );
    expect(html).toMatch(/^<div[^>]*><main[^>]*>x<\/main><\/div>$/);
  });
});

describe("Page widths", () => {
  it.each<PageLayout>(["phone", "writing", "reading", "reveal", "home"])(
    "gives the root the class of the %s layout",
    (layout) => {
      const tag = openingTag(
        renderToStaticMarkup(
          <Page screen="home" layout={layout}>
            x
          </Page>,
        ),
      );
      expect(styles[layout]).toBeTruthy();
      expect(tag).toContain(styles[layout]);
    },
  );

  it.each([
    [".phone", "420px"],
    [".writing", "900px"],
    [".reading", "720px"],
    [".reveal, .home", "1184px"],
  ])("%s has a %s column", (selector, width) => {
    expect(rule(selector)).toContain(`--page-column: ${width};`);
  });

  it("keeps the header of the phone layout in the same 420 px column", () => {
    expect(rule(".phone")).toContain("--page-frame: 420px;");
  });

  it("adds the side padding outside the width, so 420 px is all content", () => {
    expect(rule(".frame, .main")).toMatch(/box-sizing: border-box;/);
    expect(rule(".frame, .main")).toMatch(/padding-inline: var\(--page-pad\);/);
    expect(rule(".frame, .main")).toMatch(/margin-inline: auto;/);
    expect(rule(".main")).toContain(
      "max-width: calc(var(--page-column) + 2 * var(--page-pad));",
    );
    expect(rule(".frame")).toContain(
      "max-width: calc(var(--page-frame) + 2 * var(--page-pad));",
    );
  });

  it("pads 24 px on phones and clamp(20px, 4vw, 48px) above", () => {
    expect(rule(".page")).toContain("--page-pad: 24px;");
    expect(css).toMatch(
      /@media \(min-width: 600px\) \{\s*\.page \{\s*--page-pad: clamp\(20px, 4vw, 48px\);/,
    );
  });
});

describe("Page box", () => {
  it("fills the viewport height and lets main take the rest", () => {
    expect(rule(".page")).toMatch(/min-height: 100dvh;/);
    expect(rule(".main")).toMatch(/flex: 1 0 auto;/);
    expect(rule(".main")).toMatch(/min-height: 0;/);
  });

  it("cannot scroll sideways: no fixed or minimum width, and overflow is clipped", () => {
    expect(rule(".page")).toMatch(/overflow-x: clip;/);
    expect(rule(".frame, .main")).toMatch(/width: 100%;\s*min-width: 0;/);
    expect(css).not.toMatch(/[\s;{](?:min-)?width:\s*[1-9]\d*px/);
  });

  it("keeps the bottom bar in the window on the page colour", () => {
    expect(rule(".bar")).toMatch(/position: sticky;\s*bottom: var\(--page-keyboard, 0px\);\s*background: var\(--bg\);/);
  });
});
