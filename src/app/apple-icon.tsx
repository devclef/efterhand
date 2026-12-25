//
// The 180 x 180 Apple touch icon (spec 22, issue #140): the red pressed wax of
// public/icon.svg, drawn from the same shape in icon-shape.ts, on charcoal.
// It holds no text. Nothing is loaded from outside the app.

import { ImageResponse } from "next/og";
import {
  ICON_CHARCOAL,
  ICON_DIP,
  ICON_DIP_CIRCLE,
  ICON_OUTLINE,
  ICON_VIEWBOX,
  ICON_WAX,
} from "@/components/wax/icon-shape";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: ICON_CHARCOAL,
        }}
      >
        <svg width="136" height="136" viewBox={ICON_VIEWBOX}>
          <path d={ICON_OUTLINE} fill={ICON_WAX} />
          <circle
            cx={ICON_DIP_CIRCLE.cx}
            cy={ICON_DIP_CIRCLE.cy}
            r={ICON_DIP_CIRCLE.r}
            fill={ICON_DIP}
          />
        </svg>
      </div>
    ),
    size,
  );
}
