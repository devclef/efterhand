import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LeaveDialog } from "./LeaveDialog";

const onKeep = vi.fn();
const onLeave = vi.fn();
const render = (open: boolean) =>
  renderToStaticMarkup(
    <LeaveDialog
      open={open}
      title="The title"
      text="The text"
      keepLabel="Stay"
      leaveLabel="Go"
      onKeep={onKeep}
      onLeave={onLeave}
    />,
  );

describe("LeaveDialog", () => {
  it("is an empty dialog while closed, with no second data-primary", () => {
    expect(render(false)).toMatch(/^<dialog class="[^"]*"><\/dialog>$/);
  });

  it("is named by its title and described by its text", () => {
    const html = render(true);
    const id = (attribute: string) => new RegExp(`<dialog[^>]* ${attribute}="([^"]+)"`).exec(html)?.[1];
    expect(html).toContain(`<h2 id="${id("aria-labelledby")}"`);
    expect(html).toMatch(/<h2[^>]*>The title<\/h2>/);
    expect(html).toContain(`<p id="${id("aria-describedby")}"`);
    expect(html).toMatch(/<p[^>]*>The text<\/p>/);
  });

  it("fills only the button that keeps writing, and puts it first", () => {
    const buttons = [...render(true).matchAll(/<button([^>]*)>([^<]*)<\/button>/g)];
    expect(buttons.map((m) => [m[2], m[1]?.includes("data-primary")])).toEqual([
      ["Stay", true],
      ["Go", false],
    ]);
  });

  it("leaves opening to showModal(), so the markup never has the open attribute", () => {
    expect(render(true)).not.toMatch(/<dialog[^>]*\sopen/);
  });

  it("shows only the words it is given", () => {
    expect(render(true).replace(/<[^>]*>/g, "|").split("|").filter(Boolean)).toEqual([
      "The title",
      "The text",
      "Stay",
      "Go",
    ]);
  });

  it("wires leaving to the leave button alone, and Escape to the tested handlers", () => {
    const source = readFileSync(join(process.cwd(), "src/components/shell/LeaveDialog.tsx"), "utf8");
    expect(source.match(/\{onLeave\}|onLeave\(/g)).toEqual(["{onLeave}"]);
    expect(source).toMatch(/variant="outlined" onClick=\{onLeave\}/);
    expect(source).toContain("onCancel={(event) => handleCancel(event, onKeep)}");
    expect(source).toContain("handleClose(open, event.currentTarget, onKeep)");
  });

  it("sets no display on the dialog, and lets it shrink and scroll", () => {
    const css = readFileSync(join(process.cwd(), "src/components/shell/LeaveDialog.module.css"), "utf8");
    const dialog = /\n\.dialog \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(dialog).not.toMatch(/display:/);
    expect(dialog).toMatch(/width: calc\(100% - 40px\);\s*max-width: 420px;/);
    expect(dialog).toMatch(/overflow: auto;/);
    expect(css).toMatch(/\.buttons \{[^}]*flex-wrap: wrap;/);
  });
});
