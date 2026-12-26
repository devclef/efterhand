import { expect, it, vi } from "vitest";

import { openNativePicker } from "./native-picker";

it("opens the picker of the field", () => {
  const showPicker = vi.fn();
  expect(openNativePicker({ showPicker })).toBe(true);
  expect(showPicker).toHaveBeenCalledTimes(1);
});

it("says so when there is no picker, or the browser refuses", () => {
  expect(openNativePicker(null)).toBe(false);
  expect(openNativePicker({})).toBe(false);
  const refuse = () => {
    throw new DOMException("no", "NotAllowedError");
  };
  expect(openNativePicker({ showPicker: refuse })).toBe(false);
});
