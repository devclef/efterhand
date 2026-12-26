// The backup key screen's Copy and Clear presses, run end to end. The repo has
// no DOM test environment, so React's hooks are a small stand-in that keeps
// state between renders, and handlers are called from the element tree, as in
// write/SealedScreen.test.tsx.

import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ slots: [] as { value: unknown }[], next: 0 }));

vi.mock("react", async (importOriginal) => {
  const slot = (init: unknown) => (hooks.slots[hooks.next++] ??= { value: init });
  return {
    ...(await importOriginal<typeof import("react")>()),
    useEffect: () => undefined,
    useRef: (value: unknown) => slot({ current: value }).value,
    useState: (init: unknown) => {
      const s = slot(init);
      return [s.value, (value: unknown) => void (s.value = value)];
    },
  };
});

import { BackupFallback } from "../BackupFallback";
import { LIVE_COPY } from "../copy";
import { KeyCopyStatus, type KeyCopyStatusProps } from "./KeyCopyStatus";

type Props = Record<string, unknown> & { children?: ReactNode };

/** Every element in a tree. KeyCopyStatus has no hooks, so it is called in place. */
function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return (node as ReactNode[]).flatMap(elements);
  if (node === null || typeof node !== "object" || !("props" in node)) return [];
  const element = node as ReactElement<Props>;
  if (element.type === KeyCopyStatus) {
    return elements(KeyCopyStatus(element.props as unknown as KeyCopyStatusProps));
  }
  return [element, ...elements(element.props.children)];
}

const KEY = "ABCD-EFGH-JKMN-PQRS-TVWX-YZ23-456";

describe("copying and clearing the backup key", () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();
  const focus = vi.fn();
  const onSealPress = vi.fn();

  function render(): ReactElement<Props>[] {
    hooks.next = 0;
    const found = elements(
      BackupFallback({
        keyText: KEY,
        origin: "seal_step",
        onSealPress,
        onDecline: () => undefined,
      }),
    );
    const copy = found.find((e) => e.props["data-live-copy-key"])!;
    (copy.props.ref as { current: unknown }).current = { focus };
    return found;
  }

  const find = (attribute: string) => render().find((e) => e.props[attribute] !== undefined);
  const status = () => find("data-live-copy-key-status")!.props.children;
  const clearShown = () => find("data-live-clear-key") !== undefined;
  const checkbox = () => render().find((e) => e.props.type === "checkbox")!;
  const sealDisabled = () => render().find((e) => e.props.onClick === onSealPress)!.props.disabled;

  /** Presses a button and checks the line is empty until the write settles. */
  async function press(attribute: string): Promise<void> {
    const heldBefore = clearShown();
    (find(attribute)!.props.onClick as () => void)();
    expect(status()).toBe("");
    expect(clearShown()).toBe(heldBefore);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const pressCopy = () => press("data-live-copy-key");
  const pressClear = () => press("data-live-clear-key");

  beforeEach(() => {
    hooks.slots = [];
    vi.clearAllMocks();
    writeText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("copies, offers to clear, clears, and moves focus to Copy", async () => {
    await pressCopy();
    expect(writeText).toHaveBeenLastCalledWith(KEY);
    expect(status()).toBe(LIVE_COPY.keyCopied);
    expect(clearShown()).toBe(true);
    expect(focus).not.toHaveBeenCalled();

    await pressClear();
    expect(writeText).toHaveBeenLastCalledWith("");
    expect(status()).toBe(LIVE_COPY.keyCleared);
    expect(clearShown()).toBe(false);
    expect(focus).toHaveBeenCalledOnce();
  });

  it("empties the line before a repeat copy, so it is announced again", async () => {
    await pressCopy();
    await pressCopy();
    expect(status()).toBe(LIVE_COPY.keyCopied);
  });

  it("offers no clear button after a failed first copy", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    await pressCopy();
    expect(status()).toBe(LIVE_COPY.keyCopyFailed);
    expect(clearShown()).toBe(false);
  });

  it("keeps the clear button when a later copy fails, because the first copy may remain", async () => {
    await pressCopy();
    writeText.mockRejectedValue(new Error("denied"));
    await pressCopy();
    expect(status()).toBe(LIVE_COPY.keyCopyFailed);
    expect(clearShown()).toBe(true);
  });

  it("keeps the button and its focus after a failed clear, then clears on a retry", async () => {
    await pressCopy();
    writeText.mockRejectedValueOnce(new Error("denied"));
    await pressClear();
    expect(status()).toBe(LIVE_COPY.keyClearFailed);
    expect(clearShown()).toBe(true);
    expect(focus).not.toHaveBeenCalled();
    await pressClear();
    expect(status()).toBe(LIVE_COPY.keyCleared);
  });

  it.each([false, true])("leaves the saved checkbox at %s and sealing as it was", async (ticked) => {
    (checkbox().props.onChange as (e: unknown) => void)({ target: { checked: ticked } });
    for (const step of [pressCopy, pressClear]) {
      await step();
      expect(checkbox().props.checked).toBe(ticked);
      expect(sealDisabled()).toBe(!ticked);
    }
    expect(onSealPress).not.toHaveBeenCalled();
  });
});
