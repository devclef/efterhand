// The words of Open a letter (spec 22, design.md "Open a letter"). The words
// quoted there are final. Pure module: no React.

import { BRAND } from "@/lib/brand";

export const LETTERS_COPY = {
  /** The header shows the name with its capital (design.md "Controls"). */
  wordmark: BRAND.name,
  /** The accessible name of the header links. */
  navLabel: "Pages",
  yourLetters: "Your letters",

  pageMeta: {
    title: "Open a letter",
    description: "Open a sealed letter from the link on its letter card.",
  },

  openHeading: "Open a letter",
  openIntro:
    "Scan the code on the letter card with your camera, or paste the letter link here.",
  openLabel: "Letter link",
  openButton: "Open the letter",
  /** Also said for a link to another site: design.md gives no other words. */
  notALink: "That is not a letter link. Copy all of it and try again.",

  noCard: "No card? Your passkey can list every letter you sealed with it.",
  showLetters: "Show my letters",
} as const;
