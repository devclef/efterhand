import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { Wax } from "@/components/wax/Wax";

import { ConfirmScreen } from "./ConfirmScreen";
import { runScreen } from "./fake-hooks.test-data";
import { leavingFor } from "./leaving.test-data";

const onConfirm = vi.fn();
const props = { wax: "ochre", onConfirm, leaving: leavingFor() } as const;
const html = renderToStaticMarkup(<ConfirmScreen {...props} />);

describe("ConfirmScreen", () => {
  it("sets the hooks tools/qa reads", () => {
    expect(html).toMatch(/data-look="22" data-screen="confirm" data-fits=""/);
    expect(html.match(/data-primary/g)).toHaveLength(1);
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("has the words of design.md, in order", () => {
    expect(html.replace(/<[^>]*>/g, "|").split("|").filter(Boolean)).toEqual([
      "Efterhand",
      "Passkey made. Now confirm it.",
      "Your device asks once more. This checks that the passkey can open the letter again.",
      "Confirm your passkey",
      "Nothing is sealed yet.",
    ]);
  });

  it("shows pressed wax in the chosen colour, with no pattern", () => {
    expect(html).toContain('data-wax="pressed"');
    expect(html).toContain("/wax/ochre-pressed.webp");
    const wax = runScreen(() => ConfirmScreen(props), []).find("wax", ({ type }) => type === Wax);
    expect(wax.hash).toBeUndefined();
  });

  it("starts the prompt inside the click, and never by itself", () => {
    const screen = runScreen(() => ConfirmScreen(props), []);
    expect(onConfirm).not.toHaveBeenCalled();
    screen.press("Confirm your passkey");
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("gives its heading the focus", () => {
    expect(runScreen(() => ConfirmScreen(props), []).focused()).toBe("Passkey made. Now confirm it.");
  });
});
