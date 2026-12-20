import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEMO_COPY } from "@/components/demo/copy";
import { SCENE_COPY } from "@/components/ceremony/scene/copy";
import { SceneShell, type SceneShellProps } from "@/components/ceremony/scene/SceneShell";

// Each card is a next/link, which reads the app router. The router is
// stubbed here.
const routerStub = vi.hoisted(() => ({
  prefetch: () => undefined,
  push: () => undefined,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerStub,
}));

/**
 * Markup tests for the Demo_Index page at `/demo` (R6.4, R6.5, R6.8). Rendered
 * with `renderToStaticMarkup` and `createElement`, with no DOM library and no
 * JSX, so the page's full output is a string we can scan.
 *
 * The page reads the frozen `PERSONAS` list from `@/lib/personas`. To drive
 * the list-length acceptance criteria (one card per entry in list order; an
 * empty list shows `indexEmpty` and no cards) without touching the real
 * committed list, `@/lib/personas` is mocked here. The page is re-imported
 * after each mock so it binds to that run's `PERSONAS` value.
 */

/** Two example personas, enough to prove "one card per entry, in order". */
const TWO_PERSONAS = [
  {
    key: "us-maya",
    display_name: "Maya",
    region: "United States",
    intro_line: "Maya, who works early shifts at a clinic, writes on a May Sunday about her commute, filling the tank and Saturday deliveries.",
    written_as_of: "2024-05-12",
    opens_at: "2024-11-05T00:00:00.000Z",
  },
  {
    key: "se-erik",
    display_name: "Erik",
    region: "Sweden",
    intro_line: "Erik writes about his week.",
    written_as_of: "2022-08-20",
    opens_at: "2022-09-11T00:00:00.000Z",
  },
] as const;

/** Mock `@/lib/personas` with a chosen list, then render the page fresh. */
async function renderWithPersonas(
  personas: ReadonlyArray<(typeof TWO_PERSONAS)[number]>,
): Promise<string> {
  vi.resetModules();
  vi.doMock("@/lib/personas", () => ({ PERSONAS: personas }));
  const { default: DemoIndexPage } = await import("./page");
  return renderToStaticMarkup(createElement(DemoIndexPage));
}

beforeEach(() => {
  vi.resetModules();
  vi.doUnmock("@/lib/personas");
});

describe("Demo_Index page markup", () => {
  it("shows the Demo label, heading and intro note", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    expect(html).toContain(DEMO_COPY.demoLabel);
    expect(html).toContain(SCENE_COPY.demoHeading);
    expect(html).toContain(DEMO_COPY.introNote);
  });

  it("shows the Demo chip in the Top_Bar, and exactly one Demo label on the page", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    const chipAt = html.indexOf('data-topbar-slot="chip"');
    expect(chipAt).toBeGreaterThanOrEqual(0);
    expect(html.slice(chipAt, chipAt + 200)).toContain(`>${SCENE_COPY.demoChip}<`);
    // The chip is inside the bar, before the page's main content.
    expect(chipAt).toBeLessThan(html.indexOf("<main"));
    const labels = html.split(`>${DEMO_COPY.demoLabel}<`).length - 1;
    expect(labels).toBe(1);
  });

  it("has no Demo chip on a page that opts out (demo={false}), such as /seal and /l/[id]", () => {
    const props: SceneShellProps = {
      variant: "plain",
      demo: false,
      children: createElement("p", null, "content"),
    };
    const html = renderToStaticMarkup(createElement(SceneShell, props));
    expect(html).not.toContain('data-topbar-slot="chip"');
    expect(html).not.toContain(`>${SCENE_COPY.demoChip}<`);
  });

  it("does not render the in-page DemoLabel element", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    expect(html).not.toContain("data-demo-label");
  });

  it("puts the label and intro note before the first card (R6.4, R6.5)", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    const labelAt = html.indexOf(DEMO_COPY.demoLabel);
    const introAt = html.indexOf(DEMO_COPY.introNote);
    const firstCardAt = html.indexOf(TWO_PERSONAS[0].display_name);
    expect(labelAt).toBeGreaterThanOrEqual(0);
    expect(introAt).toBeGreaterThanOrEqual(0);
    expect(firstCardAt).toBeGreaterThanOrEqual(0);
    expect(labelAt).toBeLessThan(firstCardAt);
    expect(introAt).toBeLessThan(firstCardAt);
  });

  it("renders exactly the Persona_List, one card per entry, in order", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    // One "Open the letter" link per persona.
    const sealLinks = html.match(new RegExp(DEMO_COPY.openLetter, "g"));
    expect(sealLinks).not.toBeNull();
    expect(sealLinks).toHaveLength(TWO_PERSONAS.length);

    // Each persona's link points at its own sealed letter.
    for (const persona of TWO_PERSONAS) {
      expect(html).toContain(`href="/demo/personas/${persona.key}"`);
      expect(html).toContain(persona.display_name);
      expect(html).toContain(persona.region);
    }

    // List order: the first persona appears before the second.
    expect(html.indexOf(TWO_PERSONAS[0].display_name)).toBeLessThan(
      html.indexOf(TWO_PERSONAS[1].display_name),
    );
  });

  it("puts the cards inside the index Scene's main, after the Top_Bar (R13.1)", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    const sceneAt = html.indexOf('data-ceremony="index"');
    const topBarAt = html.indexOf("data-topbar");
    const mainAt = html.indexOf("<main");
    const firstCardAt = html.indexOf(`href="/demo/personas/${TWO_PERSONAS[0].key}"`);
    const lastCardAt = html.indexOf(`href="/demo/personas/${TWO_PERSONAS[1].key}"`);
    expect(sceneAt).toBeGreaterThanOrEqual(0);
    expect(topBarAt).toBeGreaterThan(sceneAt);
    expect(mainAt).toBeGreaterThan(topBarAt);
    expect(firstCardAt).toBeGreaterThan(mainAt);
    expect(lastCardAt).toBeGreaterThan(mainAt);
  });

  it("names no public event on the index: each date is plain, with no event separator or source link", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    expect(html).not.toContain(" · ");
    expect(html).not.toContain("Date source");
    expect(html).not.toContain("election");
  });

  it("never shows 'Pick up the letter' on the index or on any card (R6.7)", async () => {
    const withCards = await renderWithPersonas(TWO_PERSONAS);
    expect(withCards).not.toContain("Pick up the letter");
    const empty = await renderWithPersonas([]);
    expect(empty).not.toContain("Pick up the letter");
  });

  it("marks the intro note as the dust ceiling, so dust stays below it on the index", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    const markerAt = html.indexOf("data-dust-ceiling");
    expect(markerAt).toBeGreaterThanOrEqual(0);
    expect(html.indexOf(DEMO_COPY.introNote)).toBeGreaterThan(markerAt);
    expect(html.indexOf(DEMO_COPY.introNote)).toBeLessThan(html.indexOf(TWO_PERSONAS[0].display_name));
  });

  it("does not render the empty-state text when the list is non-empty", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    expect(html).not.toContain(DEMO_COPY.indexEmpty);
  });

  it("never shows the old 'Break the seal' wording (R2)", async () => {
    const withCards = await renderWithPersonas(TWO_PERSONAS);
    expect(withCards).not.toContain("Break the seal");

    const empty = await renderWithPersonas([]);
    expect(empty).not.toContain("Break the seal");
  });

  it("shows the empty state on the desk with no envelopes (R6.8)", async () => {
    const html = await renderWithPersonas([]);
    expect(html).toContain(DEMO_COPY.indexEmpty);
    expect(html).toContain('data-ceremony="index"');
    // No persona cards: no "Open the letter" link appears.
    expect(html).not.toContain(DEMO_COPY.openLetter);
    expect(html).not.toContain('href="/demo/personas/');
  });
});

/**
 * D1.1: the /demo content starts on the wordmark's edge. SceneShell's `main`
 * applies the Top_Bar side padding, so the page's own rule must add none.
 * `--frame-pad-x` is not a token in this codebase; the Top_Bar uses
 * `calc(var(--frame-l) + var(--pad))`, which `.main` also uses.
 */
describe("Demo_Index side alignment (D1.1)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const pageCss = readFileSync(resolve(here, "page.module.css"), "utf8");
  const sceneCss = readFileSync(
    resolve(here, "../../components/ceremony/scene/scene.module.css"),
    "utf8",
  );

  it("the page rule adds no side padding and no centring offset", () => {
    const pageRule = /\.page\s*\{([^}]*)\}/.exec(pageCss)?.[1] ?? "";
    expect(pageRule).toMatch(/padding-inline:\s*0\s*;/);
    expect(pageRule).toMatch(/margin-inline:\s*0\s*;/);
    expect(pageRule).not.toMatch(/margin-inline:\s*auto/);
  });

  it("the scene main carries the Top_Bar side padding the page relies on", () => {
    const mainRule = /\.main\s*\{([^}]*)\}/.exec(sceneCss)?.[1] ?? "";
    expect(mainRule.replace(/\s+/g, " ")).toContain(
      "padding-inline: calc(var(--frame-l) + var(--pad));",
    );
  });
});

/**
 * D1.2: the live demo entry is the last card of the Persona_List, after every
 * persona card, with or without personas.
 */
describe("Demo_Index live entry card (D1.2)", () => {
  it("renders the live entry as the last li of the list, after the persona cards", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    const lastLiAt = html.lastIndexOf("<li");
    const lastCardAt = html.indexOf(
      `href="/demo/personas/${TWO_PERSONAS[1].key}"`,
    );
    expect(html.slice(lastLiAt)).toContain('data-live-entry-card=""');
    expect(html.slice(lastLiAt)).toContain('href="/demo/live"');
    expect(lastCardAt).toBeGreaterThanOrEqual(0);
    expect(lastCardAt).toBeLessThan(lastLiAt);
  });

  it("renders exactly one live entry card, and it is not a persona card", async () => {
    const html = await renderWithPersonas(TWO_PERSONAS);
    expect(html.match(/data-live-entry-card=""/g)).toHaveLength(1);
    expect(html.match(/href="\/demo\/live"/g)).toHaveLength(1);
    expect(html.match(/<li/g)).toHaveLength(TWO_PERSONAS.length + 1);
  });

  it("still shows the live entry card when the Persona_List is empty", async () => {
    const html = await renderWithPersonas([]);
    expect(html).toContain(DEMO_COPY.indexEmpty);
    expect(html).toContain('data-live-entry-card=""');
    expect(html).toContain('href="/demo/live"');
    expect(html.match(/<li/g)).toHaveLength(1);
  });
});
