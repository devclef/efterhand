import type * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);
const native = vi.hoisted(() => ({ opens: true }));
vi.mock("./native-picker", () => ({ openNativePicker: () => native.opens }));

import { WRITE_COPY } from "./copy";
import { runScreen } from "./fake-hooks.test-data";
import { OpeningPicker, type OpeningPickerProps } from "./OpeningPicker";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const TOO_SOON =
  "A letter must open at least three months after it is sealed. The first date you can choose is 25 March 2027.";

beforeEach(() => {
  native.opens = true;
});

function mount(first = "2027-12-24", fallback = false) {
  let opensOn = first;
  const onChange = vi.fn((day: string) => {
    opensOn = day;
    running.render();
  });
  const onUnfinished = vi.fn();
  const preventDefault = vi.fn();
  const props = (): OpeningPickerProps => ({
    opensOn,
    nowMs: NOW,
    zone: { timeZone: "UTC", fallback },
    onChange,
    onUnfinished,
  });
  const running = runScreen(() => OpeningPicker(props()), []);
  const field = () => running.find("field", ({ props: its }) => its.name === "opens-on");
  const act = (name: "onBlur" | "onKeyDown", event: object = {}) => (field()[name] as (e: object) => void)(event);
  return {
    ...running,
    onChange,
    onUnfinished,
    field,
    type: (day: string) => running.fill("opens-on", day),
    blur: () => act("onBlur"),
    preventDefault,
    enter: () => act("onKeyDown", { key: "Enter", preventDefault }),
    isShown: () => field().tabIndex === undefined,
    pressDate: () =>
      (running.find("date", ({ props: its }) => String(its["aria-label"]).endsWith("change the date"))
        .onClick as () => void)(),
    button: (label: string) => running.find(label, ({ props: its }) => its["aria-label"] === label),
    status: () => running.find("status", ({ props: its }) => its.role === "status").children,
    html: () => renderToStaticMarkup(<OpeningPicker {...props()} />),
    text: () => renderToStaticMarkup(<OpeningPicker {...props()} />).replace(/<[^>]*>/g, "|").replace(/\|+/g, "|"),
  };
}

describe("what it shows", () => {
  it("shows Opens in, minus, the length, plus and the full date", () => {
    expect(mount().text()).toMatch(/^\|Opens in\|−\|1 year\|\+\|24 December 2027\|/);
  });

  it("names the group, the buttons and the date", () => {
    const html = mount().html();
    const id = /role="group" aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`<p id="${id}"`);
    expect(html).toContain('aria-label="Open sooner"');
    expect(html).toContain('aria-label="Open later"');
    expect(html).toContain('aria-label="24 December 2027, change the date"');
  });

  it("gives the field the first allowed date as its minimum, and keeps it out of the way", () => {
    const html = mount().html();
    expect(html).toMatch(/<input[^>]*type="date"[^>]*tabindex="-1"[^>]*min="2027-03-25"[^>]*value="2027-12-24"/i);
    expect(html).toContain('aria-hidden="true"><div');
  });

  it("says that it opens at midnight UTC only when the zone is unknown", () => {
    expect(mount().html()).not.toContain(WRITE_COPY.utcNote);
    expect(mount("2027-12-24", true).html()).toContain("It opens at midnight UTC.");
  });
});

describe("minus and plus", () => {
  it("change the length and the date, and say so", () => {
    const picker = mount();
    expect(picker.status()).toBe("");
    picker.press("Open later");
    expect(picker.onChange).toHaveBeenLastCalledWith("2028-12-24");
    expect(picker.text()).toContain("|2 years|+|24 December 2028|");
    expect(picker.status()).toBe("Opens in 2 years, on 24 December 2028.");
    picker.press("Open sooner");
    expect(picker.onChange).toHaveBeenLastCalledWith("2027-12-24");
  });

  it.each([
    ["Open sooner", "Open later", "2027-03-25", "|3 months|"],
    ["Open later", "Open sooner", "2036-12-24", "|10 years|"],
  ])("%s stops at its end", (label, other, end, length) => {
    const picker = mount(end);
    expect(picker.text()).toContain(length);
    expect(picker.button(label)["aria-disabled"]).toBe(true);
    expect(picker.button(other)["aria-disabled"]).toBe(false);
    picker.press(label);
    expect(picker.onChange).not.toHaveBeenCalled();
  });
});

describe("the date button", () => {
  it("opens the native picker and leaves the field unseen", () => {
    const picker = mount();
    picker.pressDate();
    expect(picker.isShown()).toBe(false);
    picker.type("2028-02-24");
    expect(picker.onChange).toHaveBeenLastCalledWith("2028-02-24");
    expect(picker.text()).toContain("|14 months|+|24 February 2028|");
    expect(picker.isShown()).toBe(false);
  });

  it("shows and focuses the field when the browser opens no picker", () => {
    native.opens = false;
    const picker = mount();
    picker.pressDate();
    expect(picker.isShown()).toBe(true);
    expect(picker.focused()).toBe("opens-on");
    picker.type("2028-02-24");
    expect(picker.isShown()).toBe(true);
    picker.enter();
    expect(picker.isShown()).toBe(false);
    expect(picker.focused()).toMatch(/, change the date$/);
    // The same Enter must not press the button that now has the focus.
    expect(picker.preventDefault).toHaveBeenCalledTimes(1);
  });
});

describe("a date that breaks the rule", () => {
  it("from the picker is shown in the field, with the reason", () => {
    const picker = mount();
    picker.pressDate();
    picker.type("2027-03-24");
    expect(picker.onChange).not.toHaveBeenCalled();
    expect(picker.onUnfinished).toHaveBeenLastCalledWith(true);
    expect(picker.isShown()).toBe(true);
    expect(picker.field()).toMatchObject({ value: "2027-03-24", error: TOO_SOON });
    expect(picker.status()).toBe(TOO_SOON);
    expect(picker.has(({ props }) => props.children === "24 December 2027")).toBe(true);
  });

  it("while typing waits for the end of the date", () => {
    native.opens = false;
    const picker = mount();
    picker.pressDate();
    picker.type("0002-12-24");
    expect(picker.field().error).toBeUndefined();
    expect(picker.onUnfinished).toHaveBeenLastCalledWith(true);
    picker.type("2028-12-24");
    expect(picker.onUnfinished).toHaveBeenLastCalledWith(false);
    expect(picker.onChange.mock.calls).toEqual([["2028-12-24"]]);
  });

  it.each(["blur", "enter"] as const)("is told on %s, and a cleared field too", (end) => {
    native.opens = false;
    const picker = mount();
    picker.pressDate();
    picker.type("2027-01-01");
    picker[end]();
    expect(picker.field().error).toBe(TOO_SOON);
    picker.type("");
    expect(picker.field()).toMatchObject({ value: "", error: WRITE_COPY.openingInvalid });
    picker.type("2027-03-25");
    expect(picker.field()).toMatchObject({ value: "2027-03-25", error: undefined });
    expect(picker.onChange.mock.calls).toEqual([["2027-03-25"]]);
  });

  it("goes away with minus or plus", () => {
    const picker = mount();
    picker.type("2027-01-01");
    picker.press("Open later");
    expect(picker.isShown()).toBe(false);
    expect(picker.onUnfinished).toHaveBeenLastCalledWith(false);
    expect(picker.field()).toMatchObject({ value: "2028-12-24", error: undefined });
  });
});
