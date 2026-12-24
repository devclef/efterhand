// "Save as an image" on both cards: the file name, what goes into the picture and
// the words when it fails. The suite runs in Node with no DOM, so the hooks are
// replaced, each card is called as a function, and the button's own click handler
// runs against a faked save.

import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WRITE_COPY } from "@/components/write/copy";
import { BRAND } from "@/lib/brand";
import { encodeQr, qrPath } from "@/lib/cards";
import type { CardContent } from "@/lib/cards/card-image";
import { formatFingerprint } from "@/lib/seal-format";

const fake = vi.hoisted(() => ({
  save: vi.fn<(content: unknown, fileName: string, family: string) => Promise<void>>(),
  setState: vi.fn(),
  state: undefined as unknown,
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useId: () => "id",
  useMemo: (make: () => unknown) => make(),
  useRef: (current: unknown) => ({ current }),
  useState: (first: unknown) => [fake.state ?? first, fake.setState],
}));

vi.mock("@/lib/cards/card-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cards/card-image")>()),
  saveCardImage: fake.save,
}));

import { BackupKeyCard, backupKeyFragmentUrl } from "./BackupKeyCard";
import { LetterCard } from "./LetterCard";

type Props = { children?: ReactNode; [name: string]: unknown };

/** The first element in the tree that carries `name`. */
function find(node: ReactNode, name: string): ReactElement<Props> | null {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const found = find(child, name);
      if (found !== null) return found;
    }
    return null;
  }
  if (!isValidElement<Props>(node)) return null;
  return node.props[name] ? node : find(node.props.children, name);
}

const ID = "abc123DEF456ghi789jk";
const ORIGIN = "https://letters.example";
const OPENS_AT = "2026-11-02T12:00:00.000Z";
const HASH = "0123456789abcdef".repeat(4);
const KEY = "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A";

const letterCard = () =>
  LetterCard({ letterId: ID, appOrigin: ORIGIN, opensAt: OPENS_AT, envelopeHash: HASH, wax: "blue" });
const keyCard = () =>
  BackupKeyCard({ letterId: ID, appOrigin: ORIGIN, opensAt: OPENS_AT, keyText: KEY });

/** Presses the button and returns what was handed to the save. */
async function press(card: ReactNode, times = 1) {
  const onClick = find(card, "data-live-save-image")?.props.onClick as (event: unknown) => void;
  for (let i = 0; i < times; i++) onClick({ currentTarget: { closest: () => ({}) } });
  await new Promise((done) => setTimeout(done, 0));
  const [content, fileName, family] = fake.save.mock.calls[0];
  return { content: content as CardContent, fileName, family };
}

beforeEach(() => {
  fake.save.mockReset().mockResolvedValue(undefined);
  fake.setState.mockReset();
  fake.state = undefined;
  vi.stubGlobal("getComputedStyle", () => ({ fontFamily: "geist_x" }));
});

describe("Save as an image", () => {
  it("saves the letter card as a PNG with the link, date, Fingerprint and wax", async () => {
    const { content, fileName, family } = await press(letterCard());
    expect(fileName).toBe(`${BRAND.fileSlug}-letter-card-${ID}.png`);
    expect(family).toBe("geist_x");
    expect(content).toMatchObject({
      opens: expect.stringMatching(/^Opens \d{1,2} [A-Z][a-z]+ 2026$/),
      link: `${ORIGIN}/l/${ID}`,
      qr: qrPath(encodeQr(`${ORIGIN}/l/${ID}`, "M")),
      fingerprint: { text: formatFingerprint(HASH) },
      wax: { hash: HASH, colour: "blue" },
    });
    expect(content.keyLines).toBeUndefined();
  });

  it("saves the backup key card as a PNG with the key in the picture, not in the name", async () => {
    const { content, fileName } = await press(keyCard());
    expect(fileName).toBe(`${BRAND.fileSlug}-backup-key-card-${ID}.png`);
    expect(content).toMatchObject({
      keyLines: ["3ABC DEFG HJKM", "NPQR STVW XYZ0 12A"],
      hint: WRITE_COPY.backupCardKeep,
      qr: qrPath(encodeQr(backupKeyFragmentUrl(ORIGIN, ID, KEY), "M")),
    });
    expect(content.wax).toBeUndefined();
    expect(content.fingerprint).toBeUndefined();
  });

  it("saves once when it is pressed twice", async () => {
    await press(letterCard(), 2);
    expect(fake.save).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["letter card", letterCard],
    ["backup key card", keyCard],
  ])("says so in a status line when the %s is not saved", async (_name, card) => {
    expect(find(card(), "data-live-save-status")?.props).toMatchObject({ role: "status", children: "" });
    fake.save.mockRejectedValue(new Error("no picture"));
    await press(card());
    expect(fake.setState.mock.calls).toEqual([[false], [true]]);
    fake.state = true;
    expect(find(card(), "data-live-save-status")?.props.children).toBe(WRITE_COPY.saveImageFailed);
  });
});
