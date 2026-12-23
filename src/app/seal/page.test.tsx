import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LIVE_COPY } from "@/components/live/copy";

// Capture the props the page hands to SealPage, without rendering the flow.
const sealPageCalls: Array<Record<string, unknown>> = [];
vi.mock("@/components/live/SealPage", () => ({
  SealPage: (props: Record<string, unknown>) => {
    sealPageCalls.push(props);
    return null;
  },
}));

// Capture the props the page hands to SceneShell.
const sceneShellCalls: Array<Record<string, unknown>> = [];
vi.mock("@/components/ceremony/scene/SceneShell", () => ({
  SceneShell: ({
    children,
    ...props
  }: { children: unknown } & Record<string, unknown>) => {
    sceneShellCalls.push(props);
    return children;
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  sealPageCalls.length = 0;
  sceneShellCalls.length = 0;
});

async function loadPage() {
  return (await import("./page")).default;
}

describe("/seal page", () => {
  it.each([undefined, "", "off", "on"])("shows the sealing flow with REAL_SEALING %j", async (value) => {
    vi.stubEnv("REAL_SEALING", value);
    vi.stubEnv("RP_ID", "revenant.devclef.se");
    vi.stubEnv("APP_ORIGIN", "https://revenant.devclef.se/");
    const RealSealPage = await loadPage();
    renderToStaticMarkup(createElement(RealSealPage));
    expect(sealPageCalls).toHaveLength(1);
    expect(sealPageCalls[0]).toMatchObject({
      rpId: "revenant.devclef.se",
      appOrigin: "https://revenant.devclef.se",
      mode: "real",
    });
  });

  it("sits on the plain Scene with the backdrop, no demo chip and no sound", async () => {
    vi.stubEnv("RP_ID", "revenant.devclef.se");
    const RealSealPage = await loadPage();
    renderToStaticMarkup(createElement(RealSealPage));
    expect(sceneShellCalls).toHaveLength(1);
    expect(sceneShellCalls[0]).toMatchObject({
      variant: "plain",
      demo: false,
      backdrop: true,
    });
    expect(sceneShellCalls[0]).not.toHaveProperty("sound");
  });

  it("shows the Unavailable state, and no sealing flow, when RP_ID is empty", async () => {
    vi.stubEnv("RP_ID", "   ");
    const RealSealPage = await loadPage();
    const html = renderToStaticMarkup(createElement(RealSealPage));
    expect(html).toContain(LIVE_COPY.unavailable);
    expect(html).not.toContain("data-live-stepper");
    expect(sealPageCalls).toHaveLength(0);
    expect(sceneShellCalls[0]).toMatchObject({
      variant: "plain",
      demo: false,
      backdrop: true,
    });
  });

  it("is rendered per request, so RP_ID is read from the running server", async () => {
    expect((await import("./page")).dynamic).toBe("force-dynamic");
  });
});
