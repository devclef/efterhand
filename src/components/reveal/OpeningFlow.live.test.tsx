import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LIVE_COPY } from "@/components/live/copy";
import type { FlowState, UnlockInfo } from "./opening-machine";
import { REVEAL_COPY } from "./copy";
import { OPEN_COPY } from "@/components/open/copy";
import { OpeningFlow, loadCeremonyFlow, loadKeyStep } from "./OpeningFlow";
import { stageFor, stageListFor } from "@/components/ceremony/stages";

/**
 * Markup tests for the live mode of `OpeningFlow`. The hook is mocked, so each `FlowState` is rendered
 * without effects or network. The fetch guard fails any call during render.
 *
 * Covered: no Demo label drawn by the flow, the Unlock screen (spec 22) in
 * `awaiting_key` and `unlocking`, the Still sealed screen (spec 22), and no
 * passkey control before the secret is released.
 *
 * The Unlock screen and the old-look part (CeremonyFlow) are loaded on demand.
 * They are loaded first here, so a static render shows them.
 */

await Promise.all([loadCeremonyFlow(), loadKeyStep()]);

let currentState: FlowState;
let currentLive: unknown;
const hookCalls: Array<{ letterId: string; options: unknown }> = [];
const retry = vi.fn();

vi.mock("./useOpeningFlow", () => ({
  useOpeningFlow: (letterId: string, options?: unknown) => {
    hookCalls.push({ letterId, options });
    return {
      state: currentState,
      retry,
      begin: () => {},
      editDraft: () => {},
      toggleNoAnswer: () => {},
      submit: () => {},
      retryPost: () => {},
      advance: () => {},
      showAll: () => {},
      live: currentLive,
    };
  },
}));

const LETTER_ID = "TestLetterTestLetter0A"; // made up, in the real shape
const OPENS_AT = "2020-01-01T00:00:00.000Z";
const PASSKEY_AND_BACKUP: UnlockInfo = {
  passkey: { rpId: "letters.example" },
  backup: true,
};

function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function liveFlow(): unknown {
  return {
    unlock: { ready: true, passkey: () => {}, backup: () => {} },
  };
}

function renderLive(state: FlowState): string {
  currentState = state;
  currentLive = liveFlow();
  return renderToStaticMarkup(
    createElement(OpeningFlow, {
      letterId: LETTER_ID,
    }),
  );
}

beforeEach(() => {
  hookCalls.length = 0;
  retry.mockClear();
  vi.stubGlobal("fetch", () => {
    throw new Error("the Opening_Flow must not fetch during render");
  });
});

describe("OpeningFlow live mode: options to the hook", () => {
  it("passes the letter id and the authenticator port alone", () => {
    renderLive({ tag: "loading" });
    expect(hookCalls.at(-1)).toEqual({
      letterId: LETTER_ID,
      options: { port: undefined },
    });
  });

});

describe("OpeningFlow live mode: the Demo label", () => {
  it("shows no Demo label for a real letter", () => {
    for (const state of [
      { tag: "sealed", opensAt: OPENS_AT },
      { tag: "unreachable" },
    ] as FlowState[]) {
      const markup = renderLive(state);
      expect(markup).not.toContain("data-demo-label");
      expect(markup).not.toMatch(/\bdemo\b/i);
    }
  });
});

const AWAITING: FlowState = {
  tag: "awaiting_key",
  envelope: { sealedAt: "2019-06-01T12:00:00.000Z", wax: "green" },
  envelopeHash: "h",
  unlock: PASSKEY_AND_BACKUP,
  notice: null,
};

describe("OpeningFlow live mode: the key step", () => {
  it("renders the new Unlock screen in awaiting_key, with no Scene and no track", () => {
    const markup = renderLive(AWAITING);
    expect(markup).toContain('data-look="22"');
    expect(markup).toContain('data-screen="unlock"');
    expect(markup).toContain(esc(OPEN_COPY.readyToOpen));
    expect(markup).toContain(esc(OPEN_COPY.unlockPasskey));
    expect(markup).toContain(esc(OPEN_COPY.useBackupKey));
    expect(markup).toMatch(/data-wax="/);
    expect(markup).not.toContain("data-ceremony");
    expect(markup).not.toContain("data-topbar");
    expect(markup).not.toContain("data-step-track");
  });

  it("shows the sealing date from the envelope header", () => {
    const markup = renderLive(AWAITING);
    expect(markup).toContain(esc(OPEN_COPY.sealedLead.split("{date}")[0]));
    expect(markup).toContain("2019");
  });

  it("shows the live not-found copy for not_placed (live route)", () => {
    const markup = renderLive({ tag: "not_placed" });
    expect(markup).toContain(esc(LIVE_COPY.letterNotFound));
  });

  it("shows Checking the seal. while unlocking, with the controls off", () => {
    const markup = renderLive({
      tag: "unlocking",
      envelope: {},
      envelopeHash: "h",
      unlock: PASSKEY_AND_BACKUP,
    });
    expect(markup).toContain('data-screen="unlock"');
    expect(markup).toContain(esc(OPEN_COPY.checking));
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Unlock with your passkey/);
  });

  it("shows no passkey control while the secret has not been released (openable)", () => {
    const markup = renderLive({ tag: "openable", envelope: {}, envelopeHash: "h" });
    expect(markup).not.toContain(esc(OPEN_COPY.unlockPasskey));
    expect(markup).not.toContain(esc(LIVE_COPY.unlockTitle));
  });
});

describe("OpeningFlow live mode: the still-sealed view", () => {
  it("shows the new Still sealed screen with Try again at zero", () => {
    const markup = renderLive({ tag: "sealed", opensAt: OPENS_AT });
    expect(markup).toContain('data-screen="waiting"');
    expect(markup).toContain(esc(OPEN_COPY.stillSealed));
    expect(markup).toContain(esc(OPEN_COPY.askAgain));
    expect(markup).not.toContain(esc(OPEN_COPY.unlockPasskey));
  });

  it("shows no envelope frame, no Scene and no track (R10.2)", () => {
    const markup = renderLive({ tag: "sealed", opensAt: OPENS_AT });
    expect(markup).not.toContain("min(84vw, 22rem)");
    // No Ceremony root: only the hidden marker tools/qa waits for.
    expect(markup).not.toContain("data-ceremony-motion");
    expect(markup).not.toContain('role="region"');
    expect(markup.match(/data-ceremony="[^"]*"/g)).toEqual(['data-ceremony="sealed"']);
    expect(markup).toContain('<span hidden="" data-ceremony="sealed"></span>');
    expect(markup).not.toContain("data-step-track");
  });
});

describe("OpeningFlow live mode: the typed key is owned by the parent", () => {
  // A DOM round trip (type, submit, KEY_REJECTED, field still holds the text)
  // needs a DOM environment, which this repo does not have. These source
  // checks pin the ownership that makes the round trip work.
  it("holds the key text in OpeningFlow, which stays mounted through unlocking", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(resolve(here, "OpeningFlow.tsx"), "utf8");
    expect(source).toMatch(/const \[keyText, setKeyText\] = useState\(initialBackupKey \?\? ""\);/);
    expect(source).toMatch(/keyText: keyText,/);
    expect(source).toMatch(/onKeyTextChange: setKeyText,/);
  });
});

describe("OpeningFlow five screens and step order (spec 15 task 10.1)", () => {
  it("maps each screen's state to its Stage through stageFor", () => {
    const local = { emergence: "done", sealing: false, figures: "settled" } as const;
    expect(stageFor({ tag: "loading" }, local)).toBe("emerging");
    expect(stageFor({ tag: "openable", envelope: {}, envelopeHash: "h" }, local)).toBe("emerging");
    expect(stageFor({ tag: "sealed", opensAt: OPENS_AT }, local)).toBe("sealed");
    expect(
      stageFor(
        { tag: "awaiting_key", envelope: {}, envelopeHash: "h", unlock: PASSKEY_AND_BACKUP, notice: null },
        local,
      ),
    ).toBe("envelope");
    expect(stageFor({ tag: "recall" } as unknown as FlowState, local)).toBe("recall");
  });

  it("renders Still sealed and Unlock as new-look screens, not ceremony Stages", () => {
    expect(renderLive({ tag: "sealed", opensAt: OPENS_AT })).toContain('data-screen="waiting"');
    expect(renderLive(AWAITING)).toContain('data-screen="unlock"');
    expect(renderLive(AWAITING)).not.toContain("data-ceremony");
  });

  it("shows the unlock-error copy for a failed open, with no letter text", () => {
    const markup = renderLive({ tag: "open_failed", kind: "wrong_key" } as FlowState);
    expect(markup).toContain('data-screen="not-found"');
    expect(markup).toContain(esc(REVEAL_COPY.wrongKey));
    expect(markup).not.toContain("data-ceremony");
    expect(markup).not.toContain(esc(LIVE_COPY.unlockPasskey));
  });

  it("walks the Stages in the order emergence, still-sealed, unlock, Testify, reveal", () => {
    const order = stageListFor(true);
    const path = ["emerging", "sealed", "envelope", "recall", "marks"] as const;
    for (let i = 1; i < path.length; i += 1) {
      expect(order.indexOf(path[i])).toBeGreaterThan(order.indexOf(path[i - 1]));
    }
  });
});
