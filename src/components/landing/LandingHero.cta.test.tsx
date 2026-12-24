// The landing hero has one call to action. It is the one Accent button, it links
// to /seal, and it shows whatever the server's settings are.

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LandingHero } from "./LandingHero";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("LandingHero always shows its one call to action", () => {
  it.each([
    ["", ""],
    ["", "localhost"],
    ["off", "localhost"],
    ["on", "localhost"],
  ])("REAL_SEALING %j, RP_ID %j", (realSealing, rpId) => {
    vi.stubEnv("REAL_SEALING", realSealing);
    vi.stubEnv("RP_ID", rpId);
    const html = renderToStaticMarkup(<LandingHero />);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('data-cta="primary"');
    expect(html).toContain('href="/seal"');
    expect(html.match(/class="[^"]*primary/g)).toHaveLength(1);
    expect(html).not.toMatch(/class="[^"]*accent/);
    expect(html).not.toContain('data-cta="secondary"');
    expect(html).not.toContain("/demo");
  });
});

describe("LandingHero call to action label colour (CT1)", () => {
  it("sets --on-accent on the hero rule, so the Scene's desk link colour cannot paint it white on orange", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const css = readFileSync(resolve(__dirname, "landing.module.css"), "utf8");
    const rule = /\.actions > \.cta \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/(^|\s|;)color:\s*var\(--on-accent\)/);
  });
});
