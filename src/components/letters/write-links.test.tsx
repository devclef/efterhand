// The ways from Your letters to writing are client navigations. A full page
// load would clear the visit flag, and Seal would forget the passkey.

import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

// Marks what next/link renders. A plain <a> gets no mark.
vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a {...props} data-client-link={String(prefetch ?? "")} />
  ),
}));

import type { ShelfState } from "./shelf-state";
import { YourLettersView } from "./YourLettersView";

const STATES: Array<[string, ShelfState, number]> = [
  ["locked", { kind: "locked", note: null }, 1],
  ["failed", { kind: "failed" }, 1],
  ["empty", { kind: "empty" }, 2],
  [
    "open",
    {
      kind: "open",
      now: "2026-12-25T10:00:00.000Z",
      letters: [
        {
          letterId: "AAECAwQFBgcICQoLDA0ODw",
          sealedAt: "2025-12-25T09:00:00.000Z",
          opensAt: "2026-12-25T00:00:00.000Z",
          wax: "blue",
          envelopeHash: "b".repeat(64),
          name: "About Dad",
        },
      ],
    },
    1,
  ],
];

it.each(STATES)("%s goes to writing without a page load", (_, state, expected) => {
  const html = renderToStaticMarkup(
    <YourLettersView state={state} available ready busy={false} onShow={() => {}} />,
  );
  const links = (html.match(/<a\b[^>]*>/g) ?? []).filter((tag) => tag.includes('href="/seal"'));
  expect(links).toHaveLength(expected);
  for (const link of links) {
    expect(link).toContain("data-client-link");
    expect(link).not.toMatch(/\btarget=|\bdownload/);
  }
});
