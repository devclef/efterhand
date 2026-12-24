import { describe, expect, it, vi } from "vitest";

import { createLeaveDialogControl, handleCancel, handleClose } from "./leave-dialog-control";

/** Throws on `showModal()` while open, which is stricter than the browser. */
function setup() {
  const log: string[] = [];
  const element = (name: string) => ({
    isConnected: true,
    focus: vi.fn(() => {
      log.push(`focus ${name}`);
      page.focused = page[name as "opener"];
    }),
  });
  const page = { opener: element("opener"), keep: element("keep"), other: element("other") } as Record<
    "opener" | "keep" | "other" | "focused",
    ReturnType<typeof element>
  >;
  page.focused = page.opener;
  const dialog = {
    open: false,
    showModal() {
      if (dialog.open) throw new Error("already open");
      dialog.open = true;
      log.push("showModal");
    },
    close() {
      dialog.open = false;
      log.push("close");
    },
  };
  const control = createLeaveDialogControl();
  const sync = (open: boolean) => control.sync(open, dialog, open ? page.keep : null, () => page.focused);
  return { log, page, dialog, sync };
}

describe("open and close", () => {
  it("does nothing while it was never open", () => {
    const { log, sync } = setup();
    sync(false);
    sync(false);
    expect(log).toEqual([]);
  });

  it("opens once, with focus on the keep button, however often it renders", () => {
    const { log, sync } = setup();
    sync(true);
    sync(true);
    sync(true);
    expect(log).toEqual(["showModal", "focus keep"]);
  });

  it("closes once and gives focus back without scrolling the page", () => {
    const { log, page, dialog, sync } = setup();
    sync(true);
    sync(false);
    sync(false);
    expect(dialog.open).toBe(false);
    expect(log).toEqual(["showModal", "focus keep", "close", "focus opener"]);
    expect(page.opener.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("leaves focus alone when the opener is no longer in the page", () => {
    const { log, page, sync } = setup();
    sync(true);
    page.opener.isConnected = false;
    sync(false);
    expect(log).toEqual(["showModal", "focus keep", "close"]);
  });

  it("goes back to whatever had focus this time, not last time", () => {
    const { log, page, sync } = setup();
    sync(true);
    sync(false);
    page.focused = page.other;
    sync(true);
    sync(false);
    expect(log.at(-1)).toBe("focus other");
  });
});

describe("when the browser closes the dialog by itself", () => {
  it("gives focus back once the parent follows, without closing twice", () => {
    const { log, dialog, sync } = setup();
    sync(true);
    dialog.open = false;
    sync(false);
    expect(log).toEqual(["showModal", "focus keep", "focus opener"]);
  });

  it("opens again if the parent still wants it open, and remembers the first opener", () => {
    const { log, page, dialog, sync } = setup();
    sync(true);
    dialog.open = false;
    page.focused = page.other;
    sync(true);
    expect(dialog.open).toBe(true);
    sync(false);
    expect(log).toEqual(["showModal", "focus keep", "showModal", "focus keep", "close", "focus opener"]);
  });

  it("counts as keep writing", () => {
    const onKeep = vi.fn();
    handleClose(true, { open: false }, onKeep);
    expect(onKeep).toHaveBeenCalledTimes(1);
  });

  it("ignores the close event of a closing the parent asked for, also when it comes late", () => {
    const onKeep = vi.fn();
    handleClose(false, { open: false }, onKeep);
    handleClose(true, { open: true }, onKeep);
    expect(onKeep).not.toHaveBeenCalled();
  });
});

describe("Escape", () => {
  it("keeps writing, and leaves the closing to the parent", () => {
    const event = { preventDefault: vi.fn() };
    const onKeep = vi.fn();
    handleCancel(event, onKeep);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(onKeep).toHaveBeenCalledTimes(1);
  });
});
