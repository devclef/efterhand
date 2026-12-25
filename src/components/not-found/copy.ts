// The words and addresses of the two not-found pages and the two error pages
// (spec 22, design.md "No letter here"). The words quoted there are final.
// Pure module: no React.

import { BRAND } from "@/lib/brand";

/**
 * Whether a route of the new look is built yet. A page links to a route only
 * once it is: `/open` comes with "Open a letter" (spec 22 task 18) and
 * `/letters` with "Your letters" (task 17). src/app/l/[id]/not-found.test.tsx
 * checks that every link the page shows has a page under src/app.
 */
export const BUILT_ROUTES = {
  open: false,
  letters: false,
} as const;

export const ROUTES = {
  home: "/",
  open: "/open",
  letters: "/letters",
} as const;

export const NOT_FOUND_COPY = {
  /** The header shows the name with its capital (design.md "Controls"). */
  wordmark: BRAND.name,

  /** The accessible name of the header's links. */
  navLabel: BRAND.name,

  /** Any address that matches no page. */
  page: {
    heading: "Nothing here",
    body: "There is no page at this address.",
    home: "Go to the home page",
  },

  /** A `/l/<id>` link whose id is not a letter's. */
  letter: {
    heading: "No letter here",
    body: "This link does not match a letter. Check that you copied all of it.",
    tryAnother: "Try another link",
    showLetters: "Show my letters",
    /** The header link beside the wordmark (mockups/not-found.png). */
    yourLetters: "Your letters",
    /** The way on while `/open` is not built. */
    home: "Go to the home page",
  },
} as const;

/**
 * The two error boundaries. They say what happened and what to do next, and
 * never show the error itself. The home page is the only address they name.
 */
export const ERROR_COPY = {
  /** app/error.tsx: a page below the root layout failed. */
  page: {
    heading: "This page could not be shown",
    body: "Something failed while the page was loading. Try again in a moment, or go to the home page.",
    retry: "Try again",
    home: "Go to the home page",
  },

  /** app/global-error.tsx: the root layout failed. It sets its own title. */
  global: {
    title: "Something failed",
    heading: "This page could not be shown",
    body: "Something failed before the page could load. Try again in a moment, or go to the home page.",
    retry: "Try again",
    home: "Go to the home page",
  },
} as const;

/** A filled button that asks the page to render again. */
export interface RetryAction {
  label: string;
  onClick: () => void;
}

export interface NotFoundAction {
  label: string;
  href: string;
}

/**
 * The way on from "No letter here", given which routes are built. Only a
 * built route gets a link: "Try another link" once `/open` is, the home page
 * before; "Show my letters" and the header's "Your letters" once `/letters`
 * is, nothing before.
 */
export function letterNotFoundActions(built: { open: boolean; letters: boolean } = BUILT_ROUTES): {
  primary: NotFoundAction;
  secondary?: NotFoundAction;
  headerLink?: NotFoundAction;
} {
  const copy = NOT_FOUND_COPY.letter;
  return {
    primary: built.open
      ? { label: copy.tryAnother, href: ROUTES.open }
      : { label: copy.home, href: ROUTES.home },
    secondary: built.letters ? { label: copy.showLetters, href: ROUTES.letters } : undefined,
    headerLink: built.letters ? { label: copy.yourLetters, href: ROUTES.letters } : undefined,
  };
}
