import { readFileSync } from "node:fs";
import { join } from "node:path";

import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Header, type HeaderLinks, type HeaderProps } from "./Header";

const css = readFileSync(
  join(process.cwd(), "src/components/shell/Header.module.css"),
  "utf8",
);

const wordmark = { label: "Name", href: "/start" };
const one = { label: "First", href: "/first" };
const two = { label: "Second", href: "/second" };

const hrefs = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
const text = (html: string) => html.replace(/<[^>]*>/g, "|").split("|").filter(Boolean);

/** The first element in the tree that has an onClick. */
function clickable(node: ReactNode): ReactElement<{ onClick: unknown }> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = clickable(child);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement<{ onClick?: unknown; children?: ReactNode }>(node)) return undefined;
  if (node.props.onClick) return node as ReactElement<{ onClick: unknown }>;
  return clickable(node.props.children);
}

describe("Header", () => {
  it("shows the wordmark and two links, with only the words and addresses given", () => {
    const html = renderToStaticMarkup(
      <Header wordmark={wordmark} links={[one, two]} navLabel="Pages" />,
    );
    expect(hrefs(html)).toEqual(["/start", "/first", "/second"]);
    expect(text(html)).toEqual(["Name", "First", "Second"]);
    expect(html).toContain('<nav aria-label="Pages"');
  });

  it("shows the wordmark alone", () => {
    const html = renderToStaticMarkup(<Header wordmark={wordmark} />);
    expect(hrefs(html)).toEqual(["/start"]);
    expect(html).not.toMatch(/<nav|<button/);
  });

  it("shows one action as a button in place of the links", () => {
    const html = renderToStaticMarkup(
      <Header wordmark={wordmark} action={{ label: "Leave", onClick: () => {} }} />,
    );
    expect(html).toMatch(/<button type="button"[^>]*>Leave<\/button>/);
    expect(html).not.toContain("<nav");
    expect(hrefs(html)).toEqual(["/start"]);
  });

  it("hands the wordmark's click and the action's click to the screen", () => {
    const ask = vi.fn();
    const leave = vi.fn();
    expect(clickable(Header({ wordmark: { ...wordmark, onClick: ask } }))?.props.onClick).toBe(ask);
    expect(
      clickable(Header({ wordmark, action: { label: "Leave", onClick: leave } }))?.props.onClick,
    ).toBe(leave);
  });

  it("refuses a third link, and links beside an action, in the type", () => {
    // @ts-expect-error at most two links
    const three: HeaderLinks = [one, two, one];
    // @ts-expect-error links or an action, not both
    const both: HeaderProps = { wordmark, links: [one], navLabel: "Pages", action: { label: "Leave", onClick: () => {} } };
    // @ts-expect-error a group of links needs an accessible name
    const unnamed: HeaderProps = { wordmark, links: [one] };
    expect([three, both, unnamed]).toHaveLength(3);
  });
});

describe("Header styles", () => {
  it("sets the wordmark in weight 600", () => {
    expect(css).toMatch(/\.brand \{[^}]*font-weight: 600;/);
  });

  it("gives links and the action a 44 px target and the focus outline", () => {
    expect(css).toMatch(/\.item \{[^}]*min-width: 44px;\s*min-height: 44px;/);
    expect(css).toMatch(
      /\.item:focus-visible \{\s*outline: 2px solid var\(--focus\);\s*outline-offset: 3px;/,
    );
  });

  it("wraps its rows and sets no fixed height", () => {
    expect(css).toMatch(/\.header \{[^}]*flex-wrap: wrap;/);
    expect(css).toMatch(/\.links \{[^}]*flex-wrap: wrap;/);
    expect(css).not.toMatch(/[\s;{](?:max-)?height:|nowrap|overflow: hidden/);
  });
});
