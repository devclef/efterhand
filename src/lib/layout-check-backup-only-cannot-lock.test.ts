// The backup key only walk's old driver (WAIT_PATHS' driveWaitBackupOnly) on both starts of the
// fallback. Main's old Press the seal step starts it from [data-backup-only-start] once the
// opening date is in. A flow whose Seal screen is new but whose failure screens are old (frontend
// PR #173) reaches the old Nothing was sealed panel, [data-live-failure="cannot_lock"], after the
// hold and Confirm, and starts it with "Seal with a backup key instead". The page here is a
// stand-in for Playwright's, so no Chromium is needed.

import { describe, expect, it } from "vitest";

import { WAIT_PATHS } from "../../tools/qa/layout-check.mjs";

type Drive = (page: unknown) => Promise<void>;

const BACKUP_ONLY = WAIT_PATHS.find((p: { passkey: boolean }) => p.passkey === false) as { label: string; drive: Drive };
const CANNOT_LOCK = '[data-live-failure="cannot_lock"]';
const FALLBACK = '[data-live-fallback="backup"]';
const OPENS_ON = "[data-seal-step] #real-opens-on";
const START = "[data-backup-only-start]";
const SEALED = '[data-live-step="sealed"]';
const button = (parent: string, name: string) => `${parent} >> button "${name}"`;

// `shown` holds the selectors on screen. A selector list shows when any of its parts does, and a
// child shows with its parent. Clicks move the page on as the real flow does; every action is logged.
function fakePage(initial: string[]) {
  const shown = new Set(initial);
  const log: string[] = [];
  const visible = (sel: string) => {
    const parent = sel.split(" >> ")[0];
    return parent.split(/,\s*/).some((part) => shown.has(part));
  };
  const onClick: Record<string, () => void> = {
    [START]: () => shown.add(FALLBACK),
    [button(CANNOT_LOCK, "Seal with a backup key instead")]: () => {
      shown.delete(CANNOT_LOCK);
      shown.add(FALLBACK);
    },
    [button(FALLBACK, "Seal with this key")]: () => {
      shown.delete(FALLBACK);
      shown.add(SEALED);
    },
  };
  const locator = (sel: string): Record<string, unknown> => {
    const act = (what: string) => {
      log.push(`${what} ${sel}`);
      if (!visible(sel)) throw new Error(`${what} on hidden ${sel}`);
    };
    const loc: Record<string, unknown> = {
      first: () => loc,
      isVisible: async () => visible(sel),
      waitFor: async ({ state }: { state?: string } = {}) => {
        log.push(`wait ${state ?? "visible"} ${sel}`);
        if (!visible(sel)) throw new Error(`timed out waiting for ${sel}`);
      },
      click: async () => {
        act("click");
        onClick[sel]?.();
      },
      fill: async (value: string) => act(`fill(${value})`),
      check: async () => act("check"),
      locator: (sub: string) => locator(`${sel} >> ${sub}`),
      getByRole: (role: string, { name, exact }: { name: string; exact?: boolean }) => {
        if (role !== "button" || exact !== true) throw new Error(`unexpected getByRole ${role} ${name}`);
        return locator(button(sel, name));
      },
    };
    return loc;
  };
  return { page: { locator }, log, shown };
}

describe("the backup key only walk's old driver", () => {
  it("is the backup key only path in WAIT_PATHS", () => {
    expect(BACKUP_ONLY.label).toBe("the backup key only walk");
  });

  it("starts the backup key from Nothing was sealed (cannot_lock) without the opening date", async () => {
    const { page, log, shown } = fakePage([CANNOT_LOCK]);
    await BACKUP_ONLY.drive(page);
    expect(log.some((l) => l.includes("#real-opens-on"))).toBe(false);
    expect(log.some((l) => l.includes(START))).toBe(false);
    const clicked = log.indexOf(`click ${button(CANNOT_LOCK, "Seal with a backup key instead")}`);
    const checked = log.indexOf(`check ${FALLBACK} >> input[type="checkbox"]`);
    const sealed = log.indexOf(`click ${button(FALLBACK, "Seal with this key")}`);
    expect(clicked).toBeGreaterThanOrEqual(0);
    expect(checked).toBeGreaterThan(clicked);
    expect(sealed).toBeGreaterThan(checked);
    expect(log.slice(sealed + 1).some((l) => l.startsWith("wait visible") && l.includes(SEALED))).toBe(true);
    expect(shown.has(SEALED)).toBe(true);
  });

  it("keeps the old Press the seal step's start: the opening date, then [data-backup-only-start]", async () => {
    const { page, log, shown } = fakePage(["[data-seal-step]", OPENS_ON, START]);
    await BACKUP_ONLY.drive(page);
    const filled = log.findIndex((l) => l.startsWith("fill(") && l.endsWith(OPENS_ON));
    const started = log.indexOf(`click ${START}`);
    const checked = log.indexOf(`check ${FALLBACK} >> input[type="checkbox"]`);
    const sealed = log.indexOf(`click ${button(FALLBACK, "Seal with this key")}`);
    expect(filled).toBeGreaterThanOrEqual(0);
    expect(started).toBeGreaterThan(filled);
    expect(checked).toBeGreaterThan(started);
    expect(sealed).toBeGreaterThan(checked);
    expect(log.some((l) => l.startsWith("click") && l.includes(CANNOT_LOCK))).toBe(false);
    expect(shown.has(SEALED)).toBe(true);
  });
});
