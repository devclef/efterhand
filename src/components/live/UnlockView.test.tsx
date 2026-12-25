import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { collectStrings, toneProblems } from "@/components/copy-tone";
import { OPEN_COPY } from "@/components/open/copy";
import type { KeyNotice, UnlockInfo } from "@/components/reveal/opening-machine";
import type { WaxProps } from "@/components/wax/Wax";
import type { UnlockControls } from "./unlock";
import { LIVE_COPY } from "./copy";
import { UnlockView, type UnlockViewProps } from "./UnlockView";

/**
 * Markup tests for the key step (spec 06 task 8, R17.2, R17.5 to R17.10; spec
 * 22 "Screens > Unlock"). Rendered with `renderToStaticMarkup`, no DOM. Each
 * control's behaviour is tested through the controls it is given; the view
 * itself never calls crypto.
 */

// The real Wax draws on a canvas in the browser. Here it records what it was
// asked to draw, so the test can check the letter's own pattern and colour.
const waxCalls: WaxProps[] = [];
vi.mock("@/components/wax/Wax", () => ({
  Wax: (props: WaxProps) => {
    waxCalls.push(props);
    return <span data-wax={props.state} data-wax-colour={props.wax ?? ""} />;
  },
}));

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "UnlockView.tsx"), "utf8");
const css = readFileSync(resolve(here, "../open/Unlock.module.css"), "utf8");

/** Escape text the way React's server render escapes it, for `toContain`. */
function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function controlsWith(ready: boolean): UnlockControls {
  return { ready, passkey: vi.fn(), backup: vi.fn() };
}

const HASH = "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334";
const BOTH: UnlockInfo = { passkey: { rpId: "letters.example" }, backup: true };
const PASSKEY_ONLY: UnlockInfo = {
  passkey: { rpId: "letters.example" },
  backup: false,
};
const BACKUP_ONLY: UnlockInfo = { passkey: null, backup: true };

function render(
  unlock: UnlockInfo,
  notice: KeyNotice | null,
  ready = true,
  keyText = "",
  more: Partial<UnlockViewProps> = {},
): string {
  return renderToStaticMarkup(
    createElement(UnlockView, {
      unlock,
      notice,
      controls: controlsWith(ready),
      keyText,
      onKeyTextChange: vi.fn(),
      ...more,
    }),
  );
}

const count = (markup: string, pattern: RegExp) => markup.match(pattern)?.length ?? 0;

describe("UnlockView: the new look", () => {
  it("is a new-look screen with the hooks tools/qa reads", () => {
    const markup = render(BOTH, null);
    expect(markup).toContain('data-look="22"');
    expect(markup).toContain('data-screen="unlock"');
    expect(markup).toContain("data-fits");
    expect(count(markup, /<h1/g)).toBe(1);
    expect(count(markup, /data-primary/g)).toBe(1);
    expect(markup).toContain(esc(OPEN_COPY.readyToOpen));
    expect(markup).toContain(`>${OPEN_COPY.wordmark}<`);
  });

  it("links to Your letters in the header", () => {
    expect(render(BOTH, null)).toMatch(
      /<nav aria-label="Pages"[^>]*><a[^>]*href="\/letters"[^>]*>Your letters<\/a><\/nav>/,
    );
  });

  it("draws the letter's own pattern in its own colour, sealed and whole", () => {
    waxCalls.length = 0;
    render(BOTH, null, true, "", { wax: "blue", envelopeHash: HASH });
    expect(waxCalls).toHaveLength(1);
    expect(waxCalls[0]).toMatchObject({ hash: HASH, wax: "blue", state: "sealed" });
  });

  it("gives letters of formats 1 and 2, which have no colour, red wax", () => {
    waxCalls.length = 0;
    render(BOTH, null, true, "", { wax: null, envelopeHash: HASH });
    expect(waxCalls[0]?.wax).toBe("red");
  });

  it("names the sealing date in the line under the heading", () => {
    const markup = render(BOTH, null, true, "", { sealedAt: "2026-12-24T12:00:00.000Z" });
    expect(markup).toContain("Sealed 24 December 2026. Unlocking shows your questions first, not the letter.");
  });

  it("leaves the date out when the sealing date is not known", () => {
    const markup = render(BOTH, null);
    expect(markup).toContain(esc(OPEN_COPY.unlockLead));
    expect(markup).not.toContain("{date}");
  });

  it("shows no name or contents of the letter", () => {
    const markup = render(BOTH, null, true, "", { sealedAt: "2026-12-24T12:00:00.000Z" });
    const text = markup.replace(/<[^>]+>/g, "\n").split("\n").filter((line) => line.trim() !== "");
    expect(text).toEqual([
      OPEN_COPY.wordmark,
      OPEN_COPY.yourLetters,
      OPEN_COPY.readyToOpen,
      "Sealed 24 December 2026. Unlocking shows your questions first, not the letter.",
      OPEN_COPY.unlockPasskey,
      OPEN_COPY.useBackupKey,
    ]);
  });

  it("styles nothing to move, and uses no old-look colour or serif", () => {
    expect(css).not.toMatch(/animation|transition|@keyframes/);
    expect(css).not.toMatch(/serif|#[0-9a-f]{3,8}\b/i);
    expect(source).not.toMatch(/ceremony\/scene|ghost|soil|parchment/i);
  });
});

describe("UnlockView: which ways in show", () => {
  it("shows the passkey button and 'Use the backup key' when both wraps exist, with the field closed", () => {
    const markup = render(BOTH, null);
    expect(markup).toMatch(/<button[^>]*data-primary=""[^>]*>Unlock with your passkey</);
    expect(markup).toContain(esc(OPEN_COPY.useBackupKey));
    expect(markup).not.toContain('id="unlock-backup-key"');
  });

  it("shows only the passkey button for a passkey-only letter", () => {
    const markup = render(PASSKEY_ONLY, null);
    expect(markup).toContain(esc(OPEN_COPY.unlockPasskey));
    expect(markup).not.toContain(esc(OPEN_COPY.useBackupKey));
    expect(markup).not.toContain('id="unlock-backup-key"');
    expect(markup).not.toContain(esc(OPEN_COPY.unlockWithKey));
  });

  it("shows the key field open and no passkey control for a backup-only letter (R17.10)", () => {
    const markup = render(BACKUP_ONLY, null);
    expect(markup).toContain('id="unlock-backup-key"');
    expect(markup).toContain('name="backup-key"');
    expect(markup).toContain(`>${OPEN_COPY.backupLabel}<`);
    expect(markup).toMatch(/<button[^>]*type="submit"[^>]*data-primary=""[^>]*>Unlock with this key</);
    expect(markup).not.toContain(esc(OPEN_COPY.unlockPasskey));
    expect(markup).not.toContain(esc(OPEN_COPY.useBackupKey));
  });

  it("opens the field in place when there is key text, as from a #k= link", () => {
    const markup = render(BOTH, null, true, "3ABCDEFGHJKMNPQRSTVWXYZ012A");
    expect(markup).toContain('value="3ABCDEFGHJKMNPQRSTVWXYZ012A"');
    expect(markup).not.toContain(esc(OPEN_COPY.useBackupKey));
    // The passkey stays the one filled button; the key button is outlined.
    expect(count(markup, /data-primary/g)).toBe(1);
    expect(markup).toMatch(/data-primary=""[^>]*>Unlock with your passkey</);
  });

  it("'Use the backup key' opens the field and moves focus to it without scrolling", () => {
    expect(source).toMatch(/onClick=\{openField\}/);
    expect(source).toMatch(/setFieldOpen\(true\)/);
    expect(source).toMatch(/field\.current\?\.focus\(\{ preventScroll: true \}\)/);
  });
});

describe("UnlockView: the controls wait for the crypto module (R17.2)", () => {
  it("renders the passkey button disabled until the crypto module is ready", () => {
    const markup = render(PASSKEY_ONLY, null, false);
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Unlock with your passkey/);
    expect(markup).toContain(esc(LIVE_COPY.unlockPreparing));
  });

  it("renders the key button disabled until the crypto module is ready", () => {
    const markup = render(BACKUP_ONLY, null, false);
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Unlock with this key/);
  });

  it("renders the passkey button enabled once the crypto module is ready", () => {
    const markup = render(PASSKEY_ONLY, null, true);
    expect(markup).not.toMatch(/<button[^>]*disabled/);
    expect(markup).not.toContain(esc(LIVE_COPY.unlockPreparing));
  });
});

describe("UnlockView: while the seal is checked", () => {
  it("says 'Checking the seal.' and disables every way in", () => {
    const markup = render(BACKUP_ONLY, null, true, "typed", { checking: true });
    expect(markup).toMatch(/role="status"[^>]*>Checking the seal\.</);
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Unlock with this key/);
  });
});

describe("UnlockView: the key field (R17.10)", () => {
  it("has the text type and the attributes that keep a key unaltered", () => {
    const markup = render(BACKUP_ONLY, null);
    expect(markup).toContain('type="text"');
    expect(markup).toContain('autoComplete="off"');
    expect(markup).toContain('autoCorrect="off"');
    expect(markup).toContain('autoCapitalize="off"');
    expect(markup).toContain('spellCheck="false"');
  });

  it("has no paste handler in the view source", () => {
    expect(source).not.toMatch(/onPaste/);
  });

  it("imports no crypto module, statically or dynamically", () => {
    expect(source).not.toMatch(/@\/lib\/crypto/);
  });
});

describe("UnlockView: the typed key survives a wrong-key round trip", () => {
  // The parent owns the key text and passes it back in each time the key step
  // is shown. A KEY_REJECTED return to awaiting_key renders the same value.
  it("shows the typed backup key in the field", () => {
    const markup = render(BACKUP_ONLY, null, true, "typed-key-1234");
    expect(markup).toContain('value="typed-key-1234"');
  });

  it("shows the same typed key after a wrong_backup notice returns the reader to the field", () => {
    const typed = "typed-key-1234";
    const before = render(BACKUP_ONLY, null, true, typed);
    const after = render(BOTH, "wrong_backup", true, typed);
    expect(before).toContain(`value="${typed}"`);
    expect(after).toContain(`value="${typed}"`);
    expect(after).toContain(esc(LIVE_COPY.noticeWrongBackup));
  });

  it("keeps the key text in the parent, not in local view state", () => {
    expect(source).not.toMatch(/useState(<string>)?\(\s*keyText/);
    expect(source).not.toMatch(/useState<string>/);
    expect(source).toMatch(/keyText: string/);
    expect(source).toMatch(/onKeyTextChange/);
  });
});

describe("UnlockView: notices", () => {
  it("renders the status region when there is no notice", () => {
    const markup = render(BOTH, null);
    expect(markup).toContain('role="status"');
  });

  const passkeyCases: ReadonlyArray<readonly [KeyNotice, string]> = [
    ["cancelled", LIVE_COPY.noticeCancelled],
    ["no_prf", LIVE_COPY.noticeNoPrf],
    ["failed", LIVE_COPY.noticeFailed],
    ["wrong_passkey", LIVE_COPY.noticeWrongPasskey],
  ];

  it.each(passkeyCases)("shows the %s notice text in the status region", (notice, text) => {
    const markup = render(BOTH, notice);
    expect(markup).toContain(`role="status"`);
    expect(markup).toMatch(new RegExp(`role="status"[^>]*>${esc(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`));
  });

  const keyCases: ReadonlyArray<readonly [KeyNotice, string]> = [
    ["mistyped_key", LIVE_COPY.noticeMistyped],
    ["wrong_backup", LIVE_COPY.noticeWrongBackup],
  ];

  it.each(keyCases)("shows the %s notice under the open key field, which is marked invalid", (notice, text) => {
    const markup = render(BOTH, notice);
    expect(markup).toContain('id="unlock-backup-key"');
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain(`id="unlock-backup-key-error"`);
    expect(markup).toContain(esc(text));
  });

  /** The contents of the role="status" region, from its opening tag to its close. */
  function liveRegion(markup: string): string {
    const match = markup.match(/<div role="status" aria-live="polite"[^>]*>(.*?)<\/div>/);
    return match?.[1] ?? "";
  }

  it("keeps a polite status region in the page, hidden without display:none (WCAG 4.1.3)", () => {
    const markup = render(BOTH, null);
    expect(markup).toMatch(/<div role="status" aria-live="polite" class="[^"]+"/);
    expect(css).not.toMatch(/\.status:empty/);
    expect(css).not.toMatch(/display:\s*none/);
    expect(css).toMatch(/\.statusQuiet[\s\S]*?clip-path: inset\(50%\)/);
  });

  it.each(keyCases)("announces the %s notice through the live region (WCAG 4.1.3)", (notice, text) => {
    const markup = render(BOTH, notice);
    const live = liveRegion(markup);
    expect(live).toContain("data-key-notice");
    expect(live).toContain(esc(text));
    // The visible text stays under the field, outside the live region.
    expect(markup).toMatch(new RegExp(`id="unlock-backup-key-error"[^>]*>${esc(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`));
  });

  it.each(keyCases)("announces the %s notice again when the same notice comes twice", (notice, text) => {
    // Both renders carry the text in the live region.
    expect(liveRegion(render(BACKUP_ONLY, notice, true, "typed"))).toContain(esc(text));
    expect(liveRegion(render(BACKUP_ONLY, notice, true, "typed"))).toContain(esc(text));
    // Each submit counts an attempt, and the hidden copy is keyed by it, so
    // React swaps in a new text node and the screen reader hears it again.
    expect(source).toMatch(/setAttempt\(\(n\) => n \+ 1\);\s*controls\.backup\(keyText\)/);
    expect(source).toMatch(/<span key=\{attempt\}[^>]*data-key-notice/);
  });

  it("puts no key notice in the live region while the seal is checked", () => {
    expect(liveRegion(render(BACKUP_ONLY, "wrong_backup", true, "typed", { checking: true }))).not.toContain(
      "data-key-notice",
    );
  });

  it("says a mistyped key in the words design.md quotes, then what to do", () => {
    expect(`${OPEN_COPY.keyLooksWrong} ${OPEN_COPY.checkAndTryAgain}`).toBe(LIVE_COPY.noticeMistyped);
    expect(render(BACKUP_ONLY, "mistyped_key")).toContain(esc(OPEN_COPY.keyLooksWrong));
  });

  it("names the header rpId in the wrong_domain notice, not the page host (R17.5)", () => {
    const markup = render(BOTH, "wrong_domain");
    expect(markup).toContain(esc(LIVE_COPY.noticeWrongDomain.replace("{domain}", "letters.example")));
    expect(markup).not.toContain("{domain}");
  });
});

describe("OPEN_COPY for Unlock", () => {
  it("has the words design.md quotes", () => {
    expect(OPEN_COPY.readyToOpen).toBe("Ready to open");
    expect(OPEN_COPY.sealedLead).toBe(
      "Sealed {date}. Unlocking shows your questions first, not the letter.",
    );
    expect(OPEN_COPY.unlockPasskey).toBe("Unlock with your passkey");
    expect(OPEN_COPY.useBackupKey).toBe("Use the backup key");
    expect(OPEN_COPY.backupLabel).toBe("Backup key");
    expect(OPEN_COPY.keyLooksWrong).toBe("That key does not look right.");
    expect(OPEN_COPY.unlockWithKey).toBe("Unlock with this key");
    expect(OPEN_COPY.checking).toBe("Checking the seal.");
  });

  it("follows the tone rules, with 'right' allowed only in the quoted key message", () => {
    // design.md quotes "That key does not look right." as final. The word is
    // about a typed key, not about what the reader remembered.
    expect(toneProblems(OPEN_COPY.keyLooksWrong)).toEqual([
      `contains "right": ${OPEN_COPY.keyLooksWrong}`,
    ]);
    const others = collectStrings(OPEN_COPY).filter(
      (line) => line !== "" && line !== OPEN_COPY.keyLooksWrong,
    );
    for (const text of others) {
      expect(toneProblems(text)).toEqual([]);
    }
  });
});
