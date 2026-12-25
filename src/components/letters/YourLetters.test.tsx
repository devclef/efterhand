// Your letters: its words and hooks in each state, and what a press does.
//
// The repo has no DOM test environment. The views are read as HTML. For the
// presses, React's hooks are small stand-ins while the screen runs, and its
// handler is read from the element it returns.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type * as ReactModule from "react";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  slots: null as unknown[] | null,
  at: 0,
  crypto: null as object | null,
  /** The effects of the component that runs on `slots`. */
  effects: [] as Array<() => void>,
}));

vi.mock("@/components/live/useCryptoModule", () => ({ useCryptoModule: () => fake.crypto }));
vi.mock("react-dom", async (original) => ({
  ...(await original<object>()),
  flushSync: (change: () => void) => change(),
}));
vi.mock("react", async (original) => {
  const actual = await original<typeof ReactModule>();
  const slot = (first: unknown) => {
    const slots = fake.slots!;
    const at = fake.at++;
    if (!(at in slots)) slots[at] = first;
    return at;
  };
  return {
    ...actual,
    useRef: (first: unknown) =>
      fake.slots ? fake.slots[slot({ current: first })] : actual.useRef(first),
    useState: (first: unknown) => {
      if (!fake.slots) return actual.useState(first);
      const { slots } = fake;
      const at = slot(first);
      return [slots[at], (value: unknown) => (slots[at] = value)];
    },
    useEffect: (effect: () => void, deps: readonly unknown[]) =>
      fake.slots ? void fake.effects.push(effect) : actual.useEffect(effect, deps),
  };
});

import type { YourLetter } from "./load-shelf";
import type { ShelfState } from "./shelf-state";
import { lettersOpenedThisVisit, resetVisitForTests } from "./visit";
import { WaxInView } from "./WaxInView";
import { YourLetters } from "./YourLetters";
import { YourLettersView, type YourLettersViewProps } from "./YourLettersView";

const NOW = "2026-12-25T10:00:00.000Z";
const idOf = (i: number) => Buffer.from([i, ...Array(15).fill(9)]).toString("base64url");

const letter = (i: number, name: string, opensAt: string, sealedAt = "2025-12-25T09:00:00.000Z"): YourLetter => ({
  letterId: idOf(i),
  sealedAt,
  opensAt: `${opensAt}T00:00:00.000Z`,
  wax: "blue",
  envelopeHash: String(i % 10).repeat(64),
  name,
});

const LETTERS = [
  letter(1, "Far away", "2031-05-03"),
  letter(2, "Older ready", "2026-11-01"),
  letter(3, "Newest ready", "2026-12-25"),
  letter(4, "Next one", "2028-01-08"),
];
const open = (letters = LETTERS): ShelfState => ({ kind: "open", now: NOW, letters });

const markup = (props: Partial<YourLettersViewProps> = {}) =>
  renderToStaticMarkup(
    <YourLettersView
      state={{ kind: "locked", note: null }}
      available
      ready
      busy={false}
      onShow={() => {}}
      {...props}
    />,
  ).replace(/^(?:<link\b[^>]*>)+/, "");

const count = (html: string, what: RegExp) => (html.match(what) ?? []).length;
const textOf = (html: string) => html.replace(/<[^>]*>/g, "\n").replace(/\n+/g, "\n").trim();
const status = (html: string) => /<p role="status"[^>]*>([^<]*)<\/p>/.exec(html)?.[1];
const linksOf = (html: string) => [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1]);
const primary = (html: string) => /<(a|button)\b[^>]*data-primary[^>]*>([^<]*)</.exec(html)?.[2];

beforeEach(() => {
  vi.stubEnv("TZ", "UTC");
  resetVisitForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("every state", () => {
  const states: Array<[string, ShelfState, string, number]> = [
    ["locked", { kind: "locked", note: null }, "letters-locked", 1],
    ["cancelled", { kind: "locked", note: "cancelled" }, "letters-locked", 1],
    ["unsupported", { kind: "locked", note: "unsupported" }, "letters-locked", 1],
    ["no PRF", { kind: "locked", note: "no_prf" }, "letters-locked", 1],
    ["failed", { kind: "failed" }, "letters-locked", 1],
    ["empty", { kind: "empty" }, "letters", 1],
    ["open", open(), "letters", 1],
    ["open, none ready", open([LETTERS[0]]), "letters", 0],
  ];

  it.each(states)("%s has the hooks, one h1 and one filled button at most", (_, state, screen, filled) => {
    const html = markup({ state });
    expect(count(html, /data-look="22"/g)).toBe(1);
    expect(html).toContain(`data-screen="${screen}"`);
    expect(count(html, /<h1[\s>]/g)).toBe(1);
    expect(html).toMatch(/<h1 tabindex="-1"/);
    expect(count(html, /data-primary/g)).toBe(filled);
    expect(count(html, /role="status"/g)).toBe(1);
    expect(textOf(/<header[\s\S]*<\/header>/.exec(html)![0])).toBe("Efterhand\nWrite");
    expect(linksOf(html).slice(0, 2)).toEqual(["/", "/seal"]);
  });
});

describe("locked", () => {
  it("shows the final words, three waxes and both ways on", () => {
    const html = markup();
    expect(html).toContain(">Your letters</h1>");
    expect(html).toContain("Only your passkey can show which letters are yours.");
    expect(primary(html)).toBe("Show my letters");
    expect(html).toMatch(/<a [^>]*href="\/open">Open one letter instead<\/a>/);
    expect(count(html, /data-wax=/g)).toBe(3);
    expect(status(html)).toBe("");
  });

  it.each([
    ["cancelled", "Your letters were not shown"],
    ["unsupported", "This browser cannot show your letters"],
    ["no_prf", "This passkey cannot show your letters"],
  ] as const)("says why after %s, and reads it out", (note, words) => {
    const html = markup({ state: { kind: "locked", note } });
    expect(html).toContain(`data-letters-note="${note}"`);
    expect(html).toContain(`>${words}</p>`);
    expect(status(html)).toContain(words);
    expect(primary(html)).toBe("Show my letters");
  });

  it("waits for the crypto code, and says when it is busy", () => {
    expect(markup({ ready: false })).toMatch(/<button[^>]*\sdisabled=""/);
    const busy = markup({ busy: true });
    expect(status(busy)).toBe("Finding your letters.");
    // Not `disabled`: that would drop the focus.
    expect(busy).toContain('aria-disabled="true"');
    expect(busy).not.toMatch(/\sdisabled=""/);
  });
});

describe("empty and failed", () => {
  it("empty points to writing and to Open a letter", () => {
    const html = markup({ state: { kind: "empty" } });
    expect(html).toContain(">No letters here yet</h1>");
    expect(html).toContain("This passkey has no letters. An older letter opens from its card or link.");
    expect(html).toContain("sealed with only a backup key");
    expect(primary(html)).toBe("Write a letter");
    expect(html).toMatch(/href="\/open">Open a letter</);
  });

  it("failed offers to try again", () => {
    const html = markup({ state: { kind: "failed" } });
    expect(html).toContain(">Your letters could not be reached</h1>");
    expect(html).toContain("Check your connection and try again.");
    expect(primary(html)).toBe("Try again");
    expect(html).toMatch(/href="\/open">Open a letter</);
  });
});

describe("open", () => {
  it("puts the newest ready letter first, then the ready ones, then the soonest", () => {
    const html = markup({ state: open() });
    expect(textOf(/<main[\s\S]*<\/main>/.exec(html)![0]).split("\n")).toEqual([
      "4 letters found.",
      "Newest ready",
      "Sealed a year ago today",
      "Remember, then open",
      "Older ready",
      "1 Nov 2026",
      "Ready to open",
      "Next one",
      "8 Jan 2028",
      "Far away",
      "3 May 2031",
    ]);
    expect(html).toContain(">Newest ready</h1>");
  });

  it("links each letter by its ID only", () => {
    const html = markup({ state: open() });
    expect(linksOf(/<main[\s\S]*<\/main>/.exec(html)![0])).toEqual([3, 2, 4, 1].map((i) => `/l/${idOf(i)}`));
    expect(html).not.toContain("#");
  });

  it("asks for no letter page ahead of time", () => {
    const source = readFileSync(join(__dirname, "YourLettersView.tsx"), "utf8");
    const letterLinks = source.match(/<(?:Link|Button)\b[^>]*href=\{letterHref\([^>]*>/g) ?? [];
    expect(letterLinks).toHaveLength(2);
    for (const link of letterLinks) expect(link).toContain("prefetch={false}");
  });

  it("has only the grid when no letter is ready", () => {
    const html = markup({ state: open([LETTERS[0]]) });
    expect(html).toContain(">Your letters</h1>");
    expect(html).not.toContain("Remember, then open");
    expect(count(html, /<li\b/g)).toBe(1);
    expect(status(html)).toBe("1 letter found.");
  });

  it("reserves the size of 100 seals and draws none before they come into view", () => {
    const many = Array.from({ length: 100 }, (_, i) => letter(i, `Letter ${i}`, "2030-01-01"));
    const html = markup({ state: open(many) });
    expect(count(html, /<li\b/g)).toBe(100);
    expect(count(html, /style="width:104px;height:104px"/g)).toBe(100);
    expect(count(html, /data-wax=|<img|<canvas/g)).toBe(0);
  });

  it("draws the seals in view and no others", () => {
    /** Renders one seal, runs its effect with a box on the page, renders again. */
    const drawnAfterMount = () => {
      const slots: unknown[] = [];
      const render = () => {
        Object.assign(fake, { slots, at: 0, effects: [] });
        const element = WaxInView({ hash: "a".repeat(64), wax: "red", size: 104 });
        fake.slots = null;
        return element;
      };
      render();
      (slots[0] as { current: unknown }).current = {};
      fake.effects.forEach((effect) => effect());
      return renderToStaticMarkup(render()).includes("data-wax=");
    };
    const drawn = (total: number) => Array.from({ length: total }, drawnAfterMount).filter(Boolean).length;

    let made = 0;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        private readonly inView = made++ < 6;
        constructor(private readonly tell: (entries: object[]) => void) {}
        observe() {
          this.tell([{ isIntersecting: this.inView }]);
        }
        disconnect() {}
      },
    );
    expect(drawn(100)).toBe(6);
    vi.stubGlobal("IntersectionObserver", undefined);
    expect(drawn(3)).toBe(3);
  });

  it("cuts names to two lines and has two columns, then four at 900 px", () => {
    const css = readFileSync(join(__dirname, "YourLetters.module.css"), "utf8");
    expect(css).toMatch(/\.twoLines \{[^}]*-webkit-line-clamp: 2;/);
    expect(css).toMatch(/\.grid \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/@media \(min-width: 900px\) \{\s*\.grid \{[^}]*repeat\(4, minmax\(0, 1fr\)\)/);
    expect(count(markup({ state: open() }), /class="[^"]*twoLines/g)).toBe(4);
    expect(css.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|--wax/i);
  });
});

// --- The press ----------------------------------------------------------------

const NAME = "Zanzibar";

/** A route answer with one letter in it. */
const answer = () =>
  new Response(
    JSON.stringify({
      now: NOW,
      letters: [
        {
          letterId: idOf(1),
          sealedAt: "2025-12-25T09:00:00.000Z",
          opensAt: "2026-12-25T00:00:00.000Z",
          wax: "red",
          envelopeHash: "a".repeat(64),
          nameNonce: Buffer.alloc(12).toString("base64url"),
          nameCiphertext: Buffer.alloc(272).toString("base64url"),
        },
      ],
    }),
  );

type ShelfAnswer = { ok: true; shelfToken: Uint8Array; shelfNameKey: object } | { ok: false; reason: string };

function mount({
  shelf = { ok: true, shelfToken: new Uint8Array(32).fill(5), shelfNameKey: {} } as ShelfAnswer,
  decrypt = async () => NAME,
  respond = async () => answer(),
  rpId = "localhost",
} = {}) {
  const openShelf = vi.fn(async () => shelf);
  const fetchSpy = vi.fn(respond);
  fake.crypto = { openShelf, decryptShelfName: vi.fn(decrypt), browserAuthenticatorPort: {} };
  // The visit flag is only kept in a browser.
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", fetchSpy);

  const slots: unknown[] = [];
  const focus = vi.fn();
  const view = () => {
    fake.slots = slots;
    fake.at = 0;
    const element = YourLetters({ rpId }) as ReactElement<YourLettersViewProps>;
    fake.slots = null;
    (element.props.headingRef as { current: unknown }).current = { focus };
    return element.props;
  };
  return { openShelf, fetchSpy, focus, view, html: () => markup(view()) };
}

describe("a press", () => {
  afterEach(() => {
    fake.crypto = null;
  });

  it("is needed for the prompt: a render asks for nothing", () => {
    const screen = mount();
    screen.html();
    screen.view();
    expect(screen.openShelf).not.toHaveBeenCalled();
    expect(screen.fetchSpy).not.toHaveBeenCalled();
    const source = readFileSync(join(__dirname, "YourLetters.tsx"), "utf8");
    expect(source).not.toMatch(/useEffect|useLayoutEffect/);
  });

  it("starts one prompt in the same tick, and a second press starts none", async () => {
    const screen = mount();
    const { onShow } = screen.view();
    onShow();
    expect(screen.openShelf).toHaveBeenCalledOnce();
    onShow();
    screen.view().onShow();
    expect(screen.view().busy).toBe(true);
    await vi.waitFor(() => expect(screen.view().busy).toBe(false));
    expect(screen.openShelf).toHaveBeenCalledOnce();
    expect(screen.fetchSpy).toHaveBeenCalledOnce();
  });

  it("opens the list, moves focus to its heading and remembers the visit", async () => {
    const screen = mount();
    expect(lettersOpenedThisVisit()).toBe(false);
    screen.view().onShow();
    await vi.waitFor(() => expect(screen.view().state.kind).toBe("open"));
    expect(screen.html()).toContain(`>${NAME}</h1>`);
    expect(screen.focus).toHaveBeenCalledOnce();
    expect(lettersOpenedThisVisit()).toBe(true);
  });

  it("names a letter by its sealing day when the name cannot be decrypted", async () => {
    const screen = mount({ decrypt: () => Promise.reject(new Error("no")) });
    screen.view().onShow();
    await vi.waitFor(() => expect(screen.view().state.kind).toBe("open"));
    expect(screen.html()).toContain(">Letter of 25 December 2025</h1>");
  });

  it.each(["cancelled", "unsupported", "no_prf"])("stays locked after %s, and can be pressed again", async (reason) => {
    const screen = mount({ shelf: { ok: false, reason } });
    screen.view().onShow();
    await vi.waitFor(() => expect(screen.view().state).toEqual({ kind: "locked", note: reason }));
    expect(screen.fetchSpy).not.toHaveBeenCalled();
    // The heading is the same one, so the focus stays on the button.
    expect(screen.focus).not.toHaveBeenCalled();
    expect(lettersOpenedThisVisit()).toBe(false);
    screen.view().onShow();
    expect(screen.openShelf).toHaveBeenCalledTimes(2);
  });

  it("says the letters could not be reached, and Try again asks again", async () => {
    let online = false;
    const screen = mount({
      respond: async () => {
        if (!online) throw new TypeError("offline");
        return answer();
      },
    });
    screen.view().onShow();
    await vi.waitFor(() => expect(screen.view().state.kind).toBe("failed"));
    expect(screen.focus).toHaveBeenCalledOnce();
    online = true;
    screen.view().onShow();
    await vi.waitFor(() => expect(screen.view().state.kind).toBe("open"));
    expect(screen.openShelf).toHaveBeenCalledTimes(2);
  });

  it("does nothing without RP_ID or before the crypto code has loaded", () => {
    const noRp = mount({ rpId: "" });
    noRp.view().onShow();
    expect(noRp.openShelf).not.toHaveBeenCalled();
    expect(noRp.html()).not.toContain("<button");

    const early = mount();
    fake.crypto = null;
    early.view().onShow();
    expect(early.openShelf).not.toHaveBeenCalled();
    expect(early.view().ready).toBe(false);
  });

  it("stores nothing, and a new page starts locked", async () => {
    const touched = vi.fn();
    const trap = new Proxy({}, { get: touched, set: () => (touched(), true) });
    for (const name of ["localStorage", "sessionStorage", "indexedDB", "caches", "history", "document"]) {
      vi.stubGlobal(name, trap);
    }
    const screen = mount();
    screen.view().onShow();
    await vi.waitFor(() => expect(screen.view().state.kind).toBe("open"));
    expect(touched).not.toHaveBeenCalled();
    expect(mount().view().state).toEqual({ kind: "locked", note: null });

    for (const file of ["YourLetters.tsx", "YourLettersView.tsx", "WaxInView.tsx", "shelf-state.ts", "load-shelf.ts", "shelf-api.ts", "visit.ts"]) {
      const code = readFileSync(join(__dirname, file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|caches\.|pushState|replaceState|console\./);
    }
  });
});
