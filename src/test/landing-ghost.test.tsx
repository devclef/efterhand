import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// One persona is enough: the Accent link needs a first persona, and the Ghost
// does not depend on the persona list.
// page.tsx imports feature-flags.ts, which imports `server-only`.
vi.mock("server-only", () => ({}));

vi.mock("@/lib/personas", () => ({
  PERSONAS: [{ key: "us-maya", display_name: "Maya" }],
}));

import Home from "@/app/page";

describe("landing Ghost in the server HTML (R9.15)", () => {
  const html = renderToStaticMarkup(createElement(Home));

  it("renders one Ghost, the backdrop Ghost, and no hero Ghost", () => {
    expect(html.match(/data-ghost-pit/g)).toHaveLength(1);
    expect(html).not.toContain("data-hero-pit");
    expect(html).not.toContain("data-hero-ghost");
  });

  it("renders the Ghost inside the backdrop Ghost layer, before the hero headline", () => {
    const layerAt = html.indexOf("data-ghost-layer");
    const ghostAt = html.indexOf("data-ghost-pit");
    const headlineAt = html.indexOf("<h1");
    expect(layerAt).toBeGreaterThanOrEqual(0);
    expect(ghostAt).toBeGreaterThan(layerAt);
    expect(ghostAt).toBeLessThan(headlineAt);
  });

  it("uses the landing gradient id for the Ghost body", () => {
    expect(html).toContain('id="ghost-body-landing"');
    expect(html).not.toContain('id="ghost-body-hero"');
  });

  it("holds the HeroEnvelope inside the Ghost pit, marked data-landing-ghost-holds", () => {
    const pitAt = html.indexOf("data-ghost-pit");
    const pitEnd = html.indexOf("<h1");
    const pitMarkup = html.slice(pitAt, pitEnd);
    expect(pitMarkup).toContain("data-landing-ghost-holds");
    expect(pitMarkup).toContain("data-landing-seal");
    expect(pitMarkup).not.toContain('href="/demo"');
  });

  it("renders the landing seal twice in the markup, once held by the Ghost and once in the column", () => {
    // The column seal is hidden by CSS at 900 px and wider (landing.module.css),
    // and the Ghost layer is hidden below 900 px, so one seal shows at each width.
    expect(html.match(/data-landing-seal/g)).toHaveLength(2);
    expect(html.match(/data-landing-ghost-holds/g)).toHaveLength(1);
  });

  it("keeps the noscript rule that settles the Ghost", () => {
    const noscript = /<noscript>(.*?)<\/noscript>/s.exec(html)?.[1] ?? "";
    expect(noscript).toContain("[data-ghost-rise],[data-ghost-bob]{animation:none}");
  });

  it("places the Accent link inside the landing column, after the Ghost", () => {
    const columnAt = html.indexOf("data-landing-column");
    const pitAt = html.indexOf("data-ghost-pit");
    const linkAt = html.indexOf('href="/demo"');
    expect(columnAt).toBeGreaterThanOrEqual(0);
    expect(linkAt).toBeGreaterThan(columnAt);
    expect(linkAt).toBeGreaterThan(pitAt);
  });
});
