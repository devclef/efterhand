import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TextButton, type TextButtonProps } from "./TextButton";

describe("TextButton", () => {
  it("is a button by default, without data-primary", () => {
    const html = renderToStaticMarkup(<TextButton>Remove</TextButton>);
    expect(html).toMatch(/^<button type="button"[^>]*>Remove<\/button>$/);
    expect(html).not.toContain("data-primary");
  });

  it("is a link when it has an address", () => {
    const html = renderToStaticMarkup(<TextButton href="/next">More</TextButton>);
    expect(html).toMatch(/^<a [^>]*>More<\/a>$/);
    expect(html).toContain('href="/next"');
    expect(html).not.toMatch(/data-primary|type=/);
  });

  it("can be disabled as a button, and never as a link", () => {
    expect(renderToStaticMarkup(<TextButton disabled>Remove</TextButton>)).toContain('disabled=""');
    // @ts-expect-error a link cannot be disabled
    const link: TextButtonProps = { href: "/next", disabled: true, children: "More" };
    expect(link).toBeTruthy();
  });
});
