import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { collectStrings, toneProblems } from "@/components/copy-tone";
import { UnlockView } from "@/components/live/UnlockView";
import {
  OpeningFlow,
  nextLastScreen,
  shownScreen,
} from "@/components/reveal/OpeningFlow";
import type { FlowState, UnlockInfo } from "@/components/reveal/opening-machine";
import { OPEN_COPY } from "./copy";
import { focusHeading, focusOnArrival, type OpeningScreen } from "./heading-focus";
import { StillSealed } from "./StillSealed";

/**
 * The letter page between screens, and focus when a screen replaces another
 * (issue 135). Rendered with `renderToStaticMarkup` and the hook mocked: no DOM
 * and no network. Effects do not run here, so the focus move is tested through
 * the pure parts the effects call: the screen trail, the arrival rule, and
 * `focusHeading` with a fake heading.
 */

vi.mock("@/components/wax/Wax", () => ({
  Wax: (props: { state: string }) => <span data-wax={props.state} />,
}));

let currentState: FlowState = { tag: "loading" };

vi.mock("@/components/reveal/useOpeningFlow", () => ({
  useOpeningFlow: () => ({
    state: currentState,
    look: null,
    retry: () => {},
    live: { unlock: { ready: true, passkey: () => {}, backup: () => {} } },
  }),
}));

function render(state: FlowState): string {
  currentState = state;
  return renderToStaticMarkup(createElement(OpeningFlow, { letterId: "TestLetterTestLetter0A" }));
}

const BOTH: UnlockInfo = { passkey: { rpId: "letters.example" }, backup: true };

describe("the loading state in the server HTML", () => {
  it("shows the new-look page, the wordmark, one heading and the status line", () => {
    const html = render({ tag: "loading" });
    expect(html).toContain('data-look="22"');
    expect(html).toContain(OPEN_COPY.wordmark);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${OPEN_COPY.oneMoment}</h1>`));
    expect(html).toMatch(new RegExp(`role="status"[^>]*>${OPEN_COPY.lookingUp}<`));
    expect(html).not.toContain("data-primary");
  });

  it("shows the same page while the secret is fetched", () => {
    const html = render({ tag: "openable", envelope: {}, envelopeHash: "h" });
    expect(html).toContain('data-screen="unlock"');
    expect(html).toContain(OPEN_COPY.gettingReady);
    expect(html).not.toContain('name="backup-key"');
  });
});

describe("the header on every letter screen", () => {
  const STATES: FlowState[] = [
    { tag: "loading" },
    { tag: "openable", envelope: {}, envelopeHash: "h" },
    { tag: "sealed", opensAt: "2099-01-01T00:00:00.000Z" },
    { tag: "unreachable" },
  ];

  it("is the same between screens, with the Your letters link", () => {
    const headers = STATES.map((state) => render(state).match(/<header.*?<\/header>/)?.[0]);
    expect(headers[0]).toMatch(
      /<nav aria-label="Pages"[^>]*><a[^>]*href="\/letters"[^>]*>Your letters<\/a><\/nav>/,
    );
    expect(new Set(headers).size).toBe(1);
  });
});

describe("an error with no other code loaded", () => {
  // This file loads neither the Unlock screen nor CeremonyFlow, as when the
  // network drops, so the error must come from the page's own code.
  it("still draws the error screen", () => {
    const html = render({ tag: "unreachable" });
    expect(html).toContain('data-screen="not-found"');
    expect(html).toContain(OPEN_COPY.unreachableHeading);
  });
});

describe("the status copy", () => {
  it("is calm and plain, with no exclamation marks", () => {
    const strings = [
      OPEN_COPY.oneMoment,
      OPEN_COPY.lookingUp,
      OPEN_COPY.gettingReady,
      OPEN_COPY.loadFailedHeading,
      OPEN_COPY.loadFailed,
      OPEN_COPY.loadAgain,
      OPEN_COPY.notFoundHeading,
      OPEN_COPY.unreachableHeading,
      OPEN_COPY.notOpenedHeading,
      OPEN_COPY.navLabel,
      OPEN_COPY.yourLetters,
    ];
    for (const text of strings) expect(text).not.toContain("!");
    expect(collectStrings(strings).flatMap(toneProblems)).toEqual([]);
  });
});

describe("focus when a screen replaces another", () => {
  /** Runs OpeningFlow's screen trail over a visit and says, per state, whether its screen focuses. */
  function visit(tags: FlowState["tag"][]): boolean[] {
    let last: OpeningScreen | null = null;
    return tags.map((tag) => {
      const screen = shownScreen(tag, true, false, false);
      const focus = screen !== null && focusOnArrival(last);
      last = nextLastScreen(last, screen);
      return focus;
    });
  }

  it("moves focus to Unlock when it replaces Still sealed at zero", () => {
    // Still sealed, the re-check at zero, the secret, then Unlock.
    expect(visit(["loading", "sealed", "loading", "openable", "awaiting_key"])).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it("does not move focus for the first screen of a visit", () => {
    expect(visit(["loading", "sealed"])).toEqual([false, false]);
    expect(visit(["loading", "openable", "awaiting_key"])).toEqual([false, false, false]);
  });

  it("moves focus to Unlock after a failed load is tried again", () => {
    expect(shownScreen("awaiting_key", false, true, false)).toBe("load-failed");
    expect(focusOnArrival(nextLastScreen(null, "load-failed"))).toBe(true);
  });

  it("counts a failed load as the screen even when Unlock itself has loaded", () => {
    expect(shownScreen("awaiting_key", true, true, false)).toBe("load-failed");
    // Unlock showed "Getting ready.", then the crypto load failed.
    expect(focusOnArrival(nextLastScreen(null, "unlock"))).toBe(true);
  });

  it.each(["not_placed", "unreachable", "verification_failed", "open_failed"] as const)(
    "counts %s as a screen, whatever has loaded",
    (tag) => {
      expect(shownScreen(tag, false, false, false)).toBe("error");
      expect(shownScreen(tag, true, false, false)).toBe("error");
    },
  );

  it.each(["recall", "submitting", "submit_failed", "reveal"] as const)(
    "counts a failed load of Remember's code as the screen in %s, and otherwise leaves focus alone",
    (tag) => {
      expect(shownScreen(tag, true, false, true)).toBe("load-failed");
      expect(shownScreen(tag, true, false, false)).toBeNull();
      // Only the ceremony's own load counts here, not Unlock's or the crypto's.
      expect(shownScreen(tag, false, true, false)).toBeNull();
    },
  );

  it("keeps Unlock as the screen when only the ceremony load failed, as the key may be wrong", () => {
    expect(shownScreen("unlocking", true, false, true)).toBe("unlock");
    expect(shownScreen("awaiting_key", true, false, true)).toBe("unlock");
  });

  it("moves focus to an error that replaces Unlock", () => {
    expect(visit(["loading", "openable", "awaiting_key", "unlocking", "open_failed"]).at(-1)).toBe(true);
  });

  it("does not move focus to an error that is the first screen of a visit", () => {
    expect(visit(["loading", "unreachable"])).toEqual([false, false]);
    expect(visit(["loading", "not_placed"])).toEqual([false, false]);
  });

  it("moves focus to the screen that Try again brings after an error", () => {
    expect(visit(["loading", "unreachable", "loading", "sealed"]).at(-1)).toBe(true);
    expect(visit(["loading", "unreachable", "loading", "openable", "awaiting_key"]).at(-1)).toBe(true);
    expect(visit(["loading", "unreachable", "loading", "unreachable"]).at(-1)).toBe(true);
  });

  it("focuses the heading without scrolling", () => {
    const focus = vi.fn();
    focusHeading({ focus });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(() => focusHeading(null)).not.toThrow();
  });

  it("gives both headings tabIndex -1 so they can take focus", () => {
    const unlock = renderToStaticMarkup(
      <UnlockView
        unlock={BOTH}
        notice={null}
        controls={{ ready: true, passkey: () => {}, backup: () => {} }}
        keyText=""
        onKeyTextChange={() => {}}
        focusOnMount
      />,
    );
    expect(unlock).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Ready to open<\/h1>/);
    const sealed = renderToStaticMarkup(
      <StillSealed
        letterId="TestLetterTestLetter0A"
        opensAt="2099-01-01T00:00:00.000Z"
        wax={null}
        envelopeHash={null}
        appOrigin=""
        onRetry={() => {}}
        focusOnMount
      />,
    );
    expect(sealed).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Still sealed<\/h1>/);
  });
});
