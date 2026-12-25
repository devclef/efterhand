// Home (spec 23, Requirements 1 to 5, in the look of spec 22). There is no DOM in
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
      gap: {
        heading: "Before you read it, you say what you remember.",
        question: "Why am I taking this job?",
        rememberedLabel: "You remembered",
        remembered: "For the money, mostly.",
        wroteLabel: "You wrote",
        wrote: "To find out if I can lead a team.",
        note: "An example, opened after a year. Efterhand shows you both answers and adds nothing.",
      },
      how: {
        heading: "How it works",
        steps: [
          {
            heading: "1. Write and seal",
            text: "Write what you believe, and answer up to three questions for later. Pick a date at least 3 months away.",
          },
          {
            heading: "2. Let time pass",
            text: "Nobody can open the letter early, not even you. It is encrypted, so we cannot read it.",
          },
          {
            heading: "3. Remember, then read",
            text: "Say what you think you answered. Then the seal breaks, and you see both.",
          },
        ],
      },
      why: {
        heading: "Why seal a belief?",
        text: "Once you know how something went, it is hard to recall what you thought before. A sealed letter keeps the thought as it was, so you can meet it again.",
        things: [
          "A decision you are about to make",
          "What you hope this year holds",
          "What worries you at work",
          "How things are with your family",
        ],
      },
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
    expect(strings).toHaveLength(36);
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

  it("has an h2 for each section, in order, and h3 only under How it works", () => {
    const headings = [...html.matchAll(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/g)].map((match) => [
      match[1],
      text(match[2] ?? ""),
    ]);
    expect(headings).toEqual([
      ["h1", "Read what you believed, in hindsight."],
      ["h2", "Before you read it, you say what you remember."],
      ["h2", "How it works"],
      ["h3", "1. Write and seal"],
      ["h3", "2. Let time pass"],
      ["h3", "3. Remember, then read"],
      ["h2", "Why seal a belief?"],
      ["h2", BRAND_COPY.tagline],
    ]);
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

const sections = html.match(/<section\b[\s\S]*?<\/section>/g) ?? [];
const sectionWith = (heading: string) =>
  sections.find((section) => section.includes(`>${heading}</h2>`)) ?? "";

describe("Home gap", () => {
  const { gap } = HOME_COPY;
  const section = sectionWith(gap.heading);

  it("reads in the order of the Reveal: remembered, the broken wax, wrote, then the note", () => {
    const parts = [
      `>${gap.heading}</h2>`,
      `>${gap.question}</p>`,
      `>${gap.rememberedLabel}</p>`,
      `>${gap.remembered}</p>`,
      'data-wax="broken"',
      `>${gap.wroteLabel}</p>`,
      `>${gap.wrote}</p>`,
      `>${gap.note}</p>`,
    ];
    const at = parts.map((part) => section.indexOf(part));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("gives both answers the same tag and class, and both labels too", () => {
    const tagOf = (words: string) =>
      (section.match(/<p\b[^>]*>[^<]*/g) ?? []).find((p) => p.endsWith(`>${words}`))?.slice(0, -words.length);
    expect(tagOf(gap.remembered)).toMatch(/^<p class="[^"]*answer[^"]*">$/);
    expect(tagOf(gap.wrote)).toBe(tagOf(gap.remembered));
    expect(tagOf(gap.rememberedLabel)).toMatch(/^<p class="[^"]*label[^"]*">$/);
    expect(tagOf(gap.wroteLabel)).toBe(tagOf(gap.rememberedLabel));
  });

  it("says that it is an example, adds no other word and links nowhere", () => {
    expect(text(section)).toBe(Object.values(gap).join(""));
    expect(text(section)).toContain("An example");
    expect(section).not.toMatch(/<(?:a|button)\b|\shref=/);
  });
});

describe("Home steps and reasons", () => {
  it("lists three steps, each a heading and its text, still a list to a screen reader", () => {
    const section = sectionWith(HOME_COPY.how.heading);
    expect(section).toMatch(/<ol role="list"/);
    const items = section.match(/<li\b[\s\S]*?<\/li>/g) ?? [];
    expect(items).toHaveLength(3);
    items.forEach((item, index) => {
      const step = HOME_COPY.how.steps[index];
      expect(item).toMatch(/^<li><h3 [^>]*>[^<]*<\/h3><p [^>]*>[^<]*<\/p><\/li>$/);
      expect(text(item)).toBe(`${step?.heading}${step?.text}`);
    });
  });

  it("gives the reason, then four things in plain text with no links", () => {
    const section = sectionWith(HOME_COPY.why.heading);
    expect(section.indexOf(`>${HOME_COPY.why.text}</p>`)).toBeGreaterThan(-1);
    expect(section.indexOf(`>${HOME_COPY.why.text}</p>`)).toBeLessThan(section.indexOf("<ul"));
    expect(section).toMatch(/<ul role="list"/);
    expect(section.match(/<li\b[\s\S]*?<\/li>/g)).toEqual(
      HOME_COPY.why.things.map((thing) => `<li>${thing}</li>`),
    );
    expect(section).not.toMatch(/<(?:a|button)\b|\shref=/);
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
    expect(css).toMatch(/\.top p \{\s*max-width: none;\s*margin-top: 0;\s*\}/);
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

/** The pixel size in the header of a WebP file, for its three formats. */
function webpSize(file: Buffer): { width: number; height: number } {
  expect(file.toString("latin1", 0, 4) + file.toString("latin1", 8, 12)).toBe("RIFFWEBP");
  const format = file.toString("latin1", 12, 16);
  if (format === "VP8X") {
    return { width: file.readUIntLE(24, 3) + 1, height: file.readUIntLE(27, 3) + 1 };
  }
  if (format === "VP8L") {
    const bits = file.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  expect(format).toBe("VP8 ");
  return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff };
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

  it("shows one broken wax, loaded late", () => {
    const broken = images.filter((image) => attribute(image, "data-wax") === "broken");
    expect(broken).toHaveLength(1);
    expect(images).toHaveLength(2);
    const [image = ""] = broken;
    expect(attribute(image, "src")).toBe("/wax/home-red-broken.webp");
    expect(attribute(image, "width")).toBe("760");
    expect(attribute(image, "height")).toBe("760");
    expect(attribute(image, "alt")).toBe("");
    expect(attribute(image, "loading")).toBe("lazy");
  });

  it("shows only pictures that exist, at their own size, all decorative", () => {
    for (const image of images) {
      expect(attribute(image, "alt")).toBe("");
      const path = join(root, "public", attribute(image, "src") ?? "missing");
      expect(existsSync(path), path).toBe(true);
      const { width, height } = webpSize(readFileSync(path));
      expect([attribute(image, "width"), attribute(image, "height")], path).toEqual([
        String(width),
        String(height),
      ]);
    }
  });

  it("leaves no home picture in public/wax that no source file uses", () => {
    const pictures = readdirSync(join(root, "public/wax")).filter((name) => /^home-.*\.webp$/.test(name));
    expect(pictures).toContain("home-red.webp");
    // Tests don't count: a picture that only a test names is unused.
    const sources = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
      .filter((path) => /\.(?:tsx?|css)$/.test(path) && !/\.test\.tsx?$/.test(path))
      .map((path) => readFileSync(join(root, "src", path), "utf8"));
    const unused = pictures.filter((name) => !sources.some((source) => source.includes(`/wax/${name}`)));
    expect(unused).toEqual([]);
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

  it("reserves the box of the broken wax and centres it", () => {
    expect(rule(phone, ".broken")).toMatch(
      /width: 100%;\s*max-width: 220px;\s*height: auto;\s*aspect-ratio: 1;/,
    );
    expect(rule(phone, ".broken")).toContain("justify-self: center;");
    expect(rule(desktop, ".broken")).toContain("max-width: 330px;");
  });

  it("has columns only from 720 px, and lets them shrink", () => {
    expect(phone).not.toMatch(/grid-template|column-count|grid-auto-flow/);
    expect(rule(phone, ".columns")).toMatch(/display: grid;\s*gap: 28px;/);
    expect(rule(phone, ".columns > *")).toContain("min-width: 0;");
    expect(desktop).toMatch(
      /\.exchange,\s*\.steps \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);\s*gap: 40px;\s*\}/,
    );
    expect(rule(desktop, ".why")).toMatch(
      /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);\s*gap: 64px;/,
    );
  });

  it("lines the answers up with the middle of the wax, left-aligned, over the whole column", () => {
    for (const line of ["align-items: center;", "width: 100%;", "max-width: none;", "text-align: left;"]) {
      expect(rule(phone, ".exchange")).toContain(line);
    }
    // It has the weight of .centred > *, so it has to come later to win.
    expect(css.indexOf(".exchange {")).toBeGreaterThan(css.indexOf(".centred > * {"));
  });

  it("hides the list markers, rules off the things and keeps the reason narrow", () => {
    expect(phone).toMatch(/\.steps,\s*\.things \{[^}]*list-style: none;/);
    expect(rule(phone, ".things li")).toContain("padding-block: 14px;");
    expect(rule(phone, ".things li + li")).toContain("border-top: 1px solid var(--line);");
    expect(rule(phone, ".reason")).toContain("max-width: 500px;");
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

  it("keeps the header note off the links, with their words 8 px lower in their boxes", () => {
    const shell = read("src/components/shell/Header.module.css");
    // What Home undoes. If the header changes, these three rules have to change too.
    expect(shell).toContain("margin: -8px 0 0;");
    expect(shell).toContain("padding-block: 20px 8px;");
    expect(rule(phone, ".top p")).toContain("margin-top: 0;");
    expect(rule(phone, ".top header")).toContain("padding-top: 12px;");
    // Centred in the box, so 16 px above moves the words down by half of it.
    expect(rule(phone, ".top a")).toContain("padding-top: 16px;");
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
      "1px solid var(--line)", // .section
      "var(--ink)", // .headline
      "var(--muted)", // .text
      "var(--muted)", // .facts
      "var(--ink)", // .heading
      "var(--muted)", // .label
      "var(--ink)", // .answer
      "var(--muted)", // .detail
      "var(--ink)", // .step
      "var(--ink)", // .things li
      "1px solid var(--line)", // .things li + li
      "var(--ink)", // .tagline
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
    // The shell guards its own text sizes and targets.
    const sizes = (sheet: string) =>
      [...sheet.matchAll(/font-size:\s*([^;]+);/g)].map((match) => match[1]);
    expect(sizes(phone)).toEqual([
      "clamp(34px, 4.7vw, 60px)", // .headline
      "1.1875rem", // .text, 19 px
      "1rem", // .facts
      "1.875rem", // .heading, 30 px
      "1rem", // .label
      "1.875rem", // .answer, 30 px
      "1.0625rem", // .detail, 17 px
      "1.3125rem", // .step, 21 px
      "1.3125rem", // .things li, 21 px
      "1.875rem", // .tagline, 30 px
    ]);
    // .heading 34, .answer 40 and .tagline 44 px.
    expect(sizes(desktop)).toEqual(["2.125rem", "2.5rem", "2.75rem"]);
  });

  it("sets the headings, the answers and the lists as in design.md", () => {
    const expected: [string, string[]][] = [
      [".heading", ["font-weight: 500;", "line-height: 1.12;", "letter-spacing: -0.035em;"]],
      [".answer", ["font-weight: 500;", "line-height: 1.1;", "letter-spacing: -0.03em;"]],
      [".step", ["font-weight: 500;"]],
      [".things li", ["font-weight: 400;"]],
    ];
    for (const [selector, lines] of expected) {
      for (const line of lines) expect(rule(phone, selector)).toContain(line);
    }
    expect(rule(desktop, ".heading")).toContain("line-height: 1.1;");
  });
});
