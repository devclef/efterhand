// Home (spec 23, Requirements 1, 2 and 5, in the look of spec 22). There is no DOM in
// the tests, so they read the HTML the server sends and the stylesheet.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BRAND_COPY } from "@/components/brand/copy";
import { collectStrings, toneProblems } from "@/components/copy-tone";
import { LETTERS_HREF, LETTERS_PAGE_BUILT, OPEN_LETTER_HREF } from "@/components/letters/routes";

import { HOME_COPY } from "./copy";
import { HomeScreen } from "./HomeScreen";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");
const css = read("src/components/home/HomeScreen.module.css").replace(/\/\*[\s\S]*?\*\//g, "");

// React puts preload links for the pictures before the page.
const html = renderToStaticMarkup(<HomeScreen />).replace(/^(?:<link\b[^>]*>)+/, "");
const tags = (name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
const attribute = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const text = (part: string) =>
  part.replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(([link]) => [
  text(link),
  attribute(link, "href"),
]);

describe("Home copy", () => {
  it("has the exact words of design.md", () => {
    expect(HOME_COPY).toEqual({
      wordmark: "Efterhand",
      note: "From the Swedish “i efterhand”: in hindsight",
      headline: ["Read what you believed,", "in hindsight."],
      text: "Write a letter to yourself about what is true today. Seal it, and open it on a date you choose, once you know how things went.",
      write: "Write a letter",
      facts: "Sealed for at least 3 months. No account. We cannot read it.",
      tagline: ["Memory drifts with time.", "A sealed letter doesn't."],
      header: { navLabel: "Pages", letters: "Your letters", open: "Open a letter" },
      footer: {
        navLabel: "About Efterhand",
        how: "How it is sealed",
        source: "Source code",
        licence: "MIT licence",
      },
    });
    expect(HOME_COPY.tagline.join(" ")).toBe(BRAND_COPY.tagline);
  });

  it("passes the tone check", () => {
    const strings = collectStrings(HOME_COPY);
    expect(strings).toHaveLength(16);
    expect(strings.flatMap(toneProblems)).toEqual([]);
  });

  it("never says real letter or demo, in words or in markup", () => {
    expect(html).not.toMatch(/real letter|demo/i);
  });

  it("names the licence in the LICENSE file", () => {
    expect(read("LICENSE")).toMatch(/^MIT License\n/);
    expect(text(/<footer[\s\S]*<\/footer>/.exec(html)?.[0] ?? "")).toContain("MIT licence");
  });
});

describe("Home markup", () => {
  it("is a new-look page called home, not marked as fitting one screen", () => {
    const page = tags("div")[0] ?? "";
    expect(html.startsWith(page)).toBe(true);
    expect(attribute(page, "data-look")).toBe("22");
    expect(attribute(page, "data-screen")).toBe("home");
    expect(html).not.toContain("data-fits");
  });

  it("has one h1, in two lines", () => {
    expect(tags("h1")).toHaveLength(1);
    const h1 = /<h1[\s\S]*<\/h1>/.exec(html)?.[0] ?? "";
    expect(text(h1)).toBe("Read what you believed, in hindsight.");
    expect(h1.split(/<br\/?>/).map((line) => text(line).trim())).toEqual(HOME_COPY.headline);
    // One block: sibling blocks would overlap at this line height.
    expect(h1).not.toMatch(/<(?:span|div)/);
  });

  it("closes with the tagline, once, as the last h2 with a line for each sentence", () => {
    const h2s = html.match(/<h2\b[\s\S]*?<\/h2>/g) ?? [];
    const last = h2s.at(-1) ?? "";
    expect(text(last)).toBe(BRAND_COPY.tagline);
    expect(last.split(/<br\/?>/).map((line) => text(line).trim())).toEqual(HOME_COPY.tagline);
    expect(text(html).split(BRAND_COPY.tagline)).toHaveLength(2);
    expect(html.indexOf("<h1")).toBeLessThan(html.indexOf("<h2"));
  });

  it("puts the wax, h1, text, button and facts in that order", () => {
    const parts = ["<img", "<h1", `>${HOME_COPY.text}</p>`, "data-primary", `>${HOME_COPY.facts}</p>`, "<h2"];
    const at = parts.map((part) => html.indexOf(part));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("has one filled button, and an outlined one to the same place at the end", () => {
    const primary = html.match(/<[^>]*\sdata-primary[^>]*>/g) ?? [];
    expect(primary).toHaveLength(1);
    const seal = tags("a").filter((link) => attribute(link, "href") === "/seal");
    expect(seal).toHaveLength(2);
    expect(seal[0]).toBe(primary[0]);
    expect(attribute(seal[0] ?? "", "class")).toContain("filled");
    expect(attribute(seal[1] ?? "", "class")).toContain("outlined");
    expect(html.indexOf("<h2")).toBeLessThan(html.lastIndexOf('href="/seal"'));
  });

  it("links to finished pages only", () => {
    expect(LETTERS_PAGE_BUILT).toBe(true);
    expect(html).toContain('<nav aria-label="Pages"');
    expect(links).toEqual([
      ["Efterhand", "/"],
      ["Your letters", LETTERS_HREF],
      ["Open a letter", OPEN_LETTER_HREF],
      ["Write a letter", "/seal"],
      ["Write a letter", "/seal"],
      ["How it is sealed", "/how-it-is-sealed"],
      ["Source code", "https://github.com/devclef/efterhand"],
    ]);
  });
});

describe("Home header note", () => {
  it("follows the wordmark directly", () => {
    const header = /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? "";
    expect(header).toMatch(
      /^<header[^>]*><a [^>]*>Efterhand<\/a><p [^>]*>From the Swedish “i efterhand”: in hindsight<\/p><nav /,
    );
  });

  it("may fill the header, so it wraps to its own row under the wordmark", () => {
    // globals.css limits every p, which would leave room for it beside the links.
    expect(css).toMatch(/\.top p \{\s*max-width: none;\s*\}/);
    expect(html).toMatch(/<div class="[^"]*top[^"]*"><header/);
  });

  it("is passed by no other file", () => {
    const headers = ["src/app", "src/components"]
      .flatMap((dir) =>
        readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).map(
          (path) => `${dir}/${path.split(sep).join("/")}`,
        ),
      )
      .filter((path) => path.endsWith(".tsx") && !path.endsWith(".test.tsx"))
      .map((path) => ({ path, uses: headerTags(read(path)) }))
      .filter(({ uses }) => uses.length > 0);
    // Guard against a search that finds nothing.
    expect(headers.length).toBeGreaterThan(5);
    // A spread could carry a note past this search.
    const passing = headers.filter(({ uses }) =>
      uses.some((use) => /\snote(?=[\s=/>])|\{\s*\.\.\./.test(use)),
    );
    expect(passing.map(({ path }) => path)).toEqual(["src/components/home/HomeScreen.tsx"]);
  });
});

/** Each `<Header ...>` tag in the source, up to its own `>`, past any braces. */
function headerTags(source: string): string[] {
  return [...source.matchAll(/<Header(?=[\s/>])/g)].map(({ index }) => {
    let depth = 0;
    let end = index;
    for (; end < source.length; end += 1) {
      if (source[end] === "{") depth += 1;
      if (source[end] === "}") depth -= 1;
      if (source[end] === ">" && depth === 0) break;
    }
    return source.slice(index, end + 1);
  });
}

describe("Home wax", () => {
  const images = tags("img");

  it("shows one sealed wax, the ready-made red picture", () => {
    const sealed = images.filter((image) => attribute(image, "data-wax") === "sealed");
    expect(sealed).toHaveLength(1);
    expect(attribute(sealed[0] ?? "", "src")).toBe("/wax/home-red.webp");
    expect(attribute(sealed[0] ?? "", "width")).toBe("640");
    expect(attribute(sealed[0] ?? "", "height")).toBe("640");
    // On the first screen, so it is not lazy.
    expect(attribute(sealed[0] ?? "", "loading")).toBeUndefined();
  });

  it("shows only pictures that exist, all decorative", () => {
    for (const image of images) {
      expect(attribute(image, "alt")).toBe("");
      expect(existsSync(join(root, "public", attribute(image, "src") ?? "missing"))).toBe(true);
    }
  });

  it("draws nothing in the browser", () => {
    expect(html).not.toContain("<canvas");
    const source = read("src/components/home/HomeScreen.tsx");
    expect(source).not.toMatch(/["']use client["']/);
    expect(source).not.toMatch(/from ["'][^"']*\/wax\//);
  });
});

describe("Home styles", () => {
  const [phone = "", desktop = ""] = css.split(/@media \(min-width: 720px\)/);
  /** The body of the rule for exactly this selector. */
  const rule = (sheet: string, selector: string) =>
    new RegExp(`(?:^|[}{])\\s*${selector.replace(/[.+*]/g, "\\$&")} \\{([^}]*)\\}`).exec(sheet)?.[1] ?? "";

  it("reserves the box of the wax before it loads", () => {
    expect(rule(phone, ".wax")).toMatch(/width: 180px;\s*height: auto;[^}]*aspect-ratio: 1;/);
    expect(rule(phone, ".wax")).toContain("flex: none;");
    expect(rule(desktop, ".wax")).toContain("width: 230px;");
  });

  it("spaces the sections and their parts, with a rule between sections", () => {
    expect(rule(phone, ".section")).toContain("padding-block: 48px;");
    expect(rule(desktop, ".section")).toContain("padding-block: 72px;");
    expect(rule(phone, ".section + .section")).toContain("border-top: 1px solid var(--line);");
    // 28 px above the wax at every width, and 22 + 6 px below it.
    expect(rule(phone, ".hero")).toContain("padding-top: 28px;");
    expect(rule(desktop, ".hero")).toContain("padding-top: 28px;");
    expect(rule(phone, ".centred")).toContain("gap: 22px;");
    expect(rule(phone, ".wax")).toContain("margin-bottom: 6px;");
    expect(rule(phone, ".centred > *")).toContain("max-width: min(640px, 100%);");
  });

  it("breaks the h1 only from 720 px", () => {
    expect(rule(phone, ".headline br")).toContain("display: none;");
    expect(rule(desktop, ".headline br")).toContain("display: inline;");
  });

  it("moves nothing", () => {
    expect(css).not.toMatch(/animation|transition|transform|@keyframes/);
  });

  it("takes every colour from the new-look tokens", () => {
    const tokens = /\[data-look="22"\] \{([^}]*)\}/.exec(read("src/app/globals.css"))?.[1] ?? "";
    const used = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1] ?? "");
    for (const token of used) {
      expect(tokens).toContain(`${token}:`);
    }
    const colours = [...css.matchAll(/(?:^|[\s;{])(?:color|background|border|fill|stroke|box-shadow|outline)[\w-]*:\s*([^;]+);/g)];
    expect(colours.map((match) => match[1])).toEqual([
      "1px solid var(--line)",
      "var(--ink)",
      "var(--muted)",
      "var(--muted)",
      "var(--ink)",
    ]);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|(?:rgb|hsl|hwb|lab|lch|color)a?\(|--wax/i);
  });

  it("sets the headline as in design.md and no text under 16 px", () => {
    const headline = rule(phone, ".headline");
    for (const line of [
      "font-size: clamp(34px, 4.7vw, 60px);",
      "font-weight: 500;",
      "line-height: 1.02;",
      "letter-spacing: -0.035em;",
      // Balanced, so a phone breaks it as in the picture.
      "text-wrap: balance;",
    ]) {
      expect(headline).toContain(line);
    }
    const tagline = rule(phone, ".tagline");
    for (const line of ["font-weight: 500;", "line-height: 1.05;", "letter-spacing: -0.035em;"]) {
      expect(tagline).toContain(line);
    }
    // 19 px text, 16 px facts, and a 30 or 44 px tagline. The shell guards its
    // own text sizes and targets.
    const sizes = (sheet: string) =>
      [...sheet.matchAll(/font-size:\s*([^;]+);/g)].map((match) => match[1]);
    expect(sizes(phone)).toEqual(["clamp(34px, 4.7vw, 60px)", "1.1875rem", "1rem", "1.875rem"]);
    expect(sizes(desktop)).toEqual(["2.75rem"]);
  });
});
