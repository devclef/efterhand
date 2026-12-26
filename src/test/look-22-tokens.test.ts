import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Spec 22: Geist is the one typeface and the new-look tokens sit on :root and
// body. The old fonts, tokens and the data-look switch are gone (#142).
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

  it("loads Geist with next/font/local, preloaded", () => {
    expect(call).toBeDefined();
    expect(call).toMatch(/src:\s*["']\.\/fonts\/Geist-Variable\.woff2["']/);
    expect(call).toMatch(/weight:\s*["']100 900["']/);
    expect(call).toMatch(/display:\s*["']swap["']/);
    expect(call).not.toMatch(/preload:\s*false/);
    expect(call).toMatch(/variable:\s*["']--font-geist["']/);
  });

  it("is the only localFont call in the layout", () => {
    expect(layout.match(/localFont\(/g)).toHaveLength(1);
  });

  it("puts only the Geist class on <html>", () => {
    const name = layout.match(/const (\w+) = localFont\(\{[^}]*Geist/)?.[1];
    expect(name).toBeDefined();
    const html = layout.match(/<html[\s\S]*?>/)?.[0] ?? "";
    expect(html).toContain(`className={${name}.variable}`);
  });

  it("loads neither Inter nor EB Garamond", () => {
    expect(layout).not.toMatch(/Inter-Variable|EBGaramond|ebGaramond|\binter\b/);
    expect(layout).not.toMatch(/--font-serif|--font-sans/);
  });

  it("adds no shared footer: every page brings its own", () => {
    expect(layout).not.toContain("site-footer");
    expect(layout).not.toContain("<Footer");
  });
});

describe(":root and body tokens in globals.css", () => {
  const body = ruleBody(":root, body");

  it("has the block", () => {
    expect(body).toBeDefined();
  });

  const decls = declarations(body ?? "");

  it.each(Object.entries(TOKENS))("sets %s to %s", (token, value) => {
    expect(decls.get(token)?.toLowerCase()).toBe(value);
  });

  it("sets exactly the spec 22 tokens there", () => {
    expect([...decls.keys()].sort()).toEqual(Object.keys(TOKENS).sort());
  });

  it("sets the body's font, colour and background from the tokens", () => {
    const b = declarations(ruleBody("body") ?? "");
    expect(b.get("font-family")).toBe("var(--font-geist)");
    expect(b.get("color")).toBe("var(--ink)");
    expect(b.get("background")).toBe("var(--bg)");
  });

  it("makes html and body charcoal", () => {
    const b = ruleBody("html, body");
    expect(b).toBeDefined();
    expect(declarations(b ?? "").get("background")?.toLowerCase()).toBe(
      "#17181a",
    );
  });

  it("has no data-look switch and no site footer rule", () => {
    expect(cssCode).not.toContain("data-look");
    expect(cssCode).not.toContain(".site-footer");
  });

  it("has none of the old look's tokens or fonts", () => {
    expect(cssCode).not.toMatch(
      /--(paper|ink-soft|purple|accent|soil|ghost|wax|text)\b|--font-(serif|sans)|#0b0912/,
    );
  });
});
