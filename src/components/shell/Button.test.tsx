import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button, type ButtonProps } from "./Button";
import styles from "./Button.module.css";

const tag = (props: ButtonProps) => /^<[^>]*>/.exec(renderToStaticMarkup(<Button {...props} />))?.[0];

describe("Button", () => {
  it.each(["filled", "outlined"] as const)("renders the %s one as a button and as a link", (variant) => {
    const button = tag({ variant, children: "Go" });
    const link = tag({ variant, href: "/next", children: "Go" });
    expect(button).toMatch(/^<button type="button"/);
    expect(link).toMatch(/^<a /);
    expect(link).toContain('href="/next"');
    expect(link).not.toContain("type=");
    for (const found of [button, link]) {
      expect(found).toContain(`class="${styles.button} ${styles[variant]}"`);
      expect(found?.includes("data-primary")).toBe(variant === "filled");
    }
  });

  it("shows only the words it is given", () => {
    expect(renderToStaticMarkup(<Button variant="filled">Go</Button>)).toMatch(/^<button[^>]*>Go<\/button>$/);
  });

  it("passes native props through, and can be a submit button", () => {
    const html = renderToStaticMarkup(
      <Button variant="outlined" type="submit" name="step" data-existing-passkey="" ref={createRef<HTMLButtonElement>()}>
        Go
      </Button>,
    );
    expect(html).toContain('type="submit"');
    expect(html).toContain('name="step"');
    expect(html).toContain("data-existing-passkey");
  });

  it("can be disabled as a button, and never as a link", () => {
    expect(tag({ variant: "filled", disabled: true, children: "Go" })).toContain('disabled=""');
    // @ts-expect-error a link cannot be disabled
    const link: ButtonProps = { variant: "filled", href: "/next", disabled: true, children: "Go" };
    // @ts-expect-error nor only look disabled
    const aria: ButtonProps = { variant: "filled", href: "/next", "aria-disabled": true, children: "Go" };
    expect([link, aria]).toHaveLength(2);
  });
});
