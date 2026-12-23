import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BRAND } from "@/lib/brand";

import { Wordmark } from "./Wordmark";

describe("Wordmark", () => {
  it("renders the product name from the brand module as the only h1", () => {
    const html = renderToStaticMarkup(createElement(Wordmark));
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain(`>${BRAND.name}</h1>`);
    expect(html).not.toContain("<p");
  });

  it("renders the tagline under the name when one is given", () => {
    const html = renderToStaticMarkup(createElement(Wordmark, { tagline: "A tagline" }));
    expect(html.indexOf(">A tagline</p>")).toBeGreaterThan(html.indexOf("</h1>"));
  });
});
