// Feature: 09-demo-polish (H1, example tests)
//
// Guards that outlive the old landing page: no source file under src imports
// kiro-stats, the three SampleReceipt files are gone, and SceneShell places its
// `below` slot under the landing column.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { renderToStaticMarkup } from "react-dom/server";

import { SceneShell } from "@/components/ceremony/scene/SceneShell";

const here = fileURLToPath(new URL(".", import.meta.url));
const srcRoot = resolve(here, "../..");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("full-width frame below the landing column (H1 step 1)", () => {
  const sceneCss = readFileSync(
    join(here, "../ceremony/scene/scene.module.css"),
    "utf8",
  );

  it("keeps the 1200 px full-width frame under the landing column", () => {
    const rule = sceneCss.match(/\.landingBelowFrame \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/max-width:\s*1200px/);
    expect(rule).toMatch(/width:\s*100%/);
  });
});

describe("SampleReceipt removal", () => {
  it("has no SampleReceipt.tsx, SampleReceiptView.tsx or sample-receipt.ts", () => {
    expect(existsSync(join(here, "SampleReceipt.tsx"))).toBe(false);
    expect(existsSync(join(here, "SampleReceiptView.tsx"))).toBe(false);
    expect(existsSync(join(here, "sample-receipt.ts"))).toBe(false);
  });
});

describe("kiro-stats removal", () => {
  it("no source file under src imports kiro-stats", () => {
    const offenders = walk(srcRoot)
      .filter((file) => /\.(ts|tsx|js|mjs|cjs)$/.test(file))
      .filter((file) => !file.endsWith("landing-general.test.tsx"))
      .filter((file) => /kiro-stats/.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});

// H1 step 3: example tests for the SceneShell `below` slot that carries content
// under the column (see src/components/ceremony/scene/SceneShell.tsx, variant "landing").
describe("SceneShell below slot (H1)", () => {
  it("renders below outside the landing column and inside main", () => {
    const html = renderToStaticMarkup(
      <SceneShell variant="landing" below={<p data-below="">below</p>}>
        <p data-child="">child</p>
      </SceneShell>,
    );
    const mainStart = html.indexOf("<main");
    const mainEnd = html.indexOf("</main>");
    const child = html.indexOf("data-child");
    const below = html.indexOf("data-below");
    expect(html.indexOf("data-landing-column")).toBeGreaterThan(-1);
    expect(mainStart).toBeLessThan(below);
    expect(below).toBeLessThan(mainEnd);
    // The column's closing </div> sits between the child and the below content,
    // so below is not inside the column.
    expect(child).toBeLessThan(below);
    expect(html.slice(child, below)).toContain("</div>");
  });

  it("adds no client-only import to SceneShell", () => {
    // SceneShell is already a client module ("use client"), so only the
    // browser-only Soil canvas and dynamic imports are checked here.
    const text = readFileSync(
      resolve(here, "../ceremony/scene/SceneShell.tsx"),
      "utf8",
    );
    expect(text).not.toMatch(/from\s+["'][^"']*soil-canvas/);
    expect(text).not.toMatch(/next\/dynamic/);
    expect(text).not.toMatch(/\bimport\s*\(/);
  });
});

// H1 step 1 (phones): the below slot clears the fixed Ghost layer below 900 px.
describe("the below slot clears the Ghost below 900 px (H1)", () => {
  const sceneCss = readFileSync(
    resolve(here, "../ceremony/scene/scene.module.css"),
    "utf8",
  );

  /** The body of the first `@media (max-width: 899.98px)` block that holds `selector`. */
  function phoneBlockFor(css: string, selector: string): string {
    const media = "@media (max-width: 899.98px) {";
    let index = css.indexOf(media);
    while (index !== -1) {
      const start = index + media.length;
      let depth = 1;
      let end = start;
      while (end < css.length && depth > 0) {
        if (css[end] === "{") depth++;
        if (css[end] === "}") depth--;
        end++;
      }
      const body = css.slice(start, end - 1);
      if (body.includes(selector)) return body;
      index = css.indexOf(media, end);
    }
    return "";
  }

  it("paints the below-the-fold frame above the Ghost layer below 900 px", () => {
    const block = phoneBlockFor(sceneCss, ".landingBelowFrame");
    expect(block).toMatch(/position:\s*relative/);
    expect(block).toMatch(/z-index:\s*3/);
    // The Ghost layer sits at z-index 2 in scene.module.css.
    expect(sceneCss).toMatch(/\.ghostLayer \{[^}]*z-index:\s*2/);
  });
});
