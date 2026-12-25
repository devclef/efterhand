// The shared not-found layout: the second way on is an outlined button or an
// underlined link, as the caller asks, and the header has a link only when the
// caller passes one.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NotFoundView, type NotFoundViewProps } from "./NotFoundView";

const base: NotFoundViewProps = {
  heading: "Heading",
  body: "Body line.",
  primary: { label: "Main way", href: "/" },
  secondary: { label: "Other way", href: "/other" },
};

const render = (props: Partial<NotFoundViewProps> = {}) =>
  renderToStaticMarkup(createElement(NotFoundView, { ...base, ...props }));

describe("NotFoundView", () => {
  it("draws the second way on as an underlined link by default", () => {
    const html = render();
    expect(html).toMatch(/<a [^>]*href="\/other">Other way<\/a>/);
    expect(html).not.toContain("data-secondary");
    expect(html.match(/data-primary/g)).toHaveLength(1);
  });

  it("draws the second way on as an outlined button when asked", () => {
    const html = render({ secondaryVariant: "outlined" });
    expect(html).toMatch(/<a [^>]*data-secondary=""[^>]*href="\/other">Other way<\/a>/);
    expect(html.match(/data-primary/g)).toHaveLength(1);
  });

  it("draws the outlined button with the same button class as the filled one", () => {
    const html = render({ secondaryVariant: "outlined" });
    const classOf = (marker: string) =>
      html
        .match(new RegExp(`<a [^>]*${marker}[^>]*>`))?.[0]
        .match(/class="([^"]*)"/)?.[1]
        .split(" ")[0];
    expect(classOf('data-primary=""')).toBeDefined();
    expect(classOf('data-secondary=""')).toBe(classOf('data-primary=""'));
  });

  it("has no header links unless the caller passes one", () => {
    expect(render()).not.toContain("<nav");
    const html = render({ headerLink: { label: "Your letters", href: "/letters" } });
    expect(html).toMatch(/<nav [^>]*><a [^>]*href="\/letters">Your letters<\/a><\/nav>/);
  });

  it("draws nothing below the filled button without a second way on", () => {
    const html = render({ secondary: undefined, secondaryVariant: "outlined" });
    expect(html).not.toContain("Other way");
    expect(html).not.toContain("data-secondary");
  });
});
