import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Field } from "./Field";
import shared from "./Labelled.module.css";
import { TextArea } from "./TextArea";

const attr = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];

// TextArea.test.tsx covers what only the textarea has.
describe.each([
  ["Field", Field, "input"],
  ["TextArea", TextArea, "textarea"],
] as const)("%s", (_name, Component, element) => {
  // The two take the same props here; the union of them does not render as JSX.
  const Control = Component as typeof Field;
  const control = (html: string) => new RegExp(`<${element}[^>]*>`).exec(html)?.[0] ?? "";

  it("ties a visible label to the control, above it", () => {
    const html = renderToStaticMarkup(<Control label="Unit" name="unit" />);
    const label = /<label[^>]*>/.exec(html)?.[0] ?? "";
    expect(attr(label, "for")).toBeTruthy();
    expect(attr(label, "for")).toBe(attr(control(html), "id"));
    expect(attr(label, "class")).toBe(shared.label);
    expect(html.indexOf("<label")).toBeLessThan(html.indexOf(`<${element}`));
    expect(html).toContain(">Unit</label>");
  });

  it("can hide the label by eye only", () => {
    const html = renderToStaticMarkup(<Control label="Unit" hideLabel />);
    expect(html).toContain(`class="${shared.hidden}">Unit</label>`);
  });

  it("gives two controls on a page different ids, and keeps an id it is given", () => {
    const html = renderToStaticMarkup(
      <>
        <Control label="A" />
        <Control label="B" />
        <Control label="C" id="mine" />
      </>,
    );
    const ids = [...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(3);
    expect(ids[2]).toBe("mine");
  });

  it("has no description and no error state by default", () => {
    expect(control(renderToStaticMarkup(<Control label="Unit" />))).not.toMatch(/aria-/);
  });

  it("ties the hint and the error to the control, after a description it is given", () => {
    const html = renderToStaticMarkup(
      <Control id="k" label="Key" hint="On the card" error="Check the key" aria-describedby="more" />,
    );
    expect(attr(control(html), "aria-describedby")).toBe("more k-hint k-error");
    expect(attr(control(html), "aria-invalid")).toBe("true");
    expect(html).toMatch(/<div id="k-hint"[^>]*>On the card<\/div>/);
    expect(html).toMatch(/<div id="k-error"[^>]*>Check the key<\/div>/);
  });

  it("does not mark a hint as an error", () => {
    const html = renderToStaticMarkup(<Control id="k" label="Key" hint="On the card" />);
    expect(attr(control(html), "aria-describedby")).toBe("k-hint");
    expect(html).not.toContain("aria-invalid");
  });

  it("passes name and other native props through, and takes a ref", () => {
    const tag = control(
      renderToStaticMarkup(
        <Control label="Key" name="backup-key" autoComplete="off" maxLength={40} disabled ref={createRef()} />,
      ),
    );
    expect(attr(tag, "name")).toBe("backup-key");
    expect(attr(tag, "autoComplete")).toBe("off");
    expect(attr(tag, "maxLength")).toBe("40");
    expect(tag).toContain('disabled=""');
  });
});
