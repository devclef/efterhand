import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import OpenPage, { metadata } from "./page";

describe("/open", () => {
  const html = renderToStaticMarkup(<OpenPage />);

  it("renders the new look with one heading", () => {
    expect(html.match(/data-look="22"/g)).toHaveLength(1);
    expect(html).toContain('data-screen="open"');
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it("has its own title", () => {
    expect(metadata.title).toBe("Open a letter");
    expect(metadata.openGraph?.url).toBe("/open");
  });
});
