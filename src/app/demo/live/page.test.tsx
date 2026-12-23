import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LIVE_COPY } from "@/components/live/copy";
import pageShell from "@/components/ui/PageShell.module.css";
import sceneStyles from "@/components/ceremony/scene/scene.module.css";
import { SCENE_COPY } from "@/components/ceremony/scene/copy";

const pageShellClass = pageShell.shell;
const sceneClass = sceneStyles.scene;

/**
 * Markup tests for `/demo/live` (spec 06, R12.8). The page reads RP_ID and
 * APP_ORIGIN from the environment at request time, so each test sets them with
 * vi.stubEnv and then calls the page function.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function renderLivePage(): Promise<string> {
  const { default: LivePage } = await import("./page");
  return renderToStaticMarkup(createElement(LivePage));
}

describe("/demo/live page", () => {
  it("shows the unavailable state with a link to the home page when RP_ID is empty (R12.8)", async () => {
    vi.stubEnv("RP_ID", "");
    vi.stubEnv("APP_ORIGIN", "");
    const html = await renderLivePage();
    expect(html).toContain(LIVE_COPY.unavailable);
    expect(html).toContain(`href="/">${LIVE_COPY.backToHome}<`);
    expect(html).not.toContain("data-rp-id");
    // The Top_Bar holds Calm and no Skip while no sequence runs (spec 15 R5.1).
    // No seal control renders. The sound slot is reserved and hidden until the
    // Opening_Flow mounts (spec 16 sound placement), so a hidden slot is not counted.
    expect(html.match(/<button(?![^>]*disabled)(?![^>]*visibility:hidden)/g)?.length ?? 0).toBe(1);
  });

  it("renders the Seal_Page with rpId and appOrigin when RP_ID is set", async () => {
    vi.stubEnv("RP_ID", "revenant.devclef.se");
    vi.stubEnv("APP_ORIGIN", "https://revenant.devclef.se/");
    const html = await renderLivePage();
    expect(html).toContain('data-rp-id="revenant.devclef.se"');
    // The trailing slash is dropped so the origin has no trailing slash.
    expect(html).toContain('data-app-origin="https://revenant.devclef.se"');
    expect(html).toContain("data-live-stepper");
    expect(html).toContain(LIVE_COPY.letterLabel);
    expect(html).not.toContain(LIVE_COPY.unavailable);
  });

  it("sits on the plain Scene shell, not PageShell (spec 07 task 1)", async () => {
    vi.stubEnv("RP_ID", "");
    vi.stubEnv("APP_ORIGIN", "");
    const html = await renderLivePage();
    // The plain shell carries the scene token class and no PageShell class.
    expect(html).not.toContain(pageShellClass);
    expect(html).toContain(sceneClass);
    // The plain shell has no ceremony root.
    expect(html).not.toContain("data-ceremony=");
  });

  it("draws the light and Soil on the Scene, with the Top_Bar (spec 09 D1.1)", async () => {
    vi.stubEnv("RP_ID", "");
    vi.stubEnv("APP_ORIGIN", "");
    const html = await renderLivePage();
    expect(html).toContain("data-soil-strip");
    expect(html).toContain("data-wordmark");
  });

  it("shows the Demo chip and a wordmark that links to /", async () => {
    vi.stubEnv("RP_ID", "");
    vi.stubEnv("APP_ORIGIN", "");
    const html = await renderLivePage();
    expect(html).toContain(SCENE_COPY.demoChip);
    expect(html).toContain('href="/"');
    expect(html).toContain("data-wordmark");
  });
});

