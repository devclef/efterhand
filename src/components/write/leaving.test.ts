import { describe, expect, it, vi } from "vitest";

import { NEXT_STATE, fakePage, linkPress } from "./fake-page";
import {
  EXTRA_ENTRY,
  goHome,
  goTo,
  goOn,
  onExtraEntry,
  pressWordmark,
  watchBack,
  watchLinks,
  watchRestored,
} from "./leaving";

const fakeRouter = () => ({ push: vi.fn(), replace: vi.fn() });

describe("watchBack", () => {
  it("adds one entry on the same address, with Next's fields and a plain flag", () => {
    const page = fakePage();
    watchBack(page, true, vi.fn());
    expect(page.pushes).toEqual([{ state: { ...NEXT_STATE, [EXTRA_ENTRY]: true }, url: undefined }]);
    expect(page.entries.at(-1)?.href).toBe(page.entries.at(-2)?.href);
    expect(onExtraEntry(page.history)).toBe(true);
  });

  it("adds nothing while nothing is typed, and Back leaves", () => {
    const page = fakePage();
    const ask = vi.fn();
    watchBack(page, false, ask);
    page.pressBack();
    expect(page.pushes).toEqual([]);
    expect(page.index()).toBe(0);
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks on every Back and returns to the same entry", () => {
    const page = fakePage();
    const ask = vi.fn();
    watchBack(page, true, ask);
    for (const times of [1, 2, 3]) {
      page.pressBack();
      expect(ask).toHaveBeenCalledTimes(times);
      expect(page.index()).toBe(2);
    }
    expect(page.pushes).toHaveLength(1);
  });

  it("adds no second entry when it runs again", () => {
    const page = fakePage();
    watchBack(page, true, vi.fn())();
    const ask = vi.fn();
    watchBack(page, true, ask);
    expect(page.entries).toHaveLength(3);
    page.pressBack();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("passes over an entry left from before, so one Back leaves", () => {
    const page = fakePage();
    watchBack(page, true, vi.fn())();
    const ask = vi.fn();
    watchBack(page, false, ask);
    page.pressBack();
    expect(page.index()).toBe(0);
    expect(ask).not.toHaveBeenCalled();
  });

  it("leaves moves between other addresses alone", () => {
    const page = fakePage();
    const ask = vi.fn();
    watchBack(page, true, ask);
    page.history.go(-2);
    page.settle();
    expect(page.index()).toBe(0);
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks again after a step to another place on the page and back", () => {
    const page = fakePage();
    const ask = vi.fn();
    watchBack(page, true, ask);
    page.history.pushState(null, "", "#there");
    page.fire(new Event("popstate"));
    page.pressBack();
    expect(ask).not.toHaveBeenCalled();
    page.pressBack();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("stops", () => {
    const page = fakePage();
    const ask = vi.fn();
    watchBack(page, true, ask)();
    expect(page.listening).toEqual([]);
    page.pressBack();
    expect(ask).not.toHaveBeenCalled();
  });

  it("works on an entry with no state", () => {
    const page = fakePage(0);
    page.entries[0] = { href: page.location.href, state: null };
    watchBack(page, true, vi.fn());
    expect(page.history.state).toEqual({ [EXTRA_ENTRY]: true });
  });
});

describe("goHome and goOn", () => {
  it("pushes home from a plain entry and replaces the extra one", () => {
    const router = fakeRouter();
    const page = fakePage();
    goHome(page.history, router);
    expect(router.push).toHaveBeenCalledWith("/");
    watchBack(page, true, vi.fn());
    goHome(page.history, router);
    expect(router.replace).toHaveBeenCalledWith("/");
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it("puts any page of the site in place of the extra entry", () => {
    const router = fakeRouter();
    const page = fakePage();
    goTo("/letters", page.history, router);
    expect(router.push).toHaveBeenCalledWith("/letters");
    watchBack(page, true, vi.fn())();
    goTo("/letters", page.history, router);
    expect(router.replace).toHaveBeenCalledWith("/letters");
  });

  it("goes back past both entries", () => {
    const router = fakeRouter();
    const page = fakePage();
    watchBack(page, true, vi.fn())();
    goOn("back", page.history, router);
    page.settle();
    expect(page.index()).toBe(0);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("goes home when no page came before the letter", () => {
    const router = fakeRouter();
    const page = fakePage(0);
    watchBack(page, true, vi.fn())();
    goOn("back", page.history, router);
    expect(router.replace).toHaveBeenCalledWith("/");
  });
});

describe("watchRestored", () => {
  it("answers only when the page comes back as it was, until stopped", () => {
    const page = fakePage();
    const restored = vi.fn();
    const stop = watchRestored(page, restored);
    const show = (persisted: boolean) => page.fire(Object.assign(new Event("pageshow"), { persisted }));
    show(false);
    expect(restored).not.toHaveBeenCalled();
    show(true);
    expect(restored).toHaveBeenCalledTimes(1);
    stop();
    show(true);
    expect(restored).toHaveBeenCalledTimes(1);
    expect(page.listening).toEqual([]);
  });
});

describe("pressWordmark", () => {
  const press = { button: 0, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };

  it("takes a plain press", () => {
    const event = { ...press, preventDefault: vi.fn() };
    const leave = vi.fn();
    pressWordmark(event, leave);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])(
    "leaves %o to the browser",
    (over) => {
      const event = { ...press, ...over, preventDefault: vi.fn() };
      const leave = vi.fn();
      pressWordmark(event, leave);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(leave).not.toHaveBeenCalled();
    },
  );
});

describe("watchLinks", () => {
  const HOME_LINK = "https://letters.test/";

  function press(...link: Parameters<typeof linkPress>) {
    const page = fakePage();
    const ask = vi.fn();
    const stop = watchLinks(page, ask);
    const event = linkPress(...link);
    page.fire(event);
    return { page, ask, stop, event };
  }

  it("asks when the old wordmark is pressed, and stops the move", () => {
    const { page, ask, event } = press(HOME_LINK, { wordmark: true });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(page.loads).toEqual([]);
  });

  it("turns another link of this site into a page load, so the browser asks", () => {
    const { page, ask, event } = press("https://letters.test/privacy");
    expect(ask).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
    expect(page.loads).toEqual(["https://letters.test/privacy"]);
  });

  it.each<Parameters<typeof linkPress>>([
    ["https://elsewhere.test/"],
    ["https://letters.test/privacy", { target: "_blank" }],
    ["https://letters.test/privacy", { ctrlKey: true }],
    [HOME_LINK, { wordmark: true, ctrlKey: true }],
  ])("leaves %s %o to the browser", (href, over) => {
    const { page, ask, event } = press(href, over);
    expect(ask).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(page.loads).toEqual([]);
  });

  it("ignores a press on no link, and stops", () => {
    const { page, ask, stop } = press(HOME_LINK, { wordmark: true, ctrlKey: true });
    const event = Object.defineProperty(new Event("click", { cancelable: true }), "target", {
      value: { closest: () => null },
    });
    page.fire(event);
    expect(event.defaultPrevented).toBe(false);
    stop();
    page.fire(linkPress(HOME_LINK, { wordmark: true }));
    expect(ask).not.toHaveBeenCalled();
    expect(page.listening).toEqual([]);
  });
});
