// Feature: spec 15 A3 (the Demo chip in the Top_Bar, set from a child of the Scene)
//
// The Top_Bar shows the Demo chip when the page asks for it (`demo`) or when a
// child of the Scene has turned it on through DemoChipContext. With neither, the
// chip stays out of the bar.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SCENE_COPY } from "./copy";
import { DemoChipContext } from "./DemoChipContext";
import { TopBar } from "./TopBar";
import { MotionProvider } from "../motion";
import { SkipProvider } from "../skip";

function renderBar(demoFromFlow: boolean, demo: boolean): string {
  return renderToStaticMarkup(
    createElement(
      MotionProvider,
      null,
      createElement(
        SkipProvider,
        null,
        createElement(
          DemoChipContext.Provider,
          { value: demoFromFlow },
          createElement(TopBar, { demo, controls: "calm" }),
        ),
      ),
    ),
  );
}

describe("TopBar Demo chip from the Scene context", () => {
  it("shows the chip when a child of the Scene turned it on", () => {
    const html = renderBar(true, false);
    expect(html).toContain('data-topbar-slot="chip"');
    expect(html).toContain(SCENE_COPY.demoChip);
  });

  it("shows no chip when neither the page nor a child asks for it", () => {
    const html = renderBar(false, false);
    expect(html).not.toContain('data-topbar-slot="chip"');
  });

  it("keeps the chip when the page asks for it, as before", () => {
    const html = renderBar(false, true);
    expect(html).toContain('data-topbar-slot="chip"');
  });
});
