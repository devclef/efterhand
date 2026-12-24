import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Tick, type TickProps } from "./Tick";

describe("Tick", () => {
  it("is a native checkbox inside its label, so the whole row is the target", () => {
    const html = renderToStaticMarkup(<Tick label="Keep it" name="backup" />);
    expect(html).toMatch(/^<label[^>]*><input [^>]*\/><span[^>]*>Keep it<\/span><\/label>$/);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('name="backup"');
  });

  it("passes checked, disabled and a ref through", () => {
    const html = renderToStaticMarkup(
      <Tick label="Keep it" defaultChecked disabled ref={createRef<HTMLInputElement>()} />,
    );
    expect(html).toContain('checked=""');
    expect(html).toContain('disabled=""');
  });

  it("cannot be another kind of input", () => {
    // @ts-expect-error always a checkbox
    const radio: TickProps = { label: "Keep it", type: "radio" };
    expect(renderToStaticMarkup(<Tick {...radio} />)).toContain('type="checkbox"');
  });
});
