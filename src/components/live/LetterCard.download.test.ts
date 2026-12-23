// The file name behind "Save the card as an image". The suite runs in Node with
// no DOM, so the two hooks LetterCard uses are replaced, the component is called
// as a function, and the button's own click handler runs against a faked save.

import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { BRAND } from "@/lib/brand";

const saved = vi.hoisted(() => ({ calls: [] as Array<{ filename: string; type: string }> }));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useId: () => "id",
  useMemo: (make: () => unknown) => make(),
}));

vi.mock("./keepsake-files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./keepsake-files")>()),
  downloadTextFile: (_text: string, filename: string, type: string) => {
    saved.calls.push({ filename, type });
  },
}));

import { LetterCard } from "./LetterCard";

type Props = { children?: ReactNode; onClick?: () => void; "data-live-save-image"?: boolean };

/** The first element in the tree that carries `data-live-save-image`. */
function findSaveButton(node: ReactNode): ReactElement<Props> | null {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const found = findSaveButton(child);
      if (found !== null) return found;
    }
    return null;
  }
  if (!isValidElement<Props>(node)) return null;
  return node.props["data-live-save-image"] ? node : findSaveButton(node.props.children);
}

describe("LetterCard image download", () => {
  it("saves the SVG under a name built from the brand slug and the letter id", () => {
    const card = LetterCard({
      letterId: "abc123DEF456ghi789jk",
      appOrigin: "https://letters.example",
      opensAt: "2026-11-02T12:00:00.000Z",
      envelopeHash: "0123456789abcdef".repeat(4),
    });
    const button = findSaveButton(card);
    expect(button).not.toBeNull();
    button?.props.onClick?.();
    expect(saved.calls).toEqual([
      {
        filename: `${BRAND.fileSlug}-letter-card-abc123DEF456ghi789jk.svg`,
        type: "image/svg+xml;charset=utf-8",
      },
    ]);
  });
});
