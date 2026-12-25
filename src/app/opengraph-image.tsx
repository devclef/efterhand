//
// The Open Graph image, 1200 x 630 (spec 22, issue #140): the red wax from
// Home beside the Tagline, off-white on charcoal. The wax is drawn by the same
// renderer as the page (src/components/wax/render.ts) from Home's red hash, and
// packed as a PNG, since next/og draws no canvas. The text uses next/og's own
// bundled Geist file, so nothing is fetched and no font file is added.

import { ImageResponse } from "next/og";
import { BRAND_COPY, TAGLINE_KEPT_TOGETHER } from "@/components/brand/copy";
import { HOME_RED_HASH, waxPngDataUrl } from "@/components/wax/png";
import { renderWaxSync } from "@/components/wax/render";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = BRAND_COPY.tagline;

/** Charcoal and off-white, the spec 22 tokens. */
const CHARCOAL = "#17181a";
const OFF_WHITE = "#f1f1ef";

/** The width the wax is shown at. Over 160 px, so it is drawn at 512 px. */
const WAX_PX = 340;

const NBSP = "\u00a0";

export default function OpenGraphImage() {
  // Keeps the end of the Tagline on one line, so "doesn't." never starts a line alone.
  const tagline = BRAND_COPY.tagline.replace(
    TAGLINE_KEPT_TOGETHER,
    TAGLINE_KEPT_TOGETHER.replace(" ", NBSP),
  );
  const wax = waxPngDataUrl(
    renderWaxSync({ hash: HOME_RED_HASH, wax: "red", state: "sealed", size: WAX_PX }),
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          background: CHARCOAL,
          padding: "0 96px",
          gap: 72,
        }}
      >
        <img src={wax} width={WAX_PX} height={WAX_PX} alt="" />
        <span
          style={{
            width: 600,
            fontSize: 68,
            lineHeight: 1.05,
            letterSpacing: "-0.02em",
            color: OFF_WHITE,
          }}
        >
          {tagline}
        </span>
      </div>
    ),
    size,
  );
}
