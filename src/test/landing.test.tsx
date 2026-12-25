import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HOME_COPY } from "@/components/home/copy";

import Home from "@/app/page";

/** Renders Home. */
function render(): string {
  return renderToStaticMarkup(createElement(Home));
}

/** Text content of the markup, tags removed and whitespace collapsed. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Decodes the apostrophe that renderToStaticMarkup escapes in text. */
function decode(html: string): string {
  return html.replace(/&#x27;/g, "'");
}

describe("home page `/`", () => {
  it("renders exactly one h1 with the headline, and closes with the Tagline as the last h2", () => {
    const html = render();
    const h1s = html.match(/<h1[\s>]/g) ?? [];
    expect(h1s).toHaveLength(1);
    const headline = /<h1[^>]*>(.*?)<\/h1>/s.exec(html);
    expect(headline).not.toBeNull();
    expect(textOf(headline?.[1] ?? "")).toBe("Read what you believed, in hindsight.");
    // The Tagline from Brand_Copy (F2).
    const h2s = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/gs)];
    expect(textOf(h2s.at(-1)?.[1] ?? "")).toBe("Memory drifts with time. A sealed letter doesn't.");
  });

  it("renders two links to /seal, only the first a primary button, and no example letter link", () => {
    const html = decode(render());
    const links = html.match(/<a [^>]*href="\/seal"[^>]*>/g) ?? [];
    expect(links).toHaveLength(2);
    expect(links[0]).toContain("data-primary");
    expect(links[1]).not.toContain("data-primary");
    expect(html).not.toContain('href="/demo');
  });

  it("needs no script: it has no noscript rule and no client component of its own", () => {
    expect(render()).not.toContain("<noscript");
    for (const file of importGraph(PAGE)) {
      expect(readFileSync(file, "utf8"), relative(SRC_DIR, file)).not.toMatch(
        /^\s*["']use client["']/m,
      );
    }
  });

  it("reaches nothing from crypto, the opening flow, the API, or the database", () => {
    const graph = importGraph(PAGE);
    // Guard against a walker that finds nothing.
    expect(graph.has(join(SRC_DIR, "components", "home", "HomeScreen.tsx"))).toBe(true);
    for (const file of graph) {
      expectNoServerOrCryptoImport(file);
      expect(relative(SRC_DIR, file)).not.toMatch(/crypto|app[\\/]api|letter-store/);
    }
  });

  it("reaches none of the old scene, its Ghost or the old landing page", () => {
    const reached = [...importGraph(PAGE)].map((file) =>
      relative(SRC_DIR, file).split(sep).join("/"),
    );
    expect(
      reached.filter((path) =>
        /^components\/(landing|ceremony)\/|^lib\/landing-backdrop/.test(path),
      ),
    ).toEqual([]);
  });
});

// The old backdrop is not on a page any more. Its rules hold until the file goes.
describe("the old landing backdrop module", () => {
  it("is a client module with no crypto, opening flow, API or database import", () => {
    const wrapper = join(SRC_DIR, "lib", "landing-backdrop.ts");
    expect(readFileSync(wrapper, "utf8").trimStart().startsWith('"use client";')).toBe(true);
    expect(specifiersOf(wrapper).length).toBeGreaterThan(0);
    expectNoServerOrCryptoImport(wrapper);
  });
});

const SRC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = join(SRC_DIR, "app", "page.tsx");

// `import ... from "x"`, `import "x"` and `import("x")`.
const IMPORT_PATTERN =
  /\bfrom\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bimport\s+["']([^"']+)["']/g;

/**
 * Resolves a specifier to a source file under src/. Returns null for packages,
 * CSS and anything that does not resolve to a .ts or .tsx file.
 */
function resolveSpecifier(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) {
    base = join(SRC_DIR, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = resolve(dirname(from), specifier);
  } else {
    return null;
  }
  const candidates = [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

/** Every specifier that `file` imports, statically or dynamically. */
function specifiersOf(file: string): string[] {
  return [...readFileSync(file, "utf8").matchAll(IMPORT_PATTERN)].map(
    (match) => match[1] ?? match[2] ?? match[3] ?? "",
  );
}

function expectNoServerOrCryptoImport(file: string): void {
  for (const specifier of specifiersOf(file)) {
    expect(specifier, relative(SRC_DIR, file)).not.toMatch(
      /crypto|useOpeningFlow|\/api\/|\bdb\b|drizzle|letter-store/,
    );
  }
}

/** Every source file reachable from `entry` by static or dynamic import. */
function importGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of specifiersOf(file)) {
      const target = resolveSpecifier(file, specifier);
      if (target !== null) queue.push(target);
    }
  }
  return seen;
}

// R10.1 (spec 09 B1): the call to action links to /seal, whatever the settings
// are. The filled one comes first.

/** The text of one anchor, found by its exact href. */
function anchorText(html: string, href: string): string | null {
  const escaped = href.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const match = new RegExp(`<a[^>]*href="${escaped}"[^>]*>(.*?)</a>`, "s").exec(
    html,
  );
  return match === null ? null : match[1].replace(/<[^>]+>/g, "").trim();
}

describe("home page call-to-action text and target (R10.1)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([[""], ["localhost"]])("shows the /seal one, filled once, with RP_ID=%j", (rpId) => {
    vi.stubEnv("RP_ID", rpId);
    const html = decode(render());
    expect(anchorText(html, "/seal")).toBe(HOME_COPY.write);
    expect(html.match(/\sdata-primary/g)).toHaveLength(1);
  });
});
