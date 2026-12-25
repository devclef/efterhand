// The site icon: red wax, pressed and blank (spec 22, issue #140). One solid
// outline and one darker dip where the seal pressed, nothing finer, so it still
// reads at 16 px. public/icon.svg and src/app/apple-icon.tsx both draw these
// values, and icon-shape.test.ts checks that the SVG file matches them.

/** The box both icons draw in. */
export const ICON_VIEWBOX = "0 0 64 64";

/** Red wax: the same colour as `red` in render.ts. */
export const ICON_WAX = "#a3202c";

/** The dip the seal pressed into the wax: the red, a little darker. */
export const ICON_DIP = "#7e1822";

/** The charcoal of the spec 22 page, behind the Apple icon only. */
export const ICON_CHARCOAL = "#17181a";

/** A round of wax with soft, uneven edges. */
export const ICON_OUTLINE =
  "M32 3.8C36.5 3.9 41.7 6.4 45.3 9C48.8 11.7 50.9 15.8 53.5 19.6C56.1 23.4 60.8 27.7 61.1 32C61.5 36.3 58.3 41.8 55.6 45.6C53 49.5 49.2 52.9 45.3 55C41.3 57 36.5 57.6 32 57.8C27.5 57.9 22.5 57.7 18.3 55.8C14 53.9 8.6 50.6 6.7 46.6C4.9 42.6 6.8 36.7 7.1 32C7.5 27.3 7 22.6 8.9 18.6C10.7 14.7 14.4 10.7 18.3 8.2C22.1 5.7 27.5 3.6 32 3.8Z";

/** The pressed dip, a plain disc a little above the middle. */
export const ICON_DIP_CIRCLE = { cx: 32, cy: 30.5, r: 15 } as const;
