// The Top_Bar shows the Demo chip only when the page asks for it (`demo`).

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SCENE_COPY } from "./copy";
import { TopBar } from "./TopBar";
import { MotionProvider } from "../motion";
import { SkipProvider } from "../skip";

function renderBar(demo: boolean): string {
  return renderToStaticMarkup(
    createElement(
      MotionProvider,
      null,
      createElement(
        SkipProvider,
        null,
        createElement(TopBar, { demo, controls: "calm" }),
      ),
    ),
  );
}

describe("TopBar Demo chip", () => {
  it("shows no chip when the page does not ask for it", () => {
    const html = renderBar(false);
    expect(html).not.toContain('data-topbar-slot="chip"');
  });

  it("shows the chip when the page asks for it", () => {
    const html = renderBar(true);
    expect(html).toContain('data-topbar-slot="chip"');
    expect(html).toContain(SCENE_COPY.demoChip);
  });
});
