// Home (spec 22, Requirements 1.1 to 1.7 and 3.1 to 3.3). There is no DOM in
// the tests, so they read the HTML the server sends and the stylesheet.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BRAND_COPY } from "@/components/brand/copy";
import { collectStrings, toneProblems } from "@/components/copy-tone";
import { LETTERS_PAGE_BUILT, OPEN_LETTER_HREF } from "@/components/letters/routes";

import { HOME_COPY } from "./copy";
import { HomeScreen } from "./HomeScreen";
import styles from "./HomeScreen.module.css";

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
      headline: ["Memory drifts with time.", "A sealed letter doesn't."],
      text: "Seal what you believe today. When it opens, say what you remember before you read a word. No two seals are the same.",
      write: "Write a letter",
      header: { navLabel: "Pages", open: "Open a letter" },
      footer: {
        navLabel: "About Efterhand",
        how: "How it is sealed",
        source: "Source code",
        licence: "MIT licence",
      },
    });
    expect(HOME_COPY.headline.join(" ")).toBe(BRAND_COPY.tagline);
  });

  it("passes the tone check", () => {
    const strings = collectStrings(HOME_COPY);
    expect(strings).toHaveLength(11);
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

  it("has one h1, the tagline, with a line for each sentence", () => {
    expect(tags("h1")).toHaveLength(1);
    const h1 = /<h1[\s\S]*<\/h1>/.exec(html)?.[0] ?? "";
    expect(text(h1)).toBe(BRAND_COPY.tagline);
    expect(h1.split(/<br\/?>/).map((line) => text(line).trim())).toEqual(HOME_COPY.headline);
    // One block: sibling blocks would overlap at this line height.
    expect(h1).not.toMatch(/<(?:span|div)/);
  });

  it("shows the paragraph", () => {
    expect(html).toContain(`>${HOME_COPY.text}</p>`);
  });

  it("has one filled button, a link to /seal", () => {
    const primary = html.match(/<[^>]*\sdata-primary[^>]*>/g) ?? [];
    expect(primary).toHaveLength(1);
    expect(primary[0]).toMatch(/^<a\b/);
    expect(attribute(primary[0] ?? "", "href")).toBe("/seal");
  });

  // "Your letters" comes with its page.
  it("links to finished pages only", () => {
    expect(LETTERS_PAGE_BUILT).toBe(false);
    expect(html).not.toContain('href="/letters"');
    expect(html).not.toMatch(/Your letters|Show my letters/);
    expect(html).toContain('<nav aria-label="Pages"');
    expect(links).toEqual([
      ["Efterhand", "/"],
      ["Open a letter", OPEN_LETTER_HREF],
      ["Write a letter", "/seal"],
      ["How it is sealed", "/how-it-is-sealed"],
      ["Source code", "https://github.com/devclef/efterhand"],
    ]);
  });
});

describe("Home waxes", () => {
  const images = tags("img");

  it("shows five ready-made pictures in order, red in the middle", () => {
    expect(images.map((image) => attribute(image, "src"))).toEqual(
      ["green", "ochre", "red", "blue", "bone"].map((colour) => `/wax/home-${colour}.webp`),
    );
    for (const image of images) {
      expect(existsSync(join(root, "public", attribute(image, "src") ?? "missing"))).toBe(true);
    }
  });

  it("makes them decorative and gives each its size and hook", () => {
    for (const image of images) {
      expect(attribute(image, "alt")).toBe("");
      expect(attribute(image, "width")).toBe("640");
      expect(attribute(image, "height")).toBe("640");
      expect(attribute(image, "data-wax")).toBe("sealed");
    }
  });

  it("makes red the largest and the outer two the smallest", () => {
    const sizes = [styles.small, styles.medium, styles.large, styles.medium, styles.small];
    expect(sizes.every(Boolean)).toBe(true);
    expect(images.map((image) => attribute(image, "class")?.split(" ")[1])).toEqual(sizes);
  });

  it("lets a phone skip the two pictures it hides", () => {
    expect(images.map((image) => attribute(image, "loading"))).toEqual([
      "lazy",
      undefined,
      undefined,
      undefined,
      "lazy",
    ]);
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
  const width = (sheet: string, name: string) =>
    new RegExp(`\\.${name} \\{[^}]*?\\bwidth: ([\\d.]+)(px|%);`).exec(sheet)?.slice(1);

  it("reserves the box of every wax before it loads", () => {
    expect(phone).toMatch(/\.wax \{[^}]*flex: none;[^}]*height: auto;[^}]*aspect-ratio: 1;/);
    expect(phone).toMatch(/\.small \{\s*display: none;/);
    expect(desktop).toMatch(/\.small \{\s*display: block;/);
    expect(width(phone, "medium")).toEqual(["140", "px"]);
    expect(width(phone, "large")).toEqual(["204", "px"]);

    const [small, medium, large] = ["small", "medium", "large"].map((name) => {
      const [number, unit] = width(desktop, name) ?? [];
      expect(unit).toBe("%");
      return Number(number);
    }) as [number, number, number];
    expect(small).toBeLessThan(medium);
    expect(medium).toBeLessThan(large);
    expect(2 * small + 2 * medium + large).toBeLessThan(100);
  });

  it("puts the outer waxes on the screen edges on a phone", () => {
    // Half of the medium wax, past the page's own padding.
    expect(phone).toMatch(/\.waxes \{[^}]*margin: 64px calc\(-70px - var\(--page-pad\)\) 0;/);
    expect(read("src/components/shell/Page.module.css")).toMatch(/\.page \{[^}]*overflow-x: clip;/);
  });

  it("moves nothing", () => {
    expect(css).not.toMatch(/animation|transition|transform|@keyframes/);
  });

  it("takes every colour from the new-look tokens", () => {
    const tokens = /\[data-look="22"\] \{([^}]*)\}/.exec(read("src/app/globals.css"))?.[1] ?? "";
    const used = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1] ?? "");
    // --page-pad is the shell's own side padding, not a colour.
    for (const token of used.filter((name) => name !== "--page-pad")) {
      expect(tokens).toContain(`${token}:`);
    }
    const colours = [...css.matchAll(/(?:^|[\s;{])(?:color|background|border|fill|stroke|box-shadow|outline)[\w-]*:\s*([^;]+);/g)];
    expect(colours.map((match) => match[1])).toEqual(["var(--ink)", "var(--muted)"]);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|(?:rgb|hsl|hwb|lab|lch|color)a?\(|--wax/i);
  });

  it("sets the headline as in design.md and no text under 16 px", () => {
    const headline = /\.headline \{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const line of [
      "font-size: clamp(38px, 4.7vw, 60px);",
      "font-weight: 500;",
      "line-height: 1.02;",
      "letter-spacing: -0.035em;",
      // Balanced, so a phone breaks each sentence as in the picture.
      "text-wrap: balance;",
    ]) {
      expect(headline).toContain(line);
    }
    // 19 px for the paragraph. The shell guards its own text sizes and targets.
    expect([...css.matchAll(/font-size:\s*([^;]+);/g)].map((match) => match[1])).toEqual([
      "clamp(38px, 4.7vw, 60px)",
      "1.1875rem",
    ]);
  });
});
