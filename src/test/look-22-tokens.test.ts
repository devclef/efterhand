import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Spec 22, task 1: Geist and the new-look tokens sit beside the old ones.
// These checks read the source as text, so they hold without a build.

const root = process.cwd();
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
const layout = readFileSync(join(root, "src/app/layout.tsx"), "utf8");

/** Strip CSS comments so a rule in a comment never counts. */
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Body of the first rule whose selector list is exactly `selector`. */
function ruleBody(selector: string): string | undefined {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const want = selector.replace(/\s+/g, " ").trim();
  for (const m of cssCode.matchAll(re)) {
    const sel = m[1].replace(/\s+/g, " ").trim();
    if (sel === want) return m[2];
  }
  return undefined;
}

function declarations(body: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of body.split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    out.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  return out;
}

const TOKENS: Record<string, string> = {
  "--bg": "#17181a",
  "--panel": "#222427",
  "--ink": "#f1f1ef",
  "--on-ink": "#17181a",
  "--muted": "#a9acb1",
  "--line": "#36383c",
  "--field-line": "#74787f",
  "--caret": "#d8424f",
  "--focus": "#f1f1ef",
};

describe("Geist font in the root layout", () => {
  const call = layout.match(
    /localFont\(\{[^}]*Geist-Variable\.woff2[^}]*\}\)/,
  )?.[0];

  it("loads Geist with next/font/local", () => {
    expect(call).toBeDefined();
    expect(call).toMatch(/src:\s*["']\.\/fonts\/Geist-Variable\.woff2["']/);
    expect(call).toMatch(/weight:\s*["']100 900["']/);
    expect(call).toMatch(/display:\s*["']swap["']/);
    expect(call).toMatch(/preload:\s*false/);
    expect(call).toMatch(/variable:\s*["']--font-geist["']/);
  });

  it("puts the Geist class on <html> beside the old fonts", () => {
    const name = layout.match(/const (\w+) = localFont\(\{[^}]*Geist/)?.[1];
    expect(name).toBeDefined();
    const html = layout.match(/<html[\s\S]*?>/)?.[0] ?? "";
    expect(html).toContain(`\${${name}.variable}`);
    expect(html).toContain("${ebGaramond.variable}");
    expect(html).toContain("${inter.variable}");
  });

  it("wraps the shared footer in .site-footer", () => {
    expect(layout).toMatch(/className="site-footer"[\s\S]*<Footer \/>/);
  });
});

describe('[data-look="22"] tokens in globals.css', () => {
  const body = ruleBody('[data-look="22"]');

  it("has the block", () => {
    expect(body).toBeDefined();
  });

  const decls = declarations(body ?? "");

  it.each(Object.entries(TOKENS))("sets %s to %s", (token, value) => {
    expect(decls.get(token)?.toLowerCase()).toBe(value);
  });

  it("sets font, colour and background from the tokens", () => {
    expect(decls.get("font-family")).toBe("var(--font-geist)");
    expect(decls.get("color")).toBe("var(--ink)");
    expect(decls.get("background")).toBe("var(--bg)");
  });

  it("makes html and body charcoal under a moved page", () => {
    const b = ruleBody(
      'html:has([data-look="22"]), body:has([data-look="22"])',
    );
    expect(b).toBeDefined();
    expect(declarations(b ?? "").get("background")?.toLowerCase()).toBe(
      "#17181a",
    );
  });

  it("hides the shared footer on a moved page", () => {
    const b = ruleBody('body:has([data-look="22"]) .site-footer');
    expect(b).toBeDefined();
    expect(declarations(b ?? "").get("display")).toBe("none");
  });

  it("keeps the old footer rule as it was", () => {
    expect(cssCode).toMatch(/\.site-footer\s*\{[^}]*position:\s*relative/);
  });
});
