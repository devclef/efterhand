// Static-markup tests for the line under the backup key's Copy button, one per
// result. Presses and focus are tested in key-copy-walk.test.ts.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { toneProblems } from "@/components/copy-tone";

import { LIVE_COPY } from "../copy";
import { KeyCopyStatus, type KeyCopyResult } from "./KeyCopyStatus";

function render(result: KeyCopyResult, onClipboard: boolean): string {
  return renderToStaticMarkup(
    createElement(KeyCopyStatus, { result, onClipboard, onClear: () => undefined }),
  ).replace(/&#x27;/g, "'");
}

describe("KeyCopyStatus", () => {
  it.each<[KeyCopyResult, boolean, string]>([
    ["idle", false, ""],
    ["idle", true, ""],
    ["copied", true, LIVE_COPY.keyCopied],
    ["copyFailed", false, LIVE_COPY.keyCopyFailed],
    ["copyFailed", true, LIVE_COPY.keyCopyFailed],
    ["cleared", false, LIVE_COPY.keyCleared],
    ["clearFailed", true, LIVE_COPY.keyClearFailed],
  ])("%s, key on the clipboard %s: one status line and the matching button", (result, held, text) => {
    const html = render(result, held);
    expect(html.match(/<p[^>]*role="status"[^>]*>([^<]*)<\/p>/)?.[1]).toBe(text);
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html.match(/<button/g) ?? []).toHaveLength(held ? 1 : 0);
    expect(html.includes(`>${LIVE_COPY.keyClear}</button>`)).toBe(held);
  });

  it("says what to do before clearing, and that a clipboard history may keep the key", () => {
    expect(LIVE_COPY.keyCopied).toMatch(/still on the clipboard.*somewhere safe before you clear/i);
    for (const text of [LIVE_COPY.keyCopied, LIVE_COPY.keyCleared]) {
      expect(text).toMatch(/clipboard history may still hold/);
    }
    expect(LIVE_COPY.keyCopyFailed).toMatch(/select the key.*copy it by hand/i);
    expect(LIVE_COPY.keyClearFailed).toMatch(/may still be on it/);
  });

  it("passes the tone check", () => {
    for (const text of [
      LIVE_COPY.keyCopied,
      LIVE_COPY.keyCopyFailed,
      LIVE_COPY.keyClear,
      LIVE_COPY.keyCleared,
      LIVE_COPY.keyClearFailed,
    ]) {
      expect(toneProblems(text), text).toEqual([]);
    }
  });
});
