import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LIVE_COPY } from "@/components/live/copy";
import { OpeningFlow, loadCeremonyFlow, loadKeyStep } from "@/components/reveal/OpeningFlow";
import { REVEAL_COPY } from "@/components/reveal/copy";
import type {
  FlowState,
  KeyNotice,
  OpenFailedKind,
  UnlockInfo,
} from "@/components/reveal/opening-machine";
import type { WaxProps } from "@/components/wax/Wax";
import { OPEN_COPY } from "./copy";

/**
 * The Unlock and Still sealed screens as `/l/[id]` draws them (issue 135):
 * rendered through `OpeningFlow` with the hook mocked, so each case is the
 * screen the reader gets for one flow state. No DOM, no network.
 *
 * Covered: the ways in for passkey-only, backup-only and both; a `#k=` key
 * filling the field without unlocking; every key notice on the new-look Unlock
 * screen; the opening errors; red wax for formats 1 and 2. Taking the key from
 * the address bar is tested in `live/LiveLetter.strict-mode.test.ts` and
 * `lib/cards/take-key.test.ts`.
 */

const waxCalls: WaxProps[] = [];
vi.mock("@/components/wax/Wax", () => ({
  Wax: (props: WaxProps) => {
    waxCalls.push(props);
    return <span data-wax={props.state} data-wax-colour={props.wax ?? ""} />;
  },
}));

let currentState: FlowState;
let currentLook: unknown;
const passkey = vi.fn();
const backup = vi.fn();
const retry = vi.fn();

vi.mock("@/components/reveal/useOpeningFlow", () => ({
  useOpeningFlow: () => ({
    state: currentState,
    look: currentLook,
    retry,
    begin: () => {},
    editDraft: () => {},
    toggleNoAnswer: () => {},
    submit: () => {},
    retryPost: () => {},
    advance: () => {},
    showAll: () => {},
    live: { unlock: { ready: true, passkey, backup } },
  }),
}));

await Promise.all([loadCeremonyFlow(), loadKeyStep()]);

const LETTER_ID = "TestLetterTestLetter0A"; // made up, in the real shape
const HASH = "3b822e9397eb95aa508f64b74c65e32dba55c6ad9d63c79b1d42dd7e4b24d334";
const KEY = "3ABC-DEFG-HJKM-NPQR-STVW-XYZ0-12A"; // made up, in the real shape
const FORMAT_3 = { format_version: 3, sealedAt: "2019-06-01T12:00:00.000Z", wax: "green" };
const FORMAT_2 = { format_version: 2, sealedAt: "2019-06-01T12:00:00.000Z" };

const BOTH: UnlockInfo = { passkey: { rpId: "letters.example" }, backup: true };
const PASSKEY_ONLY: UnlockInfo = { passkey: { rpId: "letters.example" }, backup: false };
const BACKUP_ONLY: UnlockInfo = { passkey: null, backup: true };

function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function awaiting(
  unlock: UnlockInfo,
  notice: KeyNotice | null = null,
  envelope: unknown = FORMAT_3,
): FlowState {
  return { tag: "awaiting_key", envelope, envelopeHash: HASH, unlock, notice } as FlowState;
}

function render(state: FlowState, initialBackupKey?: string, look: unknown = null): string {
  currentState = state;
  currentLook = look;
  waxCalls.length = 0;
  return renderToStaticMarkup(
    createElement(OpeningFlow, { letterId: LETTER_ID, initialBackupKey }),
  );
}

beforeEach(() => {
  passkey.mockClear();
  backup.mockClear();
  retry.mockClear();
  vi.stubGlobal("fetch", () => {
    throw new Error("the opening screens must not fetch during render");
  });
});

describe("Unlock on /l/[id]: the ways in", () => {
  it("offers the passkey and 'Use the backup key' when both wraps exist", () => {
    const markup = render(awaiting(BOTH));
    expect(markup).toContain('data-look="22"');
    expect(markup).toContain('data-screen="unlock"');
    expect(markup).toContain(esc(OPEN_COPY.unlockPasskey));
    expect(markup).toContain(esc(OPEN_COPY.useBackupKey));
    expect(markup).not.toContain('id="unlock-backup-key"');
  });

  it("offers only the passkey for a passkey-only letter", () => {
    const markup = render(awaiting(PASSKEY_ONLY));
    expect(markup).toContain(esc(OPEN_COPY.unlockPasskey));
    expect(markup).not.toContain(esc(OPEN_COPY.useBackupKey));
    expect(markup).not.toContain('id="unlock-backup-key"');
    expect(markup).not.toContain(esc(OPEN_COPY.unlockWithKey));
  });

  it("opens the key field and offers no passkey for a backup-only letter", () => {
    const markup = render(awaiting(BACKUP_ONLY));
    expect(markup).toContain('id="unlock-backup-key"');
    expect(markup).toContain(esc(OPEN_COPY.unlockWithKey));
    expect(markup).not.toContain(esc(OPEN_COPY.unlockPasskey));
    expect(markup).not.toContain(esc(OPEN_COPY.useBackupKey));
  });
});

describe("Unlock on /l/[id]: a key from a #k= link", () => {
  it.each([
    ["both wraps", BOTH],
    ["backup only", BACKUP_ONLY],
  ] as const)("fills the open field for a letter with %s", (_name, unlock) => {
    const markup = render(awaiting(unlock), KEY);
    expect(markup).toContain('id="unlock-backup-key"');
    expect(markup).toContain(`value="${KEY}"`);
    expect(markup).toContain(esc(OPEN_COPY.unlockWithKey));
  });

  it("does not unlock until the reader presses the button", () => {
    render(awaiting(BOTH), KEY);
    render(awaiting(BACKUP_ONLY), KEY);
    expect(backup).not.toHaveBeenCalled();
    expect(passkey).not.toHaveBeenCalled();
  });

  it("keeps the key in the field while the seal is checked", () => {
    const markup = render(
      { tag: "unlocking", envelope: FORMAT_3, envelopeHash: HASH, unlock: BOTH } as FlowState,
      KEY,
    );
    expect(markup).toContain(`value="${KEY}"`);
    expect(markup).toContain(esc(OPEN_COPY.checking));
    expect(backup).not.toHaveBeenCalled();
  });
});

describe("Unlock on /l/[id]: every key notice in the new look", () => {
  const NOTICES: ReadonlyArray<readonly [KeyNotice, string]> = [
    ["cancelled", LIVE_COPY.noticeCancelled],
    ["no_prf", LIVE_COPY.noticeNoPrf],
    ["failed", LIVE_COPY.noticeFailed],
    ["wrong_passkey", LIVE_COPY.noticeWrongPasskey],
    ["wrong_domain", LIVE_COPY.noticeWrongDomain.replace("{domain}", "letters.example")],
    ["mistyped_key", LIVE_COPY.noticeMistyped],
    ["wrong_backup", LIVE_COPY.noticeWrongBackup],
  ];

  it.each(NOTICES)("shows %s on the Unlock screen", (notice, text) => {
    const markup = render(awaiting(BOTH, notice), KEY);
    expect(markup).toContain('data-look="22"');
    expect(markup).toContain('data-screen="unlock"');
    expect(markup).toContain(esc(text));
    expect(markup).not.toContain("{domain}");
    expect(markup).not.toContain("data-ceremony");
  });

  it.each(["mistyped_key", "wrong_backup"] as const)(
    "keeps the typed key and marks the field after %s",
    (notice) => {
      const markup = render(awaiting(BOTH, notice), KEY);
      expect(markup).toContain(`value="${KEY}"`);
      expect(markup).toContain('aria-invalid="true"');
    },
  );
});

describe("/l/[id]: the opening errors", () => {
  const KINDS: Record<OpenFailedKind, string> = {
    wrong_key: REVEAL_COPY.wrongKey,
    tampered: REVEAL_COPY.tampered,
    unsupported_format: REVEAL_COPY.unsupportedFormat,
    invalid_payload: REVEAL_COPY.invalidPayload,
    invalid_input: REVEAL_COPY.invalidInput,
  };
  const ERRORS: ReadonlyArray<readonly [string, FlowState, string]> = [
    ...(Object.entries(KINDS) as [OpenFailedKind, string][]).map(
      ([kind, text]) => [kind, { tag: "open_failed", kind } as FlowState, text] as const,
    ),
    ["verification_failed", { tag: "verification_failed" }, REVEAL_COPY.verificationFailed],
    ["not_placed", { tag: "not_placed" }, LIVE_COPY.letterNotFound],
    ["unreachable", { tag: "unreachable" }, REVEAL_COPY.unreachable],
  ];

  const HEADINGS: Partial<Record<FlowState["tag"], string>> = {
    not_placed: OPEN_COPY.notFoundHeading,
    unreachable: OPEN_COPY.unreachableHeading,
  };

  it.each(ERRORS)("%s has the new look, one heading and its message", (_name, state, text) => {
    const markup = render(state, KEY);
    expect(markup).toContain('data-look="22"');
    expect(markup).toContain('data-screen="not-found"');
    expect(markup).not.toContain("data-ceremony");
    expect(markup).not.toContain("data-paper");
    expect(markup.match(/<h1/g)).toHaveLength(1);
    const heading = HEADINGS[state.tag] ?? OPEN_COPY.notOpenedHeading;
    expect(markup).toMatch(new RegExp(`<h1[^>]*tabindex="-1"[^>]*>${heading}</h1>`));
    expect(markup.match(/role="alert"/g)).toHaveLength(1);
    expect(markup).toContain(`role="alert">${esc(text)}</p>`);
  });

  it.each(ERRORS)("%s has one filled button, and the ways on", (_name, state) => {
    const markup = render(state, KEY);
    const filled = markup.match(/<(a|button)[^>]*data-primary=""[^>]*>[^<]*<\/\1>/g) ?? [];
    expect(markup.match(/data-primary/g)).toHaveLength(1);
    expect(filled).toHaveLength(1);
    if (state.tag === "unreachable") {
      expect(filled[0]).toMatch(/^<button[^>]*>Try again<\/button>$/);
    } else {
      expect(filled[0]).toMatch(/^<a[^>]*href="\/"[^>]*>Go to the home page<\/a>$/);
      expect(markup).not.toContain("<button");
    }
    expect(markup).toMatch(/<nav aria-label="Pages"[^>]*><a[^>]*href="\/letters"[^>]*>Your letters<\/a><\/nav>/);
    expect(markup).toMatch(/<a[^>]*href="\/seal"[^>]*>Seal a letter<\/a>/);
  });

  it.each(ERRORS)("%s shows no key and nothing from the letter", (_name, state) => {
    const markup = render(state, KEY, { wax: "green", envelopeHash: HASH });
    expect(markup).not.toContain('id="unlock-backup-key"');
    expect(markup).not.toContain('name="backup-key"');
    expect(markup).not.toContain(KEY);
    expect(markup).not.toContain(HASH);
    expect(markup).not.toContain("data-letter-text");
    expect(waxCalls).toHaveLength(0);
  });
});

describe("/l/[id]: the wax", () => {
  it("draws a format 3 letter's own colour and pattern on Unlock", () => {
    render(awaiting(BOTH, null, FORMAT_3));
    expect(waxCalls).toHaveLength(1);
    expect(waxCalls[0]).toMatchObject({ hash: HASH, wax: "green", state: "sealed" });
  });

  it.each([
    ["format 1", { format_version: 1, sealedAt: FORMAT_2.sealedAt }],
    ["format 2", FORMAT_2],
  ] as const)("gives a %s letter, which has no colour, red wax on Unlock", (_name, envelope) => {
    render(awaiting(BOTH, null, envelope));
    expect(waxCalls).toHaveLength(1);
    expect(waxCalls[0]?.wax).toBe("red");
  });

  it("gives a letter with no colour red wax on Still sealed", () => {
    render(
      { tag: "sealed", opensAt: "2999-01-01T00:00:00.000Z" } as FlowState,
      undefined,
      { wax: null, envelopeHash: HASH },
    );
    expect(waxCalls.length).toBeGreaterThan(0);
    for (const call of waxCalls) expect(call.wax).toBe("red");
  });
});
