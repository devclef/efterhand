// Feature: 09-demo-polish (landing ghost holds the envelope, A4 fix part 1)
//
// Render tests for LandingGhost. The ghost is the shared drawing with the
// hero envelope in its held slot, marked data-landing-ghost-holds, so the page
// shows exactly one landing seal.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LandingGhost } from "./LandingGhost";

const here = fileURLToPath(new URL(".", import.meta.url));

const html = renderToStaticMarkup(<LandingGhost />);

describe("LandingGhost holds the envelope", () => {
  it("carries data-landing-ghost-holds on the ghost root", () => {
    expect(html).toContain("data-landing-ghost-holds");
  });

  it("renders the held envelope inside the held slot", () => {
    const slot = html.indexOf("heldSlot");
    const seal = html.indexOf("data-landing-seal");
    expect(slot).toBeGreaterThan(-1);
    expect(seal).toBeGreaterThan(slot);
  });

  it("shows exactly one landing seal", () => {
    const seals = html.match(/data-landing-seal/g) ?? [];
    expect(seals).toHaveLength(1);
  });

  it("draws the turned envelope", () => {
    expect(html).toContain('data-envelope-state="turned"');
  });

  it("uses the landing ghost gradient id", () => {
    expect(html).toContain('id="ghost-body-landing"');
    expect(html).toContain('fill="url(#ghost-body-landing)"');
  });

  it("renders the shared Ghost drawing", () => {
    expect(html).toContain("data-ghost-pit");
    expect(html).toContain("data-ghost-rise");
  });

  it("has no script, canvas or image element", () => {
    expect(html).not.toMatch(/<script[\s>]/i);
    expect(html).not.toMatch(/<canvas[\s>]/i);
    expect(html).not.toMatch(/<img[\s>]/i);
  });
});

describe("LandingGhost source", () => {
  const source = readFileSync(join(here, "LandingGhost.tsx"), "utf8");

  it("is a server component with no client directive", () => {
    expect(source).not.toMatch(/["']use client["']/);
  });

  it("uses no persona ghost, eye follow or ceremony provider", () => {
    expect(source).not.toMatch(/PersonaGhost/);
    expect(source).not.toMatch(/eyes/);
    expect(source).not.toMatch(/ceremony\/(providers|context)/);
  });
});
