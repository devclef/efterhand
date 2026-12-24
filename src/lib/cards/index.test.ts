import { describe, expect, it } from "vitest";
import * as cards from "./index";

describe("cards index", () => {
  it("exports the QR encoder and the SVG renderer", () => {
    expect(typeof cards.encodeQr).toBe("function");
    expect(typeof cards.qrToSvg).toBe("function");
    expect(cards.DEFAULT_QUIET_ZONE).toBe(4);
  });

  it("leaves out the card pictures, so a page without a card does not load them", () => {
    expect(cards).not.toHaveProperty("saveCardImage");
    expect(cards).not.toHaveProperty("letterCardSvg");
  });

  it("renders an encoded letter link end to end", () => {
    const svg = cards.qrToSvg(cards.encodeQr("https://letters.example/l/abc"));
    expect(svg).toMatch(/^<svg /);
  });
});
