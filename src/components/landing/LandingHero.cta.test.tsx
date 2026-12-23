// The landing hero's two calls to action (issue #32), for every pair of
// settings:
//   - the primary call to action is the one Accent button, it links to /seal,
//     and it is present exactly when realSealing is on;
//   - the secondary call to action, to /demo/live, is present exactly when
//     Demo_2_On is on, whatever realSealing is.

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LandingHero } from "./LandingHero";

describe("LandingHero shows each call to action only while its page is served", () => {
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])("demo2On %s, realSealing %s", (demo2On, realSealing) => {
    const html = renderToStaticMarkup(
      <LandingHero demo2On={demo2On} realSealing={realSealing} />,
    );
    expect(html.includes('data-cta="primary"')).toBe(realSealing);
    expect(html.includes('href="/seal"')).toBe(realSealing);
    expect(html.match(/class="[^"]*accent/g) ?? []).toHaveLength(
      realSealing ? 1 : 0,
    );
    expect(html.includes('data-cta="secondary"')).toBe(demo2On);
    expect(html.includes('href="/demo/live"')).toBe(demo2On);
  });
});
