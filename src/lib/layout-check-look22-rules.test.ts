// Spec 22 layout rules S22-N1 to S22-N8 (tools/qa/layout-rules-22.mjs, GitHub issue #118).
//
// Each rule has one good and one bad fixture page in src/test/fixtures/layout-22/. The pages are
// served from a fake origin through page.route, with /fonts/ mapped to src/app/fonts, and read in
// headless Chromium at 390x844 and 1440x900. Each rule must pass its good page at both sizes and
// fail its bad page at 390x844. Every good page must also pass every rule, so a good page never
// passes one rule by breaking another.
//
// The app-*.html pages are shaped like the app: data-look="22" on a div inside a body set in another
// font, with the shell's CSS. They run at both sizes.
//
// Without a Chromium binary ($CHROMIUM_PATH, else /usr/bin/chromium) the browser tests are skipped.
// That is decided once, below, before any test runs.
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  S22_LEVEL,
  S22_N1_NARROW_PX,
  S22_RULE_IDS,
  S22_SIZES,
  checkS22,
  checkS22Rule,
  isLook22,
} from "../../tools/qa/layout-rules-22.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const FIXTURES = join(REPO, "src/test/fixtures/layout-22");
const FONTS = join(REPO, "src/app/fonts");
const ORIGIN = "http://layout-22.fixture.test";

const CHROMIUM =
  process.env.CHROMIUM_PATH ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : null);
const HAS_CHROMIUM = CHROMIUM !== null && existsSync(CHROMIUM);

// A cold Chromium start on a CI runner can take far longer than Vitest's 10 s hook default, so the
// launch and close hooks get their own limit. Each test reuses the one browser and gets its own limit
// too. vitest.config.ts keeps its defaults.
const BROWSER_HOOK_TIMEOUT_MS = 120_000;
const BROWSER_TEST_TIMEOUT_MS = 30_000;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
};

type Failure = { id: string; level: string; message: string };

function fileFor(pathname: string): string | null {
  const inFonts = pathname.startsWith("/fonts/");
  const root = inFonts ? FONTS : FIXTURES;
  const rel = normalize(inFonts ? pathname.slice("/fonts/".length) : pathname.slice(1));
  if (rel.startsWith("..")) return null;
  const file = join(root, rel);
  return existsSync(file) ? file : null;
}

function fixtureName(id: string, kind: "good" | "bad"): string {
  return `${id.replace("S22-", "").toLowerCase()}-${kind}.html`;
}

describe("S22 rule list and isLook22", () => {
  it("names eight rules with the S22- prefix, every one a blocker", () => {
    expect(S22_RULE_IDS).toEqual(["S22-N1", "S22-N2", "S22-N3", "S22-N4", "S22-N5", "S22-N6", "S22-N7", "S22-N8"]);
    expect(S22_LEVEL).toBe("blocker");
    expect(S22_SIZES).toEqual(["1440x900", "390x844"]);
    expect(S22_N1_NARROW_PX).toBe(320);
  });

  it("has a good and a bad fixture page for every rule", () => {
    for (const id of S22_RULE_IDS) {
      for (const kind of ["good", "bad"] as const) {
        const html = readFileSync(join(FIXTURES, fixtureName(id, kind)), "utf8");
        expect(html).toContain('data-look="22"');
      }
    }
  });

  const el = (attrs: Record<string, string>, parent: unknown = null, child: unknown = null) => ({
    getAttribute: (name: string) => attrs[name] ?? null,
    closest: () => parent,
    querySelector: () => child,
  });

  it("reads data-look=22 on the root, an ancestor or a descendant", () => {
    expect(isLook22(el({ "data-look": "22" }))).toBe(true);
    expect(isLook22(el({}, {}))).toBe(true);
    expect(isLook22(el({}, null, {}))).toBe(true);
  });

  it("is false for the old look, another value and no root", () => {
    expect(isLook22(el({}))).toBe(false);
    expect(isLook22(el({ "data-look": "21" }))).toBe(false);
    expect(isLook22(null)).toBe(false);
    expect(isLook22(undefined)).toBe(false);
  });
});

describe("the app-n6-letter pages", () => {
  // When this fails, LetterScreen.module.css has changed: bring app-letter.css up to date with it.
  it.each([
    ["LetterScreen.module.css", join(REPO, "src/components/write/LetterScreen.module.css")],
    ["app-letter.css", join(FIXTURES, "app-letter.css")],
  ])("%s draws the name and the letter with no border and no fill", (_name, file) => {
    const rule = /^\.name,\s*\.letter\s*\{([^}]*)\}/m.exec(readFileSync(file, "utf8"))?.[1] ?? "";
    const declarations = rule.split(";").map((d) => d.trim());
    expect(declarations).toContain("border: 0");
    expect(declarations).toContain("background: none");
  });
});

describe.skipIf(!HAS_CHROMIUM)("S22 rules on the fixture pages", { timeout: BROWSER_TEST_TIMEOUT_MS }, () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: CHROMIUM ?? undefined, headless: true });
  }, BROWSER_HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await browser?.close();
  }, BROWSER_HOOK_TIMEOUT_MS);

  async function open(name: string, size: string): Promise<Page> {
    const [width, height] = size.split("x").map(Number);
    const page = await browser.newPage({ viewport: { width, height } });
    await page.route(`${ORIGIN}/**`, async (route) => {
      const file = fileFor(new URL(route.request().url()).pathname);
      if (!file) return route.fulfill({ status: 404, body: "not found" });
      return route.fulfill({
        status: 200,
        contentType: TYPES[extname(file)] ?? "application/octet-stream",
        body: readFileSync(file),
      });
    });
    await page.goto(`${ORIGIN}/${name}`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    return page;
  }

  async function failuresOf(name: string, size: string, id?: string): Promise<Failure[]> {
    const page = await open(name, size);
    try {
      return (id ? await checkS22Rule(page, id) : await checkS22(page)) as Failure[];
    } finally {
      await page.close();
    }
  }

  it("reads data-look=22 from a loaded page", async () => {
    const page = await open("n1-good.html", "390x844");
    try {
      expect(await page.evaluate(isLook22)).toBe(true);
    } finally {
      await page.close();
    }
  });

  for (const id of S22_RULE_IDS) {
    describe(id, () => {
      for (const size of S22_SIZES) {
        it(`passes its good page at ${size}`, async () => {
          expect(await failuresOf(fixtureName(id, "good"), size, id)).toEqual([]);
        });
      }

      it("fails its bad page at 390x844, as a blocker", async () => {
        const failures = await failuresOf(fixtureName(id, "bad"), "390x844", id);
        expect(failures.length).toBeGreaterThan(0);
        for (const f of failures) {
          expect(f.id).toBe(id);
          expect(f.level).toBe("blocker");
          expect(f.message).not.toBe("");
        }
      });

      it("passes every rule on its good page", async () => {
        expect(await failuresOf(fixtureName(id, "good"), "390x844")).toEqual([]);
      });
    });
  }

  it("S22-N1 fails the bad page only at 320 px, and puts the size back", async () => {
    const page = await open("n1-bad.html", "390x844");
    try {
      const failures = await checkS22Rule(page, "S22-N1");
      expect(failures).toHaveLength(1);
      expect(failures[0].message).toContain("320x844");
      expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    } finally {
      await page.close();
    }
  });

  it("S22-N2 reports both the h1 count and the [data-primary] count", async () => {
    const messages = (await failuresOf("n2-bad.html", "390x844", "S22-N2")).map((f) => f.message);
    expect(messages).toEqual([
      "2 h1 headings, need exactly 1",
      "2 [data-primary] buttons, need at most 1",
    ]);
  });

  it("S22-N4 names the short field, link and button", async () => {
    const messages = (await failuresOf("n4-bad.html", "390x844", "S22-N4")).map((f) => f.message);
    expect(messages.some((m) => m.startsWith("button") && m.includes("Remove"))).toBe(true);
    expect(messages.some((m) => m.startsWith("link") && m.includes("Leave"))).toBe(true);
    expect(messages.some((m) => m.startsWith("field"))).toBe(true);
  });

  it("S22-N5 finds both the cut text and the overlap", async () => {
    const messages = (await failuresOf("n5-bad.html", "390x844", "S22-N5")).map((f) => f.message);
    expect(messages.some((m) => m.includes("cuts its text"))).toBe(true);
    expect(messages.some((m) => m.includes("overlaps text"))).toBe(true);
  });

  it("S22-N6 finds both the faint text and the faint field border", async () => {
    const messages = (await failuresOf("n6-bad.html", "390x844", "S22-N6")).map((f) => f.message);
    expect(messages.some((m) => m.startsWith("text"))).toBe(true);
    expect(messages.some((m) => m.startsWith("field") && m.includes("border"))).toBe(true);
  });

  it.each(["top", "right", "bottom", "left"])("S22-N6 measures a field whose only border is at the %s", async (side) => {
    const page = await open("app-n6-letter-good.html", "390x844");
    const draw = (colour: string) =>
      page.evaluate(
        ([s, c]) => document.querySelector<HTMLElement>(".name")!.style.setProperty(`border-${s}`, `1px solid ${c}`),
        [side, colour],
      );
    try {
      await draw("#36383c");
      const messages = ((await checkS22Rule(page, "S22-N6")) as Failure[]).map((f) => f.message);
      expect(messages).toEqual([expect.stringContaining('field input "letter-name" border #36383c')]);
      await draw("#74787f");
      expect(await checkS22Rule(page, "S22-N6")).toEqual([]);
      await draw("transparent");
      expect(await checkS22Rule(page, "S22-N6")).toEqual([]);
    } finally {
      await page.close();
    }
  });

  it("S22-N7 finds the ghost, the pit, the soil canvas, the serif and the orange", async () => {
    const messages = (await failuresOf("n7-bad.html", "390x844", "S22-N7")).map((f) => f.message);
    for (const part of ["[data-ghost]", "[data-ghost-pit]", "[data-soil-canvas]", "serif", "old accent"]) {
      expect(messages.some((m) => m.includes(part))).toBe(true);
    }
  });

  it("S22-N8 finds the wrong font and the missing Geist face", async () => {
    const messages = (await failuresOf("n8-bad.html", "390x844", "S22-N8")).map((f) => f.message);
    expect(messages.some((m) => m.startsWith('[data-look="22"] root font is Arial'))).toBe(true);
    expect(messages).toContain("document.fonts reports no Geist face loaded");
  });

  describe.each(S22_SIZES)("app-shaped pages at %s", (size) => {
    it.each(["app-n8-good", "app-n5-hidden-label-good", "app-n5-sticky-good", "app-n5-picture-good", "app-n5-clamp-good", "app-n6-letter-good"])(
      "passes every rule on %s",
      async (name) => {
        expect(await failuresOf(`${name}.html`, size)).toEqual([]);
      },
    );

    it("S22-N8 fails a root that is not in Geist, though all its text is", async () => {
      expect(await failuresOf("app-n8-bad.html", size)).toEqual([
        { id: "S22-N8", level: "blocker", message: '[data-look="22"] root font is Arial, need Geist' },
      ]);
    });

    it("S22-N5 fails an overlap inside a stuck bar, and only that", async () => {
      const messages = (await failuresOf("app-n5-sticky-bad.html", size)).map((f) => f.message);
      expect(messages).toEqual(['text span "Letter / Questions / Seal" overlaps text span "Seal comes last"']);
    });

    it("S22-N5 fails a line under a bar that is not stuck", async () => {
      const messages = (await failuresOf("app-n5-flow-bar-bad.html", size)).map((f) => f.message);
      expect(messages).toContain('text p "This line lies under the bar." overlaps text span "Letter / Questions / Seal"');
    });

    it("S22-N5 fails text cut at the side and at the bottom", async () => {
      const messages = (await failuresOf("app-n5-cut-bad.html", size)).map((f) => f.message);
      expect(messages.filter((m) => m.startsWith('p "This sentence runs') && m.includes("cuts its text sideways"))).toHaveLength(1);
      expect(messages.filter((m) => m.startsWith('p "This sentence has') && m.includes("cuts its text at the bottom"))).toHaveLength(1);
    });

    it("has clamped names of more than two lines, and leaves the page as it was", async () => {
      const page = await open("app-n5-clamp-good.html", size);
      const read = () =>
        page.evaluate(() => {
          const names = [...document.querySelectorAll<HTMLElement>(".name")].slice(0, 3);
          const lines = names.map((name) => {
            const lineHeight = parseFloat(getComputedStyle(name).lineHeight);
            return { text: Math.round(name.scrollHeight / lineHeight), shown: Math.round(name.clientHeight / lineHeight) };
          });
          return { lines, html: document.documentElement.outerHTML };
        });
      try {
        const before = await read();
        expect(before.lines).toHaveLength(3);
        for (const { text, shown } of before.lines) {
          expect(text).toBeGreaterThan(2);
          expect(shown).toBe(2);
        }
        expect(await checkS22Rule(page, "S22-N5")).toEqual([]);
        expect(await read()).toEqual(before);
      } finally {
        await page.close();
      }
    });

    it("S22-N5 fails a clamped name cut inside its two lines, and a cut with no clamp", async () => {
      const messages = (await failuresOf("app-n5-clamp-bad.html", size)).map((f) => f.message);
      expect(messages).toEqual([
        expect.stringMatching(/^p "The autumn I packed .* cuts its text at the bottom/),
        expect.stringMatching(/^p "What I believed about .* cuts its text at the bottom/),
      ]);
    });

    // Each change leaves -webkit-line-clamp: 2 on the first name. With flow-root the computed style is
    // also the same as a working clamp's. A taller box paints the lines after the clamp.
    it.each([
      ["a clamp on a flow-root box", { display: "flow-root", height: "51px" }, "at the bottom"],
      ["a clamp on a box that is not vertical", { "-webkit-box-orient": "horizontal", height: "51px" }, "at the bottom"],
      ["part of a third line showing in the padding", { "padding-bottom": "12px" }, "at the bottom"],
      ["an allowed line that runs out sideways", { "white-space": "nowrap" }, "sideways"],
    ])("S22-N5 fails %s", async (_what, styles, where) => {
      const page = await open("app-n5-clamp-good.html", size);
      try {
        await page.evaluate((all) => {
          const name = document.querySelector<HTMLElement>(".name")!;
          for (const [property, value] of Object.entries(all)) name.style.setProperty(property, value as string);
        }, styles);
        const messages = ((await checkS22Rule(page, "S22-N5")) as Failure[]).map((f) => f.message);
        expect(messages.filter((m) => m.startsWith('p "The autumn I packed') && m.includes(`cuts its text ${where}`))).toHaveLength(1);
      } finally {
        await page.close();
      }
    });

    it("S22-N6 fails a faint border, and a faint fill with no border, and only those", async () => {
      const messages = (await failuresOf("app-n6-letter-bad.html", size)).map((f) => f.message);
      expect(messages).toEqual([
        expect.stringMatching(/^field input "letter-name" border #36383c on #17181a is /),
        expect.stringMatching(/^field textarea "Letter" fill #222427 on #17181a is /),
      ]);
    });

    it("has a bar that is stuck over the text areas, and leaves the page as it was", async () => {
      const page = await open("app-n5-sticky-good.html", size);
      const read = () =>
        page.evaluate(() => {
          const bar = document.querySelector(".bar")!;
          const covered = [...document.querySelectorAll("textarea")].some(
            (t) => t.getBoundingClientRect().bottom > bar.getBoundingClientRect().top,
          );
          return { covered, top: bar.getBoundingClientRect().top, scrollY, html: document.documentElement.outerHTML };
        });
      try {
        const before = await read();
        expect(before.covered).toBe(true);
        await checkS22Rule(page, "S22-N5");
        expect(await read()).toEqual(before);

        // As useAboveKeyboard lifts it. The page's CSP allows no style attribute set as text.
        await page.evaluate(() => document.querySelector<HTMLElement>(".bar")!.style.setProperty("--page-keyboard", "40px"));
        const lifted = await read();
        expect(lifted.top).toBe(before.top - 40);
        expect(await checkS22Rule(page, "S22-N5")).toEqual([]);
        expect(await read()).toEqual(lifted);
      } finally {
        await page.close();
      }
    });
  });
});
