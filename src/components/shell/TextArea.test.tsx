import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TextArea } from "./TextArea";

// The label, hint, error and native props are tested with Field.
describe("TextArea", () => {
  it("is a native textarea with its rows, text and a textarea ref", () => {
    const html = renderToStaticMarkup(
      <TextArea
        label="Your answer today"
        name="answer-1"
        rows={3}
        defaultValue="Six months"
        ref={createRef<HTMLTextAreaElement>()}
      />,
    );
    expect(html).toMatch(/<textarea [^>]*name="answer-1"[^>]*>Six months<\/textarea>/);
    expect(html).toContain('rows="3"');
  });
});
